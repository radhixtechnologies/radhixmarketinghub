import { Injectable } from '@nestjs/common';
import { ChannelType, ConsentStatus, LeadStatus, Prisma } from '@prisma/client';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import validator from 'validator';
import { SegmentFiltersInput } from '@radhix/validation';
import { PrismaService } from '../prisma/prisma.service';

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string | null;
  error?: string;
}

export interface NormalizedEmailResult {
  valid: boolean;
  normalized: string | null;
  error?: string;
}

@Injectable()
export class EligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  normalizePhone(raw?: string | null): NormalizedPhoneResult {
    const trimmed = (raw || '').trim();
    if (!trimmed) {
      return { valid: false, e164: null, error: 'Phone number is empty' };
    }
    const parsed = parsePhoneNumberFromString(trimmed, 'IN');
    if (!parsed || !parsed.isValid()) {
      return {
        valid: false,
        e164: null,
        error: `Invalid phone number: ${trimmed}`,
      };
    }
    return { valid: true, e164: parsed.number };
  }

  normalizeEmail(raw?: string | null): NormalizedEmailResult {
    const trimmed = (raw || '').trim().toLowerCase();
    if (!trimmed) {
      return { valid: false, normalized: null, error: 'Email address is empty' };
    }
    if (!validator.isEmail(trimmed)) {
      return {
        valid: false,
        normalized: null,
        error: `Invalid email address: ${trimmed}`,
      };
    }
    return { valid: true, normalized: trimmed };
  }

  buildContactWhere(filters: SegmentFiltersInput = {}): Prisma.ContactWhereInput {
    const andClauses: Prisma.ContactWhereInput[] = [{ deletedAt: null }];

    if (filters.leadStatuses && filters.leadStatuses.length > 0) {
      andClauses.push({ leadStatus: { in: filters.leadStatuses as LeadStatus[] } });
    }
    if (filters.tagIds && filters.tagIds.length > 0) {
      andClauses.push({
        tags: { some: { tagId: { in: filters.tagIds } } },
      });
    }
    if (filters.cities && filters.cities.length > 0) {
      andClauses.push({ city: { in: filters.cities } });
    }
    if (filters.interestedServices && filters.interestedServices.length > 0) {
      andClauses.push({ interestedService: { in: filters.interestedServices } });
    }
    if (filters.leadSources && filters.leadSources.length > 0) {
      andClauses.push({ leadSource: { in: filters.leadSources } });
    }
    if (filters.assignedToId) {
      andClauses.push({ assignedToId: filters.assignedToId });
    }
    if (filters.whatsappConsent) {
      andClauses.push({
        consents: {
          some: {
            channel: ChannelType.WHATSAPP,
            status: filters.whatsappConsent as ConsentStatus,
          },
        },
      });
    }
    if (filters.emailConsent) {
      andClauses.push({
        consents: {
          some: {
            channel: ChannelType.EMAIL,
            status: filters.emailConsent as ConsentStatus,
          },
        },
      });
    }
    if (filters.search) {
      const q = filters.search.trim();
      andClauses.push({
        OR: [
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
          { companyName: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          { city: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    return { AND: andClauses };
  }

  async evaluateAudience(channel: ChannelType, filters: SegmentFiltersInput = {}) {
    const where = this.buildContactWhere(filters);
    const contacts = await this.prisma.contact.findMany({
      where,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        companyName: true,
        phone: true,
        normalizedPhone: true,
        email: true,
        normalizedEmail: true,
        city: true,
        interestedService: true,
        consents: {
          where: { channel },
          select: { status: true },
        },
      },
    });

    const identifiers = contacts
      .map((c) => (channel === ChannelType.WHATSAPP ? c.normalizedPhone : c.normalizedEmail))
      .filter((val): val is string => Boolean(val));

    const activeSuppressions =
      identifiers.length > 0
        ? await this.prisma.suppressionEntry.findMany({
            where: {
              channel,
              isActive: true,
              identifier: { in: identifiers },
            },
            select: { identifier: true, contactId: true },
          })
        : [];

    const suppressedIdentifiers = new Set(activeSuppressions.map((s) => s.identifier));
    const suppressedContactIds = new Set(
      activeSuppressions.map((s) => s.contactId).filter((id): id is string => Boolean(id)),
    );

    let missingConsentCount = 0;
    let invalidIdentifierCount = 0;
    let suppressedCount = 0;
    const eligibleContacts: typeof contacts = [];

    for (const contact of contacts) {
      const destination =
        channel === ChannelType.WHATSAPP ? contact.normalizedPhone : contact.normalizedEmail;
      if (!destination) {
        invalidIdentifierCount += 1;
        continue;
      }

      if (suppressedIdentifiers.has(destination) || suppressedContactIds.has(contact.id)) {
        suppressedCount += 1;
        continue;
      }

      const consent = contact.consents[0]?.status ?? ConsentStatus.UNKNOWN;
      if (consent !== ConsentStatus.OPTED_IN) {
        missingConsentCount += 1;
        continue;
      }

      eligibleContacts.push(contact);
    }

    return {
      totalContacts: contacts.length,
      eligibleCount: eligibleContacts.length,
      missingConsentCount,
      invalidIdentifierCount,
      suppressedCount,
      excludedCount: contacts.length - eligibleContacts.length,
      eligibleContacts,
    };
  }

  async checkContactEligibility(
    contactId: string,
    channel: ChannelType,
  ): Promise<{ eligible: boolean; reason?: string; destination?: string }> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, deletedAt: null },
      include: {
        consents: { where: { channel } },
      },
    });

    if (!contact) {
      return { eligible: false, reason: 'CONTACT_NOT_FOUND' };
    }

    const destination =
      channel === ChannelType.WHATSAPP ? contact.normalizedPhone : contact.normalizedEmail;
    if (!destination) {
      return { eligible: false, reason: 'INVALID_IDENTIFIER' };
    }

    const suppression = await this.prisma.suppressionEntry.findFirst({
      where: {
        channel,
        isActive: true,
        OR: [{ identifier: destination }, { contactId: contact.id }],
      },
    });

    if (suppression) {
      return { eligible: false, reason: `SUPPRESSED:${suppression.reason}` };
    }

    const consent = contact.consents[0];
    if (!consent || consent.status !== ConsentStatus.OPTED_IN) {
      return { eligible: false, reason: 'MISSING_CHANNEL_CONSENT' };
    }

    return { eligible: true, destination };
  }
}
