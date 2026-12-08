import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  AutomationTrigger,
  ChannelType,
  ConsentStatus,
  LeadStatus,
  Prisma,
  TaskStatus,
} from '@prisma/client';
import * as ExcelJS from 'exceljs';
import {
  AuthenticatedUserProfile,
  RoleCode,
} from '@radhix/shared-types';
import {
  BulkAssignContactsInput,
  BulkTagContactsInput,
  CreateContactInput,
  CreateFollowUpInput,
  MergeContactsInput,
  UpdateContactInput,
} from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { AutomationService } from '../automation/automation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EligibilityService } from './eligibility.service';

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly auditService: AuditService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private triggerAutomation(
    trigger: AutomationTrigger,
    contactId: string,
    eventKey: string,
  ): void {
    try {
      const auto = this.moduleRef.get(AutomationService, {
        strict: false,
      });
      if (auto && typeof auto.evaluateTrigger === 'function') {
        setImmediate(() => {
          void auto.evaluateTrigger({ trigger, contactId, eventKey }).catch(() => undefined);
        });
      }
    } catch {
      // Optional in isolated unit tests
    }
  }

  async list(
    query: {
      page: number;
      limit: number;
      search?: string;
      leadStatus?: LeadStatus;
      tagId?: string;
      assignedToId?: string;
      city?: string;
      interestedService?: string;
      leadSource?: string;
      whatsappConsent?: ConsentStatus;
      emailConsent?: ConsentStatus;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    },
    currentUser: AuthenticatedUserProfile,
  ) {
    const isSalesScoped = currentUser.role.code === RoleCode.SALES_EXECUTIVE;

    const where = this.eligibilityService.buildContactWhere({
      search: query.search,
      leadStatuses: query.leadStatus ? [query.leadStatus] : undefined,
      tagIds: query.tagId ? [query.tagId] : undefined,
      assignedToId: isSalesScoped ? currentUser.id : query.assignedToId,
      cities: query.city ? [query.city] : undefined,
      interestedServices: query.interestedService ? [query.interestedService] : undefined,
      leadSources: query.leadSource ? [query.leadSource] : undefined,
      whatsappConsent: query.whatsappConsent,
      emailConsent: query.emailConsent,
    });

    const allowedSortFields = new Set([
      'createdAt',
      'updatedAt',
      'firstName',
      'companyName',
      'leadStatus',
    ]);
    const sortField =
      query.sortBy && allowedSortFields.has(query.sortBy)
        ? query.sortBy
        : 'createdAt';
    const orderBy = { [sortField]: query.sortOrder === 'asc' ? 'asc' : 'desc' };

    const [items, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        include: {
          assignedTo: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          tags: {
            include: { tag: { select: { id: true, name: true, color: true } } },
          },
          consents: {
            select: { channel: true, status: true, consentedAt: true, revokedAt: true },
          },
          suppressionEntries: {
            where: { isActive: true },
            select: { channel: true, reason: true },
          },
        },
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(id: string, currentUser: AuthenticatedUserProfile) {
    const contact = await this.prisma.contact.findFirst({
      where: { id, deletedAt: null },
      include: {
        assignedTo: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        customFields: true,
        tags: {
          include: { tag: true },
        },
        consents: true,
        suppressionEntries: { where: { isActive: true } },
        activities: {
          include: {
            actor: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        followUpTasks: {
          include: {
            assignedTo: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { dueAt: 'asc' },
        },
        campaignRecipients: {
          include: {
            campaign: { select: { id: true, name: true, channel: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });

    if (!contact) throw new NotFoundException('Contact not found');
    if (
      currentUser.role.code === RoleCode.SALES_EXECUTIVE &&
      contact.assignedToId !== currentUser.id
    ) {
      throw new ForbiddenException('You can only view contacts assigned to you');
    }

    return contact;
  }

  async create(input: CreateContactInput, currentUser: AuthenticatedUserProfile) {
    const phoneNorm = input.phone ? this.eligibilityService.normalizePhone(input.phone) : null;
    if (input.phone && phoneNorm && !phoneNorm.valid) {
      throw new BadRequestException(phoneNorm.error || 'Invalid phone number');
    }

    const emailNorm = input.email ? this.eligibilityService.normalizeEmail(input.email) : null;
    if (input.email && emailNorm && !emailNorm.valid) {
      throw new BadRequestException(emailNorm.error || 'Invalid email address');
    }

    if (!phoneNorm?.e164 && !emailNorm?.normalized) {
      throw new BadRequestException('Provide at least a valid phone number or email address');
    }

    if (!input.allowDuplicate) {
      const duplicateOr: Prisma.ContactWhereInput[] = [];
      if (phoneNorm?.e164) duplicateOr.push({ normalizedPhone: phoneNorm.e164 });
      if (emailNorm?.normalized) duplicateOr.push({ normalizedEmail: emailNorm.normalized });

      const existing = await this.prisma.contact.findFirst({
        where: { deletedAt: null, OR: duplicateOr },
        select: { id: true, firstName: true, lastName: true, phone: true, email: true },
      });

      if (existing) {
        throw new ConflictException({
          code: 'DUPLICATE_CONTACT',
          message: `Duplicate contact detected: ${existing.firstName} ${existing.lastName || ''} (${existing.phone || existing.email})`,
          details: existing,
        });
      }
    }

    const assignedToId =
      currentUser.role.code === RoleCode.SALES_EXECUTIVE
        ? currentUser.id
        : input.assignedToId || null;

    const now = new Date();
    const contact = await this.prisma.$transaction(async (tx) => {
      const created = await tx.contact.create({
        data: {
          firstName: input.firstName,
          lastName: input.lastName || null,
          companyName: input.companyName || null,
          phone: input.phone || null,
          normalizedPhone: phoneNorm?.e164 || null,
          email: input.email || null,
          normalizedEmail: emailNorm?.normalized || null,
          website: input.website || null,
          city: input.city || null,
          state: input.state || null,
          country: input.country || 'India',
          leadSource: input.leadSource || null,
          interestedService: input.interestedService || null,
          leadStatus: (input.leadStatus as LeadStatus) || LeadStatus.NEW,
          assignedToId,
          notes: input.notes || null,
        },
      });

      // Separate channel consent records (WhatsApp consent NEVER implies Email consent)
      await tx.contactConsent.createMany({
        data: [
          {
            contactId: created.id,
            channel: ChannelType.WHATSAPP,
            status: (input.whatsappConsentStatus as ConsentStatus) || ConsentStatus.UNKNOWN,
            source: input.consentSource || 'Manual Contact Form',
            evidence: input.consentEvidence || null,
            consentedAt:
              input.whatsappConsentStatus === 'OPTED_IN' ? now : null,
            revokedAt:
              input.whatsappConsentStatus === 'OPTED_OUT' ? now : null,
            updatedById: currentUser.id,
          },
          {
            contactId: created.id,
            channel: ChannelType.EMAIL,
            status: (input.emailConsentStatus as ConsentStatus) || ConsentStatus.UNKNOWN,
            source: input.consentSource || 'Manual Contact Form',
            evidence: input.consentEvidence || null,
            consentedAt:
              input.emailConsentStatus === 'OPTED_IN' ? now : null,
            revokedAt:
              input.emailConsentStatus === 'OPTED_OUT' ? now : null,
            updatedById: currentUser.id,
          },
        ],
      });

      if (input.tagIds && input.tagIds.length > 0) {
        await tx.contactTag.createMany({
          data: input.tagIds.map((tagId) => ({ contactId: created.id, tagId })),
          skipDuplicates: true,
        });
      }

      if (input.customFields && input.customFields.length > 0) {
        await tx.contactCustomField.createMany({
          data: input.customFields.map((cf) => ({
            contactId: created.id,
            fieldKey: cf.fieldKey,
            fieldName: cf.fieldName,
            fieldType: cf.fieldType,
            value: cf.value,
          })),
        });
      }

      await tx.contactActivity.create({
        data: {
          contactId: created.id,
          actorUserId: currentUser.id,
          type: 'CONTACT_CREATED',
          title: 'Contact added to Radhix CRM',
          description: `Lead status: ${created.leadStatus}`,
        },
      });

      return created;
    });

    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACT_CREATED',
      resource: 'contacts',
      resourceId: contact.id,
      summary: `Created contact ${contact.firstName} ${contact.lastName || ''}`.trim(),
    });

    this.triggerAutomation(AutomationTrigger.NEW_CONTACT, contact.id, `create-${contact.id}`);
    if (input.tagIds && input.tagIds.length > 0) {
      this.triggerAutomation(
        AutomationTrigger.CONTACT_TAG_ADDED,
        contact.id,
        `tags-${contact.id}-${input.tagIds.join(',')}`,
      );
    }

    return this.findOne(contact.id, currentUser);
  }

  async update(
    id: string,
    input: UpdateContactInput,
    currentUser: AuthenticatedUserProfile,
  ) {
    const existing = await this.findOne(id, currentUser);

    let normalizedPhone = existing.normalizedPhone;
    if (input.phone !== undefined) {
      if (!input.phone) {
        normalizedPhone = null;
      } else {
        const res = this.eligibilityService.normalizePhone(input.phone);
        if (!res.valid) throw new BadRequestException(res.error);
        normalizedPhone = res.e164;
      }
    }

    let normalizedEmail = existing.normalizedEmail;
    if (input.email !== undefined) {
      if (!input.email) {
        normalizedEmail = null;
      } else {
        const res = this.eligibilityService.normalizeEmail(input.email);
        if (!res.valid) throw new BadRequestException(res.error);
        normalizedEmail = res.normalized;
      }
    }

    // Prevent reactivating suppressed channel consent silently
    if (input.whatsappConsentStatus === 'OPTED_IN') {
      const suppressedWa = existing.suppressionEntries.find(
        (s) => s.channel === ChannelType.WHATSAPP && s.isActive,
      );
      if (suppressedWa) {
        throw new BadRequestException(
          `Contact is actively suppressed on WhatsApp (${suppressedWa.reason}) and cannot be opted in`,
        );
      }
    }
    if (input.emailConsentStatus === 'OPTED_IN') {
      const suppressedEmail = existing.suppressionEntries.find(
        (s) => s.channel === ChannelType.EMAIL && s.isActive,
      );
      if (suppressedEmail) {
        throw new BadRequestException(
          `Contact is actively suppressed on Email (${suppressedEmail.reason}) and cannot be opted in`,
        );
      }
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.contact.update({
        where: { id },
        data: {
          ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
          ...(input.lastName !== undefined ? { lastName: input.lastName || null } : {}),
          ...(input.companyName !== undefined ? { companyName: input.companyName || null } : {}),
          ...(input.phone !== undefined ? { phone: input.phone || null, normalizedPhone } : {}),
          ...(input.email !== undefined ? { email: input.email || null, normalizedEmail } : {}),
          ...(input.website !== undefined ? { website: input.website || null } : {}),
          ...(input.city !== undefined ? { city: input.city || null } : {}),
          ...(input.state !== undefined ? { state: input.state || null } : {}),
          ...(input.country !== undefined ? { country: input.country || null } : {}),
          ...(input.leadSource !== undefined ? { leadSource: input.leadSource || null } : {}),
          ...(input.interestedService !== undefined
            ? { interestedService: input.interestedService || null }
            : {}),
          ...(input.leadStatus !== undefined
            ? { leadStatus: input.leadStatus as LeadStatus }
            : {}),
          ...(input.assignedToId !== undefined &&
          currentUser.role.code !== RoleCode.SALES_EXECUTIVE
            ? { assignedToId: input.assignedToId || null }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        },
      });

      if (input.whatsappConsentStatus) {
        await tx.contactConsent.upsert({
          where: { contactId_channel: { contactId: id, channel: ChannelType.WHATSAPP } },
          update: {
            status: input.whatsappConsentStatus as ConsentStatus,
            source: input.consentSource || 'Manual CRM Update',
            evidence: input.consentEvidence || undefined,
            consentedAt: input.whatsappConsentStatus === 'OPTED_IN' ? now : undefined,
            revokedAt: input.whatsappConsentStatus === 'OPTED_OUT' ? now : undefined,
            updatedById: currentUser.id,
          },
          create: {
            contactId: id,
            channel: ChannelType.WHATSAPP,
            status: input.whatsappConsentStatus as ConsentStatus,
            source: input.consentSource || 'Manual CRM Update',
            consentedAt: input.whatsappConsentStatus === 'OPTED_IN' ? now : null,
            revokedAt: input.whatsappConsentStatus === 'OPTED_OUT' ? now : null,
            updatedById: currentUser.id,
          },
        });
      }

      if (input.emailConsentStatus) {
        await tx.contactConsent.upsert({
          where: { contactId_channel: { contactId: id, channel: ChannelType.EMAIL } },
          update: {
            status: input.emailConsentStatus as ConsentStatus,
            source: input.consentSource || 'Manual CRM Update',
            evidence: input.consentEvidence || undefined,
            consentedAt: input.emailConsentStatus === 'OPTED_IN' ? now : undefined,
            revokedAt: input.emailConsentStatus === 'OPTED_OUT' ? now : undefined,
            updatedById: currentUser.id,
          },
          create: {
            contactId: id,
            channel: ChannelType.EMAIL,
            status: input.emailConsentStatus as ConsentStatus,
            source: input.consentSource || 'Manual CRM Update',
            consentedAt: input.emailConsentStatus === 'OPTED_IN' ? now : null,
            revokedAt: input.emailConsentStatus === 'OPTED_OUT' ? now : null,
            updatedById: currentUser.id,
          },
        });
      }

      if (input.tagIds) {
        await tx.contactTag.deleteMany({ where: { contactId: id } });
        if (input.tagIds.length > 0) {
          await tx.contactTag.createMany({
            data: input.tagIds.map((tagId) => ({ contactId: id, tagId })),
            skipDuplicates: true,
          });
        }
      }

      if (input.customFields) {
        await tx.contactCustomField.deleteMany({ where: { contactId: id } });
        if (input.customFields.length > 0) {
          await tx.contactCustomField.createMany({
            data: input.customFields.map((cf) => ({
              contactId: id,
              fieldKey: cf.fieldKey,
              fieldName: cf.fieldName,
              fieldType: cf.fieldType,
              value: cf.value,
            })),
          });
        }
      }

      await tx.contactActivity.create({
        data: {
          contactId: id,
          actorUserId: currentUser.id,
          type:
            input.leadStatus && input.leadStatus !== existing.leadStatus
              ? 'LEAD_STATUS_CHANGED'
              : 'CONTACT_UPDATED',
          title:
            input.leadStatus && input.leadStatus !== existing.leadStatus
              ? `Lead status changed from ${existing.leadStatus} to ${input.leadStatus}`
              : 'Contact details updated',
        },
      });
    });

    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACT_UPDATED',
      resource: 'contacts',
      resourceId: id,
      summary: `Updated contact ${existing.firstName} ${existing.lastName || ''}`.trim(),
    });

    if (input.leadStatus && input.leadStatus !== existing.leadStatus) {
      this.triggerAutomation(
        AutomationTrigger.LEAD_STATUS_CHANGED,
        id,
        `status-${id}-${input.leadStatus}-${Date.now()}`,
      );
    }
    if (input.tagIds && input.tagIds.length > 0) {
      this.triggerAutomation(
        AutomationTrigger.CONTACT_TAG_ADDED,
        id,
        `tags-${id}-${input.tagIds.join(',')}-${Date.now()}`,
      );
    }

    return this.findOne(id, currentUser);
  }

  async softDelete(id: string, currentUser: AuthenticatedUserProfile) {
    const existing = await this.findOne(id, currentUser);
    await this.prisma.contact.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACT_DELETED',
      resource: 'contacts',
      resourceId: id,
      summary: `Soft-deleted contact ${existing.firstName} ${existing.lastName || ''}`.trim(),
    });
    return { deleted: true, id };
  }

  async bulkTag(input: BulkTagContactsInput, currentUser: AuthenticatedUserProfile) {
    if (input.mode === 'ADD') {
      const pairs = input.contactIds.flatMap((contactId) =>
        input.tagIds.map((tagId) => ({ contactId, tagId })),
      );
      await this.prisma.contactTag.createMany({
        data: pairs,
        skipDuplicates: true,
      });
    } else {
      await this.prisma.contactTag.deleteMany({
        where: {
          contactId: { in: input.contactIds },
          tagId: { in: input.tagIds },
        },
      });
    }

    await this.auditService.log({
      userId: currentUser.id,
      action: `CONTACTS_BULK_TAG_${input.mode}`,
      resource: 'contacts',
      summary: `${input.mode === 'ADD' ? 'Added' : 'Removed'} ${input.tagIds.length} tag(s) across ${input.contactIds.length} contacts`,
    });

    return { updatedCount: input.contactIds.length };
  }

  async bulkAssign(input: BulkAssignContactsInput, currentUser: AuthenticatedUserProfile) {
    const result = await this.prisma.contact.updateMany({
      where: { id: { in: input.contactIds }, deletedAt: null },
      data: { assignedToId: input.assignedToId },
    });

    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACTS_BULK_ASSIGNED',
      resource: 'contacts',
      summary: `Assigned ${result.count} contacts to employee ${input.assignedToId || 'Unassigned'}`,
    });

    return { updatedCount: result.count };
  }

  async findDuplicates() {
    const contacts = await this.prisma.contact.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        companyName: true,
        phone: true,
        normalizedPhone: true,
        email: true,
        normalizedEmail: true,
        leadStatus: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const phoneGroups = new Map<string, typeof contacts>();
    const emailGroups = new Map<string, typeof contacts>();

    for (const c of contacts) {
      if (c.normalizedPhone) {
        const list = phoneGroups.get(c.normalizedPhone) || [];
        list.push(c);
        phoneGroups.set(c.normalizedPhone, list);
      }
      if (c.normalizedEmail) {
        const list = emailGroups.get(c.normalizedEmail) || [];
        list.push(c);
        emailGroups.set(c.normalizedEmail, list);
      }
    }

    const clusters: Array<{
      matchType: 'PHONE' | 'EMAIL';
      matchValue: string;
      contacts: typeof contacts;
    }> = [];

    for (const [phone, group] of phoneGroups.entries()) {
      if (group.length > 1) {
        clusters.push({ matchType: 'PHONE', matchValue: phone, contacts: group });
      }
    }
    for (const [email, group] of emailGroups.entries()) {
      if (group.length > 1) {
        clusters.push({ matchType: 'EMAIL', matchValue: email, contacts: group });
      }
    }

    return clusters;
  }

  async mergeDuplicates(
    input: MergeContactsInput,
    currentUser: AuthenticatedUserProfile,
  ) {
    const secondaryIds = input.secondaryContactIds.filter(
      (id) => id !== input.primaryContactId,
    );
    if (secondaryIds.length === 0) {
      throw new BadRequestException('Select at least one secondary contact to merge');
    }

    const primary = await this.prisma.contact.findFirst({
      where: { id: input.primaryContactId, deletedAt: null },
      include: { consents: true },
    });
    if (!primary) throw new NotFoundException('Primary contact not found');

    const secondaries = await this.prisma.contact.findMany({
      where: { id: { in: secondaryIds }, deletedAt: null },
      include: { tags: true, consents: true },
    });
    if (secondaries.length === 0) {
      throw new NotFoundException('No valid secondary contacts found');
    }

    await this.prisma.$transaction(async (tx) => {
      // Fill missing scalar details from secondaries onto primary without overwriting existing primary fields
      const mergedPhone = primary.phone || secondaries.find((s) => s.phone)?.phone || null;
      const mergedNormPhone =
        primary.normalizedPhone || secondaries.find((s) => s.normalizedPhone)?.normalizedPhone || null;
      const mergedEmail = primary.email || secondaries.find((s) => s.email)?.email || null;
      const mergedNormEmail =
        primary.normalizedEmail || secondaries.find((s) => s.normalizedEmail)?.normalizedEmail || null;
      const mergedCompany =
        primary.companyName || secondaries.find((s) => s.companyName)?.companyName || null;

      await tx.contact.update({
        where: { id: primary.id },
        data: {
          phone: mergedPhone,
          normalizedPhone: mergedNormPhone,
          email: mergedEmail,
          normalizedEmail: mergedNormEmail,
          companyName: mergedCompany,
        },
      });

      // Merge tags
      const tagIds = secondaries.flatMap((s) => s.tags.map((t) => t.tagId));
      if (tagIds.length > 0) {
        await tx.contactTag.createMany({
          data: tagIds.map((tagId) => ({ contactId: primary.id, tagId })),
          skipDuplicates: true,
        });
      }

      // Preserve strictest consent (OPTED_OUT wins over OPTED_IN/UNKNOWN)
      for (const channel of [ChannelType.WHATSAPP, ChannelType.EMAIL]) {
        const allStatuses = [
          primary.consents.find((c) => c.channel === channel)?.status,
          ...secondaries.map((s) => s.consents.find((c) => c.channel === channel)?.status),
        ].filter(Boolean) as ConsentStatus[];

        const resolvedStatus = allStatuses.includes(ConsentStatus.OPTED_OUT)
          ? ConsentStatus.OPTED_OUT
          : allStatuses.includes(ConsentStatus.OPTED_IN)
            ? ConsentStatus.OPTED_IN
            : ConsentStatus.UNKNOWN;

        await tx.contactConsent.upsert({
          where: { contactId_channel: { contactId: primary.id, channel } },
          update: { status: resolvedStatus, updatedById: currentUser.id },
          create: {
            contactId: primary.id,
            channel,
            status: resolvedStatus,
            source: 'Contact Merge',
            updatedById: currentUser.id,
          },
        });
      }

      // Re-point related records
      await tx.contactActivity.updateMany({
        where: { contactId: { in: secondaryIds } },
        data: { contactId: primary.id },
      });
      await tx.followUpTask.updateMany({
        where: { contactId: { in: secondaryIds } },
        data: { contactId: primary.id },
      });
      await tx.suppressionEntry.updateMany({
        where: { contactId: { in: secondaryIds } },
        data: { contactId: primary.id },
      });

      await tx.contact.updateMany({
        where: { id: { in: secondaryIds } },
        data: { deletedAt: new Date() },
      });

      await tx.contactActivity.create({
        data: {
          contactId: primary.id,
          actorUserId: currentUser.id,
          type: 'CONTACT_MERGED',
          title: `Merged ${secondaries.length} duplicate contact(s)`,
          description: `Merged IDs: ${secondaryIds.join(', ')}`,
        },
      });
    });

    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACTS_MERGED',
      resource: 'contacts',
      resourceId: primary.id,
      summary: `Merged ${secondaries.length} duplicate contacts into ${primary.firstName}`,
    });

    return this.findOne(primary.id, currentUser);
  }

  async addNote(
    contactId: string,
    note: string,
    currentUser: AuthenticatedUserProfile,
  ) {
    await this.findOne(contactId, currentUser);
    return this.prisma.contactActivity.create({
      data: {
        contactId,
        actorUserId: currentUser.id,
        type: 'NOTE',
        title: 'Internal note added',
        description: note,
      },
      include: {
        actor: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async addFollowUp(
    contactId: string,
    input: CreateFollowUpInput,
    currentUser: AuthenticatedUserProfile,
  ) {
    await this.findOne(contactId, currentUser);
    const task = await this.prisma.followUpTask.create({
      data: {
        contactId,
        assignedToId: input.assignedToId || currentUser.id,
        createdById: currentUser.id,
        title: input.title,
        description: input.description || null,
        dueAt: new Date(input.dueAt),
        priority: input.priority,
      },
      include: {
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    await this.prisma.contactActivity.create({
      data: {
        contactId,
        actorUserId: currentUser.id,
        type: 'FOLLOW_UP_CREATED',
        title: `Follow-up scheduled: ${input.title}`,
        description: `Due at ${task.dueAt.toISOString()}`,
      },
    });

    return task;
  }

  async updateFollowUpStatus(
    taskId: string,
    status: TaskStatus,
    currentUser: AuthenticatedUserProfile,
  ) {
    const task = await this.prisma.followUpTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Follow-up task not found');

    return this.prisma.followUpTask.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === TaskStatus.COMPLETED ? new Date() : null,
      },
    });
  }

  async exportContacts(
    format: 'csv' | 'xlsx',
    filters: { search?: string; leadStatus?: LeadStatus; tagId?: string },
    currentUser: AuthenticatedUserProfile,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const isSalesScoped = currentUser.role.code === RoleCode.SALES_EXECUTIVE;
    const where = this.eligibilityService.buildContactWhere({
      search: filters.search,
      leadStatuses: filters.leadStatus ? [filters.leadStatus] : undefined,
      tagIds: filters.tagId ? [filters.tagId] : undefined,
      assignedToId: isSalesScoped ? currentUser.id : undefined,
    });

    const contacts = await this.prisma.contact.findMany({
      where,
      include: {
        tags: { include: { tag: { select: { name: true } } } },
        consents: { select: { channel: true, status: true } },
        assignedTo: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 25000,
    });

    const rows = contacts.map((c) => {
      const waConsent =
        c.consents.find((x) => x.channel === ChannelType.WHATSAPP)?.status || 'UNKNOWN';
      const emailConsent =
        c.consents.find((x) => x.channel === ChannelType.EMAIL)?.status || 'UNKNOWN';
      return {
        firstName: c.firstName,
        lastName: c.lastName || '',
        companyName: c.companyName || '',
        phone: c.normalizedPhone || c.phone || '',
        email: c.normalizedEmail || c.email || '',
        city: c.city || '',
        state: c.state || '',
        country: c.country || '',
        leadSource: c.leadSource || '',
        interestedService: c.interestedService || '',
        leadStatus: c.leadStatus,
        whatsappConsent: waConsent,
        emailConsent,
        tags: c.tags.map((t) => t.tag.name).join(', '),
        assignedTo: c.assignedTo
          ? `${c.assignedTo.firstName} ${c.assignedTo.lastName}`
          : '',
        createdAt: c.createdAt.toISOString(),
      };
    });

    await this.auditService.log({
      userId: currentUser.id,
      action: 'CONTACTS_EXPORTED',
      resource: 'contacts',
      summary: `Exported ${rows.length} contacts as ${format.toUpperCase()}`,
    });

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Radhix Contacts');
      sheet.columns = [
        { header: 'First Name', key: 'firstName', width: 18 },
        { header: 'Last Name', key: 'lastName', width: 18 },
        { header: 'Company', key: 'companyName', width: 24 },
        { header: 'Phone', key: 'phone', width: 18 },
        { header: 'Email', key: 'email', width: 28 },
        { header: 'City', key: 'city', width: 16 },
        { header: 'State', key: 'state', width: 16 },
        { header: 'Country', key: 'country', width: 14 },
        { header: 'Lead Source', key: 'leadSource', width: 18 },
        { header: 'Interested Service', key: 'interestedService', width: 22 },
        { header: 'Lead Status', key: 'leadStatus', width: 15 },
        { header: 'WhatsApp Consent', key: 'whatsappConsent', width: 18 },
        { header: 'Email Consent', key: 'emailConsent', width: 18 },
        { header: 'Tags', key: 'tags', width: 28 },
        { header: 'Assigned To', key: 'assignedTo', width: 22 },
        { header: 'Created Date', key: 'createdAt', width: 24 },
      ];
      sheet.addRows(rows);
      const buf = Buffer.from(await workbook.xlsx.writeBuffer());
      return {
        buffer: buf,
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: `radhix-contacts-${new Date().toISOString().slice(0, 10)}.xlsx`,
      };
    }

    const headers = [
      'First Name',
      'Last Name',
      'Company',
      'Phone',
      'Email',
      'City',
      'State',
      'Country',
      'Lead Source',
      'Interested Service',
      'Lead Status',
      'WhatsApp Consent',
      'Email Consent',
      'Tags',
      'Assigned To',
      'Created Date',
    ];
    const escapeCsv = (val: string) =>
      `"${String(val).replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) =>
        [
          r.firstName,
          r.lastName,
          r.companyName,
          r.phone,
          r.email,
          r.city,
          r.state,
          r.country,
          r.leadSource,
          r.interestedService,
          r.leadStatus,
          r.whatsappConsent,
          r.emailConsent,
          r.tags,
          r.assignedTo,
          r.createdAt,
        ]
          .map(escapeCsv)
          .join(','),
      ),
    ];

    return {
      buffer: Buffer.from(csvLines.join('\r\n'), 'utf8'),
      mimeType: 'text/csv; charset=utf-8',
      fileName: `radhix-contacts-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  }
}
