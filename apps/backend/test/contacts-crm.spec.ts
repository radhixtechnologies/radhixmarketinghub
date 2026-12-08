import { describe, expect, it, vi } from 'vitest';
import { ChannelType, ConsentStatus, SuppressionReason } from '@prisma/client';
import { EligibilityService } from '../src/contacts/eligibility.service';
import { ImportsService } from '../src/contacts/imports.service';

describe('Phase 2 Contact CRM, Consent Isolation & Suppression', () => {
  it('normalizes Indian & international phone numbers and validates email syntax', () => {
    const eligibility = new EligibilityService({} as never);

    expect(eligibility.normalizePhone('9876543210')).toEqual({
      valid: true,
      e164: '+919876543210',
    });
    expect(eligibility.normalizePhone('+91 98765 43210').e164).toBe('+919876543210');
    expect(eligibility.normalizePhone('12345').valid).toBe(false);

    expect(eligibility.normalizeEmail('  Lead@Radhix.COM ')).toEqual({
      valid: true,
      normalized: 'lead@radhix.com',
    });
    expect(eligibility.normalizeEmail('not-an-email').valid).toBe(false);
  });

  it('keeps WhatsApp and Email consent strictly isolated and enforces suppression lists', async () => {
    const mockPrisma = {
      contact: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'c1',
            firstName: 'Aarav',
            lastName: 'Sharma',
            companyName: 'Alpha Pvt Ltd',
            phone: '9876543210',
            normalizedPhone: '+919876543210',
            email: 'aarav@alpha.in',
            normalizedEmail: 'aarav@alpha.in',
            city: 'Delhi',
            interestedService: 'CRM Software',
            consents: [{ status: ConsentStatus.OPTED_IN }],
          },
          {
            id: 'c2',
            firstName: 'Suppressed',
            lastName: 'User',
            companyName: 'Beta Ltd',
            phone: '9811111111',
            normalizedPhone: '+919811111111',
            email: 'bounce@beta.in',
            normalizedEmail: 'bounce@beta.in',
            city: 'Noida',
            interestedService: 'Website Development',
            consents: [{ status: ConsentStatus.OPTED_IN }],
          },
          {
            id: 'c3',
            firstName: 'Unconsented',
            lastName: 'Lead',
            companyName: null,
            phone: '9822222222',
            normalizedPhone: '+919822222222',
            email: 'nooptin@gamma.in',
            normalizedEmail: 'nooptin@gamma.in',
            city: 'Mumbai',
            interestedService: null,
            consents: [{ status: ConsentStatus.UNKNOWN }],
          },
        ]),
        findFirst: vi.fn().mockResolvedValue({
          id: 'c1',
          normalizedPhone: '+919876543210',
          normalizedEmail: 'aarav@alpha.in',
          consents: [{ channel: ChannelType.WHATSAPP, status: ConsentStatus.OPTED_IN }],
        }),
      },
      suppressionEntry: {
        findMany: vi.fn().mockResolvedValue([
          { identifier: '+919811111111', contactId: 'c2' },
        ]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };

    const eligibility = new EligibilityService(mockPrisma as never);
    const audience = await eligibility.evaluateAudience(ChannelType.WHATSAPP, {});

    expect(audience.totalContacts).toBe(3);
    expect(audience.eligibleCount).toBe(1);
    expect(audience.suppressedCount).toBe(1);
    expect(audience.missingConsentCount).toBe(1);
    expect(audience.eligibleContacts[0].id).toBe('c1');

    // Verify WhatsApp OPTED_IN does NOT grant Email eligibility
    mockPrisma.contact.findFirst.mockResolvedValueOnce({
      id: 'c1',
      normalizedPhone: '+919876543210',
      normalizedEmail: 'aarav@alpha.in',
      consents: [],
    });
    const emailEligibility = await eligibility.checkContactEligibility('c1', ChannelType.EMAIL);
    expect(emailEligibility.eligible).toBe(false);
    expect(emailEligibility.reason).toBe('MISSING_CHANNEL_CONSENT');

    // Verify active suppression blocks dispatch
    mockPrisma.contact.findFirst.mockResolvedValueOnce({
      id: 'c2',
      normalizedPhone: '+919811111111',
      normalizedEmail: 'bounce@beta.in',
      consents: [{ status: ConsentStatus.OPTED_IN }],
    });
    mockPrisma.suppressionEntry.findFirst.mockResolvedValueOnce({
      reason: SuppressionReason.HARD_BOUNCE,
    });
    const suppressedCheck = await eligibility.checkContactEligibility('c2', ChannelType.EMAIL);
    expect(suppressedCheck.eligible).toBe(false);
    expect(suppressedCheck.reason).toBe('SUPPRESSED:HARD_BOUNCE');
  });

  it('validates CSV rows and detects both CRM and in-file duplicates without overwriting', async () => {
    const eligibility = new EligibilityService({} as never);
    const mockPrisma = {
      contactImportJob: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'job-1',
          fileName: 'leads.csv',
          rawRowsPreview: [
            { rowNumber: 1, raw: { Name: 'Priya', Phone: '9876500001', Email: 'priya@one.in' } },
            { rowNumber: 2, raw: { Name: 'Existing', Phone: '9876543210', Email: 'existing@crm.in' } },
            { rowNumber: 3, raw: { Name: 'PriyaDup', Phone: '9876500001', Email: 'priya2@one.in' } },
            { rowNumber: 4, raw: { Name: '', Phone: 'bad-phone', Email: 'bad-email' } },
          ],
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      contact: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'c-existing', normalizedPhone: '+919876543210', normalizedEmail: 'existing@crm.in' },
        ]),
      },
    };

    const imports = new ImportsService(
      mockPrisma as never,
      eligibility,
      { log: vi.fn() } as never,
      { createForUser: vi.fn() } as never,
    );

    const preview = await imports.previewValidation('job-1', {
      Name: 'firstName',
      Phone: 'phone',
      Email: 'email',
    });

    expect(preview.totalRows).toBe(4);
    expect(preview.validCount).toBe(1);
    expect(preview.duplicateCount).toBe(2);
    expect(preview.invalidCount).toBe(1);
  });

  it('batches bulk contact import inserts inside a single transaction', async () => {
    const eligibility = new EligibilityService({} as never);
    const txContactCreateMany = vi.fn().mockResolvedValue({ count: 2 });
    const txConsentCreateMany = vi.fn().mockResolvedValue({ count: 4 });
    const txActivityCreateMany = vi.fn().mockResolvedValue({ count: 2 });

    const mockPrisma = {
      contactImportJob: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'job-2',
          fileName: 'bulk.csv',
          status: 'UPLOADED',
          rawRowsPreview: [
            { rowNumber: 1, raw: { Name: 'Guddu', Phone: '8969361100', Service: 'Website' } },
            { rowNumber: 2, raw: { Name: 'Sonu', Phone: '9471474471', Service: 'App' } },
          ],
        }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'job-2',
          fileName: 'bulk.csv',
          ...data,
        })),
      },
      contact: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn().mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          contact: { createMany: txContactCreateMany },
          contactConsent: { createMany: txConsentCreateMany },
          contactTag: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
          contactActivity: { createMany: txActivityCreateMany },
        }),
      ),
    };

    const imports = new ImportsService(
      mockPrisma as never,
      eligibility,
      { log: vi.fn() } as never,
      { createForUser: vi.fn() } as never,
    );

    const job = await imports.confirmImport(
      'job-2',
      {
        columnMapping: { Name: 'firstName', Phone: 'phone', Service: 'interestedService' },
        duplicateStrategy: 'SKIP',
        defaultTagIds: [],
        whatsappConsent: ConsentStatus.OPTED_IN,
        emailConsent: ConsentStatus.UNKNOWN,
        consentSource: 'Bulk Upload',
      },
      { id: 'u1' } as never,
    );

    expect(txContactCreateMany).toHaveBeenCalledTimes(1);
    expect(txConsentCreateMany).toHaveBeenCalledTimes(1);
    expect(txActivityCreateMany).toHaveBeenCalledTimes(1);
    expect(job.importedRows).toBe(2);
  });
});
