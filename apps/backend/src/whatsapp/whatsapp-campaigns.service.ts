import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CampaignStatus,
  ChannelType,
  NotificationType,
  OutboxStatus,
  Prisma,
  RecipientStatus,
} from '@prisma/client';
import { AuthenticatedUserProfile, QueueName } from '@radhix/shared-types';
import {
  CreateWhatsAppCampaignInput,
  SegmentFiltersInput,
} from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { EligibilityService } from '../contacts/eligibility.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
import { MetaCloudApiService } from './meta-cloud-api.service';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';

const WHATSAPP_ESTIMATED_COST_PER_MSG_INR = 0.88;

const STATUS_RANK: Record<string, number> = {
  PENDING: 1,
  QUEUED: 2,
  SUBMITTED: 3,
  SENT: 4,
  DELIVERED: 5,
  READ: 6,
  REPLIED: 7,
};

@Injectable()
export class WhatsAppCampaignsService {
  private readonly logger = new Logger(WhatsAppCampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly accountsService: WhatsAppAccountsService,
    private readonly metaApi: MetaCloudApiService,
    private readonly queueService: QueueService,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async estimateAudience(params: {
    segmentId?: string | null;
    tagIds?: string[];
    filters?: SegmentFiltersInput;
  }) {
    const mergedFilters = await this.resolveAudienceFilters(params);
    const evaluation = await this.eligibilityService.evaluateAudience(
      ChannelType.WHATSAPP,
      mergedFilters,
    );

    return {
      totalContacts: evaluation.totalContacts,
      eligibleCount: evaluation.eligibleCount,
      missingConsentCount: evaluation.missingConsentCount,
      invalidIdentifierCount: evaluation.invalidIdentifierCount,
      suppressedCount: evaluation.suppressedCount,
      excludedCount: evaluation.excludedCount,
      estimatedCostInr: Number(
        (evaluation.eligibleCount * WHATSAPP_ESTIMATED_COST_PER_MSG_INR).toFixed(2),
      ),
    };
  }

  async list(page = 1, limit = 20, status?: CampaignStatus) {
    const where: Prisma.CampaignWhereInput = {
      deletedAt: null,
      channel: ChannelType.WHATSAPP,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        include: {
          whatsappAccount: { select: { id: true, name: true, displayPhoneNumber: true } },
          whatsappTemplate: { select: { id: true, name: true, language: true, status: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { recipients: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.campaign.count({ where }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async create(input: CreateWhatsAppCampaignInput, user: AuthenticatedUserProfile) {
    const template = await this.prisma.whatsAppTemplate.findUnique({
      where: { id: input.whatsappTemplateId },
    });
    if (!template || template.accountId !== input.whatsappAccountId) {
      throw new BadRequestException('Selected WhatsApp template does not belong to account');
    }
    if (template.status.toUpperCase() !== 'APPROVED') {
      throw new BadRequestException(
        `Only APPROVED templates can be used for promotional WhatsApp campaigns (current status: ${template.status})`,
      );
    }

    const filters = await this.resolveAudienceFilters({
      segmentId: input.segmentId,
      tagIds: input.tagIds,
      filters: input.filters,
    });
    const evaluation = await this.eligibilityService.evaluateAudience(
      ChannelType.WHATSAPP,
      filters,
    );

    const estimatedCostInr = Number(
      (evaluation.eligibleCount * WHATSAPP_ESTIMATED_COST_PER_MSG_INR).toFixed(2),
    );

    const campaign = await this.prisma.$transaction(async (tx) => {
      const created = await tx.campaign.create({
        data: {
          name: input.name,
          description: input.description || null,
          objective: input.objective || null,
          channel: ChannelType.WHATSAPP,
          status: CampaignStatus.DRAFT,
          whatsappAccountId: input.whatsappAccountId,
          whatsappTemplateId: input.whatsappTemplateId,
          templateVariables: (input.templateVariables || {}) as Prisma.InputJsonValue,
          dailyLimit: input.dailyLimit || null,
          sendingRatePerSec: input.sendingRatePerSec || 20,
          estimatedCostInr,
          totalAudienceCount: evaluation.totalContacts,
          eligibleCount: evaluation.eligibleCount,
          excludedCount: evaluation.excludedCount,
          createdById: user.id,
        },
      });

      await tx.campaignAudience.create({
        data: {
          campaignId: created.id,
          segmentId: input.segmentId || null,
          tagIds: (input.tagIds || []) as Prisma.InputJsonValue,
          filters: filters as Prisma.InputJsonValue,
          summary: {
            totalContacts: evaluation.totalContacts,
            eligibleCount: evaluation.eligibleCount,
            missingConsentCount: evaluation.missingConsentCount,
            invalidIdentifierCount: evaluation.invalidIdentifierCount,
            suppressedCount: evaluation.suppressedCount,
          } as Prisma.InputJsonValue,
        },
      });

      return created;
    });

    await this.auditService.log({
      userId: user.id,
      action: 'WHATSAPP_CAMPAIGN_CREATED',
      resource: 'campaigns',
      resourceId: campaign.id,
      summary: `Created WhatsApp campaign "${campaign.name}" (${evaluation.eligibleCount} eligible recipients)`,
    });

    return campaign;
  }

  async sendTestMessage(
    campaignId: string,
    toPhone: string,
    user: AuthenticatedUserProfile,
  ) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { whatsappTemplate: true },
    });
    if (!campaign || !campaign.whatsappAccountId || !campaign.whatsappTemplate) {
      throw new NotFoundException('WhatsApp campaign not found');
    }

    const norm = this.eligibilityService.normalizePhone(toPhone);
    if (!norm.valid || !norm.e164) {
      throw new BadRequestException(norm.error || 'Invalid test phone number');
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    const vars = (campaign.templateVariables as Record<string, string>) || {};
    const orderedParams = this.buildTemplateParams(
      campaign.whatsappTemplate.variablesCount,
      vars,
      {
        firstName: user.firstName,
        lastName: user.lastName,
        companyName: 'Radhix Technologies',
        email: user.email,
        phone: norm.e164,
        city: 'New Delhi',
        interestedService: 'Marketing Hub Test',
      },
    );

    if (!settings?.enableLiveDispatch) {
      return {
        mode: 'SANDBOX_DRY_RUN',
        deliveredToProvider: false,
        destination: norm.e164,
        templateName: campaign.whatsappTemplate.name,
        parameters: orderedParams,
        message:
          'Sandbox mode active (Live Dispatch disabled in Settings). Payload validated without calling Meta API.',
      };
    }

    const creds = await this.accountsService.getDecryptedCredentials(
      campaign.whatsappAccountId,
    );
    const sent = await this.metaApi.sendTemplateMessage({
      graphApiVersion: creds.account.graphApiVersion,
      phoneNumberId: creds.account.phoneNumberId,
      accessToken: creds.accessToken,
      toPhone: norm.e164,
      templateName: campaign.whatsappTemplate.name,
      languageCode: campaign.whatsappTemplate.language,
      bodyParameters: orderedParams,
    });

    return {
      mode: 'LIVE',
      deliveredToProvider: true,
      providerMessageId: sent.providerMessageId,
      destination: norm.e164,
    };
  }

  async startDispatch(
    campaignId: string,
    options: { confirmProductionSend?: boolean },
    user: AuthenticatedUserProfile,
  ) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      include: {
        audiences: true,
        whatsappTemplate: true,
      },
    });
    if (!campaign || campaign.channel !== ChannelType.WHATSAPP || campaign.deletedAt) {
      throw new NotFoundException('WhatsApp campaign not found');
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (settings?.campaignApprovalRequired && campaign.status !== CampaignStatus.APPROVED) {
      throw new BadRequestException(
        `Campaign approval is required before sending (current status: ${campaign.status})`,
      );
    }
    if (
      !settings?.campaignApprovalRequired &&
      ![CampaignStatus.DRAFT, CampaignStatus.APPROVED].includes(campaign.status as never)
    ) {
      throw new ConflictException(`Cannot start campaign in status ${campaign.status}`);
    }

    if (settings?.enableLiveDispatch && !options.confirmProductionSend) {
      throw new BadRequestException({
        code: 'PRODUCTION_CONFIRMATION_REQUIRED',
        message: 'Explicit production-send confirmation is required before live dispatch.',
      });
    }

    const filters = (campaign.audiences[0]?.filters as SegmentFiltersInput) || {};
    const evaluation = await this.eligibilityService.evaluateAudience(
      ChannelType.WHATSAPP,
      filters,
    );

    if (evaluation.eligibleCount === 0) {
      throw new BadRequestException('No eligible opted-in recipients match this campaign audience');
    }

    const maxRecipients = campaign.dailyLimit
      ? evaluation.eligibleContacts.slice(0, campaign.dailyLimit)
      : evaluation.eligibleContacts;

    const vars = (campaign.templateVariables as Record<string, string>) || {};

    // Recipient reservation + Transactional Outbox in single DB transaction
    const reserved = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaign.id },
        data: {
          status: CampaignStatus.PROCESSING,
          startedAt: new Date(),
          eligibleCount: maxRecipients.length,
          approvedContentSnapshot: {
            templateName: campaign.whatsappTemplate?.name,
            language: campaign.whatsappTemplate?.language,
            bodyText: campaign.whatsappTemplate?.bodyText,
            variables: vars,
          } as Prisma.InputJsonValue,
        },
      });

      const createdRecipients: Array<{ id: string; idempotencyKey: string }> = [];
      for (const contact of maxRecipients) {
        if (!contact.normalizedPhone) continue;
        const idempotencyKey = this.cryptoService.sha256(`${campaign.id}:${contact.id}`);
        const bodyParams = this.buildTemplateParams(
          campaign.whatsappTemplate?.variablesCount || 0,
          vars,
          contact,
        );

        const recipient = await tx.campaignRecipient.upsert({
          where: {
            campaignId_contactId: {
              campaignId: campaign.id,
              contactId: contact.id,
            },
          },
          update: {},
          create: {
            campaignId: campaign.id,
            contactId: contact.id,
            channel: ChannelType.WHATSAPP,
            destination: contact.normalizedPhone,
            status: RecipientStatus.QUEUED,
            idempotencyKey,
            queuedAt: new Date(),
            renderedPayload: {
              templateName: campaign.whatsappTemplate?.name,
              languageCode: campaign.whatsappTemplate?.language,
              bodyParameters: bodyParams,
            } as Prisma.InputJsonValue,
          },
        });

        await tx.outboxEvent.create({
          data: {
            aggregateType: 'CampaignRecipient',
            aggregateId: recipient.id,
            eventType: 'DISPATCH_WHATSAPP_RECIPIENT',
            payload: {
              campaignId: campaign.id,
              recipientId: recipient.id,
              idempotencyKey: recipient.idempotencyKey,
            } as Prisma.InputJsonValue,
            status: OutboxStatus.PENDING,
          },
        });

        createdRecipients.push({
          id: recipient.id,
          idempotencyKey: recipient.idempotencyKey,
        });
      }

      return createdRecipients;
    });

    // Dispatch reserved jobs to BullMQ (or mark outbox ready if Redis unavailable)
    let enqueuedCount = 0;
    const health = await this.queueService.getHealth();
    if (health.redisStatus === 'CONNECTED') {
      for (const item of reserved) {
        await this.queueService.addJob(
          QueueName.WHATSAPP_CAMPAIGNS,
          'send-whatsapp-recipient',
          { campaignId: campaign.id, recipientId: item.id },
          {
            jobId: item.idempotencyKey,
            attempts: 5,
            backoff: { type: 'exponential', delay: 5000 },
          },
        );
        await this.prisma.outboxEvent.updateMany({
          where: { aggregateId: item.id, status: OutboxStatus.PENDING },
          data: { status: OutboxStatus.DISPATCHED, dispatchedAt: new Date() },
        });
        enqueuedCount += 1;
      }
    }

    await this.auditService.log({
      userId: user.id,
      action: 'WHATSAPP_CAMPAIGN_STARTED',
      resource: 'campaigns',
      resourceId: campaign.id,
      summary: `Queued ${reserved.length} WhatsApp recipients (${enqueuedCount} pushed to BullMQ)`,
    });

    return {
      campaignId: campaign.id,
      status: CampaignStatus.PROCESSING,
      reservedCount: reserved.length,
      enqueuedToQueue: enqueuedCount,
      redisStatus: health.redisStatus,
    };
  }

  async processRecipientDispatch(recipientId: string): Promise<void> {
    const recipient = await this.prisma.campaignRecipient.findUnique({
      where: { id: recipientId },
      include: {
        campaign: { include: { whatsappTemplate: true } },
      },
    });
    if (!recipient) return;

    // Re-check campaign status so pause/cancel stops queued jobs before calling Meta
    if (
      recipient.campaign.status === CampaignStatus.PAUSED ||
      recipient.campaign.status === CampaignStatus.CANCELLED
    ) {
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: { status: RecipientStatus.SKIPPED, errorMessage: `Campaign ${recipient.campaign.status}` },
      });
      return;
    }

    // Re-check real-time consent & suppression before calling Meta
    const eligibility = await this.eligibilityService.checkContactEligibility(
      recipient.contactId,
      ChannelType.WHATSAPP,
    );
    if (!eligibility.eligible) {
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: RecipientStatus.SKIPPED,
          errorCode: 'INELIGIBLE',
          errorMessage: eligibility.reason || 'Suppressed or unconsented',
          isPermanentFailure: true,
        },
      });
      return;
    }

    // Atomic reservation transition to prevent duplicate sends across concurrent workers
    const claimed = await this.prisma.campaignRecipient.updateMany({
      where: {
        id: recipient.id,
        status: { in: [RecipientStatus.PENDING, RecipientStatus.QUEUED] },
      },
      data: {
        status: RecipientStatus.SUBMITTED,
        attemptCount: { increment: 1 },
        submittedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      return; // Already claimed/sent
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    const payload = (recipient.renderedPayload as {
      templateName?: string;
      languageCode?: string;
      bodyParameters?: string[];
    }) || {};

    if (!settings?.enableLiveDispatch) {
      // Safe sandbox mode: mark clearly as SANDBOX_DRY_RUN without calling Meta
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: RecipientStatus.SKIPPED,
          errorCode: 'SANDBOX_MODE',
          errorMessage: 'Live Dispatch disabled in platform settings (sandbox dry-run)',
        },
      });
      await this.refreshCampaignCompletion(recipient.campaignId);
      return;
    }

    try {
      const creds = await this.accountsService.getDecryptedCredentials(
        recipient.campaign.whatsappAccountId!,
      );
      const sent = await this.metaApi.sendTemplateMessage({
        graphApiVersion: creds.account.graphApiVersion,
        phoneNumberId: creds.account.phoneNumberId,
        accessToken: creds.accessToken,
        toPhone: recipient.destination,
        templateName: payload.templateName || recipient.campaign.whatsappTemplate!.name,
        languageCode: payload.languageCode || recipient.campaign.whatsappTemplate!.language,
        bodyParameters: payload.bodyParameters,
      });

      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          providerMessageId: sent.providerMessageId,
          status: RecipientStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });
    } catch (error) {
      const metaErr = this.metaApi.extractMetaError(error);
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: metaErr.isPermanent ? RecipientStatus.FAILED : RecipientStatus.QUEUED,
          errorCode: metaErr.code ? String(metaErr.code) : 'META_API_ERROR',
          errorMessage: metaErr.message,
          isPermanentFailure: metaErr.isPermanent,
          failedAt: metaErr.isPermanent ? new Date() : null,
        },
      });

      if (!metaErr.isPermanent) {
        throw error; // Let BullMQ retry transient errors with exponential backoff
      }
    }

    await this.refreshCampaignCompletion(recipient.campaignId);
  }

  async refreshCampaignCompletion(campaignId: string): Promise<void> {
    const pendingCount = await this.prisma.campaignRecipient.count({
      where: {
        campaignId,
        status: { in: [RecipientStatus.PENDING, RecipientStatus.QUEUED] },
      },
    });
    if (pendingCount === 0) {
      const campaign = await this.prisma.campaign.findUnique({ where: { id: campaignId } });
      if (campaign && campaign.status === CampaignStatus.PROCESSING) {
        await this.prisma.campaign.update({
          where: { id: campaignId },
          data: { status: CampaignStatus.COMPLETED, completedAt: new Date() },
        });
        await this.notificationsService.createForUser({
          userId: campaign.createdById,
          type: NotificationType.CAMPAIGN_COMPLETED,
          title: 'WhatsApp Campaign Completed',
          message: `Campaign "${campaign.name}" finished processing all recipients.`,
          linkUrl: `/campaigns`,
        });
      }
    }
  }

  async getRecipients(campaignId: string, page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.campaignRecipient.findMany({
        where: { campaignId },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.campaignRecipient.count({ where: { campaignId } }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async listMessageLogs(page = 1, limit = 30, status?: RecipientStatus) {
    const where: Prisma.CampaignRecipientWhereInput = {
      channel: ChannelType.WHATSAPP,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaignRecipient.findMany({
        where,
        include: {
          campaign: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.campaignRecipient.count({ where }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  canAdvanceStatus(current: string, next: string): boolean {
    const curRank = STATUS_RANK[current] ?? 0;
    const nextRank = STATUS_RANK[next] ?? 0;
    return nextRank > curRank;
  }

  private async resolveAudienceFilters(params: {
    segmentId?: string | null;
    tagIds?: string[];
    filters?: SegmentFiltersInput;
  }): Promise<SegmentFiltersInput> {
    let segmentFilters: SegmentFiltersInput = {};
    if (params.segmentId) {
      const seg = await this.prisma.segment.findUnique({
        where: { id: params.segmentId },
      });
      if (seg?.filters) {
        segmentFilters = seg.filters as SegmentFiltersInput;
      }
    }

    const mergedTags = Array.from(
      new Set([...(segmentFilters.tagIds || []), ...(params.tagIds || [])]),
    );
    return {
      ...segmentFilters,
      ...(params.filters || {}),
      ...(mergedTags.length > 0 ? { tagIds: mergedTags } : {}),
    };
  }

  private buildTemplateParams(
    variableCount: number,
    mapping: Record<string, string>,
    contact: {
      firstName?: string;
      lastName?: string | null;
      companyName?: string | null;
      email?: string | null;
      phone?: string | null;
      city?: string | null;
      interestedService?: string | null;
    },
  ): string[] {
    if (variableCount <= 0) return [];
    const results: string[] = [];
    for (let idx = 1; idx <= variableCount; idx++) {
      const rawExpr = mapping[String(idx)] || '{{first_name}}';
      const resolved = rawExpr
        .replace(/\{\{first_name\}\}/g, contact.firstName || 'Valued Client')
        .replace(/\{\{last_name\}\}/g, contact.lastName || '')
        .replace(/\{\{company_name\}\}/g, contact.companyName || '')
        .replace(/\{\{email\}\}/g, contact.email || '')
        .replace(/\{\{phone\}\}/g, contact.phone || '')
        .replace(/\{\{city\}\}/g, contact.city || '')
        .replace(/\{\{service\}\}/g, contact.interestedService || 'our services');
      results.push(resolved.trim() || 'Team');
    }
    return results;
  }
}
