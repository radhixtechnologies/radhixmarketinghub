import {
  BadRequestException,
  ConflictException,
  Injectable,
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
import { CreateEmailCampaignInput, SegmentFiltersInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { EligibilityService } from '../contacts/eligibility.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
import { EmailAccountsService } from './email-accounts.service';
import { SesV2Service } from './ses-v2.service';

const EMAIL_ESTIMATED_COST_PER_MSG_INR = 0.01;

@Injectable()
export class EmailCampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly accountsService: EmailAccountsService,
    private readonly sesService: SesV2Service,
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
      ChannelType.EMAIL,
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
        (evaluation.eligibleCount * EMAIL_ESTIMATED_COST_PER_MSG_INR).toFixed(2),
      ),
    };
  }

  async list(page = 1, limit = 20, status?: CampaignStatus) {
    const where: Prisma.CampaignWhereInput = {
      deletedAt: null,
      channel: ChannelType.EMAIL,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        include: {
          emailAccount: { select: { id: true, name: true, senderEmail: true } },
          emailTemplate: { select: { id: true, name: true } },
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

  async create(input: CreateEmailCampaignInput, user: AuthenticatedUserProfile) {
    const account = await this.prisma.emailAccount.findUnique({
      where: { id: input.emailAccountId },
    });
    if (!account || !account.isActive) {
      throw new BadRequestException('Selected Amazon SES account is invalid or inactive');
    }

    const filters = await this.resolveAudienceFilters({
      segmentId: input.segmentId,
      tagIds: input.tagIds,
      filters: input.filters,
    });
    const evaluation = await this.eligibilityService.evaluateAudience(
      ChannelType.EMAIL,
      filters,
    );

    const sanitizedHtml = this.sesService.sanitizeEmailHtml(input.htmlContent);
    const estimatedCostInr = Number(
      (evaluation.eligibleCount * EMAIL_ESTIMATED_COST_PER_MSG_INR).toFixed(2),
    );

    const campaign = await this.prisma.$transaction(async (tx) => {
      const created = await tx.campaign.create({
        data: {
          name: input.name,
          description: input.description || null,
          channel: ChannelType.EMAIL,
          status: CampaignStatus.DRAFT,
          emailAccountId: input.emailAccountId,
          emailTemplateId: input.emailTemplateId || null,
          subject: input.subject,
          previewText: input.previewText || null,
          senderName: input.senderName,
          senderEmail: input.senderEmail,
          htmlContent: sanitizedHtml,
          textContent: input.textContent || null,
          trackOpens: input.trackOpens,
          trackClicks: input.trackClicks,
          utmSource: input.utmSource || 'email',
          utmMedium: input.utmMedium || 'campaign',
          utmCampaign:
            input.utmCampaign ||
            input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          dailyLimit: input.dailyLimit || null,
          sendingRatePerSec: input.sendingRatePerSec || 14,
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
      action: 'EMAIL_CAMPAIGN_CREATED',
      resource: 'campaigns',
      resourceId: campaign.id,
      summary: `Created email campaign "${campaign.name}" (${evaluation.eligibleCount} eligible subscribers)`,
    });

    return campaign;
  }

  async previewCampaign(campaignId: string, user: AuthenticatedUserProfile) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
    });
    if (!campaign || campaign.channel !== ChannelType.EMAIL) {
      throw new NotFoundException('Email campaign not found');
    }

    const token = this.sesService.signUnsubscribeToken({
      contactId: 'preview-contact',
      email: user.email,
      campaignId: campaign.id,
    });
    const unsubscribeUrl = this.sesService.buildUnsubscribeUrl(token);

    return this.sesService.renderPersonalizedContent({
      subject: campaign.subject || campaign.name,
      htmlContent: campaign.htmlContent || '',
      textContent: campaign.textContent,
      unsubscribeUrl,
      utmParams: {
        source: campaign.utmSource || 'email',
        medium: campaign.utmMedium || 'campaign',
        campaign: campaign.utmCampaign || campaign.id,
      },
      contact: {
        firstName: user.firstName,
        lastName: user.lastName,
        companyName: 'Radhix Technologies',
        email: user.email,
        phone: user.phone,
        city: 'Delhi NCR',
        interestedService: 'CRM Software',
      },
    });
  }

  async sendTestEmail(
    campaignId: string,
    toEmail: string,
    user: AuthenticatedUserProfile,
  ) {
    const norm = this.eligibilityService.normalizeEmail(toEmail);
    if (!norm.valid || !norm.normalized) {
      throw new BadRequestException(norm.error || 'Invalid email address');
    }

    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
    });
    if (!campaign || !campaign.emailAccountId) {
      throw new NotFoundException('Email campaign not found');
    }

    const token = this.sesService.signUnsubscribeToken({
      contactId: 'test-contact',
      email: norm.normalized,
      campaignId: campaign.id,
    });
    const unsubscribeUrl = this.sesService.buildUnsubscribeUrl(token);

    const rendered = this.sesService.renderPersonalizedContent({
      subject: `[TEST] ${campaign.subject || campaign.name}`,
      htmlContent: campaign.htmlContent || '',
      textContent: campaign.textContent,
      unsubscribeUrl,
      contact: {
        firstName: user.firstName,
        lastName: user.lastName,
        companyName: 'Radhix Technologies',
        email: norm.normalized,
        city: 'Delhi NCR',
        interestedService: 'Website Development',
      },
    });

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (!settings?.enableLiveDispatch) {
      return {
        mode: 'SANDBOX_DRY_RUN',
        deliveredToProvider: false,
        destination: norm.normalized,
        subject: rendered.subject,
        message:
          'Sandbox mode active (Live Dispatch disabled in Settings). Email rendered and sanitized without sending via AWS SES.',
      };
    }

    const creds = await this.accountsService.getDecryptedCredentials(campaign.emailAccountId);
    const sent = await this.sesService.sendEmail({
      awsRegion: creds.awsRegion,
      awsAccessKeyId: creds.awsAccessKeyId,
      awsSecretAccessKey: creds.awsSecretAccessKey,
      fromEmail: campaign.senderEmail || creds.account.senderEmail,
      fromName: campaign.senderName || creds.account.senderName,
      replyToEmail: creds.account.replyToEmail,
      toEmail: norm.normalized,
      subject: rendered.subject,
      htmlBody: rendered.html,
      textBody: rendered.text,
      configurationSet: creds.account.configurationSet,
      unsubscribeUrl,
    });

    return {
      mode: 'LIVE',
      deliveredToProvider: true,
      messageId: sent.messageId,
      destination: norm.normalized,
    };
  }

  async startDispatch(
    campaignId: string,
    options: { confirmProductionSend?: boolean },
    user: AuthenticatedUserProfile,
  ) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      include: { audiences: true },
    });
    if (!campaign || campaign.channel !== ChannelType.EMAIL || campaign.deletedAt) {
      throw new NotFoundException('Email campaign not found');
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (settings?.campaignApprovalRequired && campaign.status !== CampaignStatus.APPROVED) {
      throw new BadRequestException(
        `Campaign approval is required before dispatching (current status: ${campaign.status})`,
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
        message: 'Explicit production-send confirmation is required before live SES dispatch.',
      });
    }

    const filters = (campaign.audiences[0]?.filters as SegmentFiltersInput) || {};
    const evaluation = await this.eligibilityService.evaluateAudience(
      ChannelType.EMAIL,
      filters,
    );

    if (evaluation.eligibleCount === 0) {
      throw new BadRequestException('No eligible subscribed contacts match this campaign audience');
    }

    const maxRecipients = campaign.dailyLimit
      ? evaluation.eligibleContacts.slice(0, campaign.dailyLimit)
      : evaluation.eligibleContacts;

    const reserved = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaign.id },
        data: {
          status: CampaignStatus.PROCESSING,
          startedAt: new Date(),
          eligibleCount: maxRecipients.length,
          approvedContentSnapshot: {
            subject: campaign.subject,
            previewText: campaign.previewText,
            senderName: campaign.senderName,
            senderEmail: campaign.senderEmail,
            htmlContent: campaign.htmlContent,
          } as Prisma.InputJsonValue,
        },
      });

      const createdRecipients: Array<{ id: string; idempotencyKey: string }> = [];
      for (const contact of maxRecipients) {
        if (!contact.normalizedEmail) continue;
        const idempotencyKey = this.cryptoService.sha256(`${campaign.id}:${contact.id}`);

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
            channel: ChannelType.EMAIL,
            destination: contact.normalizedEmail,
            status: RecipientStatus.QUEUED,
            idempotencyKey,
            queuedAt: new Date(),
          },
        });

        await tx.outboxEvent.create({
          data: {
            aggregateType: 'CampaignRecipient',
            aggregateId: recipient.id,
            eventType: 'DISPATCH_EMAIL_RECIPIENT',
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

    let enqueuedCount = 0;
    const health = await this.queueService.getHealth();
    if (health.redisStatus === 'CONNECTED') {
      for (const item of reserved) {
        await this.queueService.addJob(
          QueueName.EMAIL_CAMPAIGNS,
          'send-email-recipient',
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
      action: 'EMAIL_CAMPAIGN_STARTED',
      resource: 'campaigns',
      resourceId: campaign.id,
      summary: `Queued ${reserved.length} email recipients (${enqueuedCount} pushed to BullMQ)`,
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
        campaign: true,
        contact: true,
      },
    });
    if (!recipient) return;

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

    const eligibility = await this.eligibilityService.checkContactEligibility(
      recipient.contactId,
      ChannelType.EMAIL,
    );
    if (!eligibility.eligible) {
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: RecipientStatus.SKIPPED,
          errorCode: 'INELIGIBLE',
          errorMessage: eligibility.reason || 'Suppressed or unsubscribed',
          isPermanentFailure: true,
        },
      });
      return;
    }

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
    if (claimed.count === 0) return;

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (!settings?.enableLiveDispatch) {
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

    const token = this.sesService.signUnsubscribeToken({
      contactId: recipient.contactId,
      email: recipient.destination,
      campaignId: recipient.campaignId,
    });
    const unsubscribeUrl = this.sesService.buildUnsubscribeUrl(token);

    const rendered = this.sesService.renderPersonalizedContent({
      subject: recipient.campaign.subject || recipient.campaign.name,
      htmlContent: recipient.campaign.htmlContent || '',
      textContent: recipient.campaign.textContent,
      unsubscribeUrl,
      utmParams: {
        source: recipient.campaign.utmSource || 'email',
        medium: recipient.campaign.utmMedium || 'campaign',
        campaign: recipient.campaign.utmCampaign || recipient.campaignId,
      },
      contact: recipient.contact,
    });

    try {
      const creds = await this.accountsService.getDecryptedCredentials(
        recipient.campaign.emailAccountId!,
      );
      const sent = await this.sesService.sendEmail({
        awsRegion: creds.awsRegion,
        awsAccessKeyId: creds.awsAccessKeyId,
        awsSecretAccessKey: creds.awsSecretAccessKey,
        fromEmail: recipient.campaign.senderEmail || creds.account.senderEmail,
        fromName: recipient.campaign.senderName || creds.account.senderName,
        replyToEmail: creds.account.replyToEmail,
        toEmail: recipient.destination,
        subject: rendered.subject,
        htmlBody: rendered.html,
        textBody: rendered.text,
        configurationSet: creds.account.configurationSet,
        unsubscribeUrl,
        tags: {
          campaignId: recipient.campaignId,
          recipientId: recipient.id,
        },
      });

      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          providerMessageId: sent.messageId,
          status: RecipientStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'SES error';
      const isPermanent =
        msg.includes('MessageRejected') ||
        msg.includes('InvalidParameterValue') ||
        msg.includes('MailFromDomainNotVerified');

      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: {
          status: isPermanent ? RecipientStatus.FAILED : RecipientStatus.QUEUED,
          errorCode: 'SES_ERROR',
          errorMessage: msg,
          isPermanentFailure: isPermanent,
          failedAt: isPermanent ? new Date() : null,
        },
      });

      if (!isPermanent) throw error;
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
          title: 'Email Campaign Completed',
          message: `Campaign "${campaign.name}" finished processing all recipients.`,
          linkUrl: `/campaigns`,
        });
      }
    }
  }

  async listEmailLogs(page = 1, limit = 30, status?: RecipientStatus) {
    const where: Prisma.CampaignRecipientWhereInput = {
      channel: ChannelType.EMAIL,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaignRecipient.findMany({
        where,
        include: {
          campaign: { select: { id: true, name: true, subject: true } },
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
          emailEvents: { orderBy: { eventTimestamp: 'desc' }, take: 5 },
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
}
