import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ChannelType,
  ConsentStatus,
  ImportStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import * as ExcelJS from 'exceljs';
import { parseString } from 'fast-csv';
import { AuthenticatedUserProfile } from '@radhix/shared-types';
import { ImportConfirmInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { EligibilityService } from './eligibility.service';

export interface ParsedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
}

const CONTACT_FIELD_ALIASES: Record<string, string> = {
  first_name: 'firstName',
  firstname: 'firstName',
  'first name': 'firstName',
  name: 'firstName',
  last_name: 'lastName',
  lastname: 'lastName',
  'last name': 'lastName',
  company: 'companyName',
  company_name: 'companyName',
  'company name': 'companyName',
  phone: 'phone',
  phone_number: 'phone',
  mobile: 'phone',
  whatsapp: 'phone',
  email: 'email',
  email_address: 'email',
  website: 'website',
  city: 'city',
  state: 'state',
  country: 'country',
  lead_source: 'leadSource',
  source: 'leadSource',
  interested_service: 'interestedService',
  service: 'interestedService',
  notes: 'notes',
};

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listJobs() {
    return this.prisma.contactImportJob.findMany({
      include: {
        uploadedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  async getJob(id: string) {
    const job = await this.prisma.contactImportJob.findUnique({
      where: { id },
      include: {
        uploadedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });
    if (!job) throw new NotFoundException('Import job not found');
    return job;
  }

  async uploadFile(
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    user: AuthenticatedUserProfile,
  ) {
    const lowerName = file.originalname.toLowerCase();
    const isCsv = lowerName.endsWith('.csv');
    const isXlsx = lowerName.endsWith('.xlsx');

    if (!isCsv && !isXlsx) {
      throw new BadRequestException('Only .csv and .xlsx files are supported');
    }

    const rows = isCsv
      ? await this.parseCsvBuffer(file.buffer)
      : await this.parseXlsxBuffer(file.buffer);

    if (rows.length === 0) {
      throw new BadRequestException('Uploaded file contains no data rows');
    }

    const headers = Object.keys(rows[0].raw);
    const suggestedMapping: Record<string, string> = {};
    for (const h of headers) {
      const normalized = h.trim().toLowerCase();
      if (CONTACT_FIELD_ALIASES[normalized]) {
        suggestedMapping[h] = CONTACT_FIELD_ALIASES[normalized];
      }
    }

    const job = await this.prisma.contactImportJob.create({
      data: {
        uploadedById: user.id,
        fileName: file.originalname,
        fileSize: file.size,
        mimeType: file.mimetype,
        status: ImportStatus.UPLOADED,
        totalRows: rows.length,
        columnMapping: suggestedMapping as Prisma.InputJsonValue,
        rawRowsPreview: rows as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      id: job.id,
      fileName: job.fileName,
      totalRows: rows.length,
      headers,
      suggestedMapping,
      previewRows: rows.slice(0, 10),
    };
  }

  async previewValidation(id: string, columnMapping: Record<string, string>) {
    const job = await this.getJob(id);
    const rows = (job.rawRowsPreview as unknown as ParsedImportRow[]) || [];

    const evaluation = await this.evaluateRows(rows, columnMapping);

    await this.prisma.contactImportJob.update({
      where: { id },
      data: {
        status: ImportStatus.VALIDATED,
        columnMapping: columnMapping as Prisma.InputJsonValue,
        validRows: evaluation.validRecords.length,
        invalidRows: evaluation.invalidRecords.length,
        duplicateRows: evaluation.duplicateRecords.length,
        errorReport: {
          invalidRecords: evaluation.invalidRecords.slice(0, 200),
          duplicateRecords: evaluation.duplicateRecords.slice(0, 200),
        } as Prisma.InputJsonValue,
      },
    });

    return {
      jobId: id,
      totalRows: rows.length,
      validCount: evaluation.validRecords.length,
      invalidCount: evaluation.invalidRecords.length,
      duplicateCount: evaluation.duplicateRecords.length,
      invalidRecords: evaluation.invalidRecords.slice(0, 50),
      duplicateRecords: evaluation.duplicateRecords.slice(0, 50),
      validSample: evaluation.validRecords.slice(0, 10),
    };
  }

  async confirmImport(
    id: string,
    input: ImportConfirmInput,
    user: AuthenticatedUserProfile,
  ) {
    const job = await this.getJob(id);
    if (job.status === ImportStatus.COMPLETED) {
      throw new BadRequestException('This import job has already been executed');
    }

    const rows = (job.rawRowsPreview as unknown as ParsedImportRow[]) || [];
    const evaluation = await this.evaluateRows(rows, input.columnMapping);

    const recordsToCreate =
      input.duplicateStrategy === 'CREATE_NEW'
        ? [...evaluation.validRecords, ...evaluation.duplicateRecords.map((d) => d.mapped)]
        : evaluation.validRecords;

    let importedCount = 0;
    const now = new Date();
    const BATCH_SIZE = 500;
    const defaultTagIds = input.defaultTagIds || [];

    const prepared = recordsToCreate
      .filter((rec): rec is NonNullable<typeof rec> => Boolean(rec))
      .map((rec) => ({
        id: randomUUID(),
        rec,
      }));

    await this.prisma.$transaction(
      async (tx) => {
        for (let i = 0; i < prepared.length; i += BATCH_SIZE) {
          const chunk = prepared.slice(i, i + BATCH_SIZE);

          await tx.contact.createMany({
            data: chunk.map(({ id: contactId, rec }) => ({
              id: contactId,
              firstName: rec.firstName,
              lastName: rec.lastName || null,
              companyName: rec.companyName || null,
              phone: rec.phone || null,
              normalizedPhone: rec.normalizedPhone || null,
              email: rec.email || null,
              normalizedEmail: rec.normalizedEmail || null,
              website: rec.website || null,
              city: rec.city || null,
              state: rec.state || null,
              country: rec.country || 'India',
              leadSource: rec.leadSource || 'CSV/XLSX Import',
              interestedService: rec.interestedService || null,
              notes: rec.notes || null,
              assignedToId: user.id,
            })),
          });

          await tx.contactConsent.createMany({
            data: chunk.flatMap(({ id: contactId }) => [
              {
                contactId,
                channel: ChannelType.WHATSAPP,
                status: input.whatsappConsent as ConsentStatus,
                source: input.consentSource,
                consentedAt: input.whatsappConsent === 'OPTED_IN' ? now : null,
                revokedAt: input.whatsappConsent === 'OPTED_OUT' ? now : null,
                updatedById: user.id,
              },
              {
                contactId,
                channel: ChannelType.EMAIL,
                status: input.emailConsent as ConsentStatus,
                source: input.consentSource,
                consentedAt: input.emailConsent === 'OPTED_IN' ? now : null,
                revokedAt: input.emailConsent === 'OPTED_OUT' ? now : null,
                updatedById: user.id,
              },
            ]),
          });

          if (defaultTagIds.length > 0) {
            await tx.contactTag.createMany({
              data: chunk.flatMap(({ id: contactId }) =>
                defaultTagIds.map((tagId) => ({ contactId, tagId })),
              ),
              skipDuplicates: true,
            });
          }

          await tx.contactActivity.createMany({
            data: chunk.map(({ id: contactId }) => ({
              contactId,
              actorUserId: user.id,
              type: 'CONTACT_IMPORTED',
              title: `Imported from ${job.fileName}`,
            })),
          });

          importedCount += chunk.length;
        }
      },
      { maxWait: 15000, timeout: 120000 },
    );

    const skippedRows =
      evaluation.invalidRecords.length +
      (input.duplicateStrategy === 'SKIP' ? evaluation.duplicateRecords.length : 0);

    const updatedJob = await this.prisma.contactImportJob.update({
      where: { id },
      data: {
        status: ImportStatus.COMPLETED,
        columnMapping: input.columnMapping as Prisma.InputJsonValue,
        validRows: evaluation.validRecords.length,
        invalidRows: evaluation.invalidRecords.length,
        duplicateRows: evaluation.duplicateRecords.length,
        importedRows: importedCount,
        skippedRows,
        completedAt: now,
        reportSummary: {
          importedRows: importedCount,
          skippedInvalid: evaluation.invalidRecords.length,
          skippedDuplicates:
            input.duplicateStrategy === 'SKIP' ? evaluation.duplicateRecords.length : 0,
          duplicateStrategy: input.duplicateStrategy,
        } as Prisma.InputJsonValue,
      },
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CONTACTS_IMPORTED',
      resource: 'imports',
      resourceId: id,
      summary: `Imported ${importedCount} contacts from ${job.fileName} (${skippedRows} skipped)`,
    });

    await this.notificationsService.createForUser({
      userId: user.id,
      type: NotificationType.IMPORT_COMPLETED,
      title: 'Contact Import Completed',
      message: `${importedCount} contacts imported from ${job.fileName} (${skippedRows} skipped).`,
      linkUrl: '/contacts/import',
    });

    return updatedJob;
  }

  private async evaluateRows(
    rows: ParsedImportRow[],
    columnMapping: Record<string, string>,
  ) {
    const existingContacts = await this.prisma.contact.findMany({
      where: { deletedAt: null },
      select: { id: true, normalizedPhone: true, normalizedEmail: true },
    });

    const existingPhones = new Set(
      existingContacts.map((c) => c.normalizedPhone).filter((v): v is string => Boolean(v)),
    );
    const existingEmails = new Set(
      existingContacts.map((c) => c.normalizedEmail).filter((v): v is string => Boolean(v)),
    );
    const seenPhonesInFile = new Set<string>();
    const seenEmailsInFile = new Set<string>();

    const validRecords: Array<{
      rowNumber: number;
      firstName: string;
      lastName?: string;
      companyName?: string;
      phone?: string;
      normalizedPhone?: string | null;
      email?: string;
      normalizedEmail?: string | null;
      website?: string;
      city?: string;
      state?: string;
      country?: string;
      leadSource?: string;
      interestedService?: string;
      notes?: string;
    }> = [];

    const invalidRecords: Array<{ rowNumber: number; reasons: string[]; raw: Record<string, string> }> = [];
    const duplicateRecords: Array<{
      rowNumber: number;
      reason: string;
      raw: Record<string, string>;
      mapped: (typeof validRecords)[number];
    }> = [];

    for (const row of rows) {
      const mapped: Record<string, string> = {};
      for (const [csvCol, targetField] of Object.entries(columnMapping)) {
        if (!targetField || targetField === 'IGNORE') continue;
        mapped[targetField] = (row.raw[csvCol] || '').trim();
      }

      const reasons: string[] = [];
      if (!mapped.firstName) {
        reasons.push('Missing first name');
      }

      let normalizedPhone: string | null = null;
      if (mapped.phone) {
        const pRes = this.eligibilityService.normalizePhone(mapped.phone);
        if (!pRes.valid) reasons.push(pRes.error || 'Invalid phone number');
        else normalizedPhone = pRes.e164;
      }

      let normalizedEmail: string | null = null;
      if (mapped.email) {
        const eRes = this.eligibilityService.normalizeEmail(mapped.email);
        if (!eRes.valid) reasons.push(eRes.error || 'Invalid email');
        else normalizedEmail = eRes.normalized;
      }

      if (!normalizedPhone && !normalizedEmail) {
        reasons.push('At least one valid phone or email is required');
      }

      if (reasons.length > 0) {
        invalidRecords.push({ rowNumber: row.rowNumber, reasons, raw: row.raw });
        continue;
      }

      const recordObj = {
        rowNumber: row.rowNumber,
        firstName: mapped.firstName,
        lastName: mapped.lastName,
        companyName: mapped.companyName,
        phone: mapped.phone,
        normalizedPhone,
        email: mapped.email,
        normalizedEmail,
        website: mapped.website,
        city: mapped.city,
        state: mapped.state,
        country: mapped.country || 'India',
        leadSource: mapped.leadSource,
        interestedService: mapped.interestedService,
        notes: mapped.notes,
      };

      const dupReasons: string[] = [];
      if (normalizedPhone && existingPhones.has(normalizedPhone)) {
        dupReasons.push(`Phone ${normalizedPhone} exists in CRM`);
      } else if (normalizedPhone && seenPhonesInFile.has(normalizedPhone)) {
        dupReasons.push(`Phone ${normalizedPhone} duplicated in file`);
      }

      if (normalizedEmail && existingEmails.has(normalizedEmail)) {
        dupReasons.push(`Email ${normalizedEmail} exists in CRM`);
      } else if (normalizedEmail && seenEmailsInFile.has(normalizedEmail)) {
        dupReasons.push(`Email ${normalizedEmail} duplicated in file`);
      }

      if (normalizedPhone) seenPhonesInFile.add(normalizedPhone);
      if (normalizedEmail) seenEmailsInFile.add(normalizedEmail);

      if (dupReasons.length > 0) {
        duplicateRecords.push({
          rowNumber: row.rowNumber,
          reason: dupReasons.join('; '),
          raw: row.raw,
          mapped: recordObj,
        });
        continue;
      }

      validRecords.push(recordObj);
    }

    return { validRecords, invalidRecords, duplicateRecords };
  }

  private async parseCsvBuffer(buffer: Buffer): Promise<ParsedImportRow[]> {
    const content = buffer.toString('utf8').replace(/^\uFEFF/, '');
    return new Promise((resolve, reject) => {
      const rows: ParsedImportRow[] = [];
      let index = 1;
      parseString(content, { headers: true, trim: true, ignoreEmpty: true })
        .on('error', (error) => reject(new BadRequestException(`CSV parse error: ${error.message}`)))
        .on('data', (row: Record<string, string>) => {
          rows.push({ rowNumber: index++, raw: row });
        })
        .on('end', () => resolve(rows));
    });
  }

  private async parseXlsxBuffer(buffer: Buffer): Promise<ParsedImportRow[]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];

    const headers: string[] = [];
    const rows: ParsedImportRow[] = [];

    sheet.eachRow((row, rowNumber) => {
      const values = row.values as Array<unknown>;
      if (rowNumber === 1) {
        for (let i = 1; i < values.length; i++) {
          headers[i] = String(values[i] ?? `Column_${i}`).trim();
        }
        return;
      }
      const raw: Record<string, string> = {};
      let hasData = false;
      for (let i = 1; i < headers.length; i++) {
        const header = headers[i];
        if (!header) continue;
        const cellVal = values[i];
        const str =
          cellVal && typeof cellVal === 'object' && 'text' in cellVal
            ? String((cellVal as { text: unknown }).text)
            : cellVal && typeof cellVal === 'object' && 'result' in cellVal
              ? String((cellVal as { result: unknown }).result ?? '')
              : String(cellVal ?? '');
        if (str.trim()) hasData = true;
        raw[header] = str.trim();
      }
      if (hasData) {
        rows.push({ rowNumber: rowNumber - 1, raw });
      }
    });

    return rows;
  }
}
