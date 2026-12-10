import { Injectable, Logger, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import axios from 'axios';
import {
  AutomationTrigger,
  ChannelType,
  MessageDirection,
  NotificationType,
  Prisma,
  RecipientStatus,
  SuppressionReason,
  WebhookProcessingStatus,
  WebhookProvider,
} from '@prisma/client';
import { QueueName, RoleCode, SocketEvents } from '@radhix/shared-types';
import { AutomationService } from '../automation/automation.service';
import { CryptoService } from '../common/crypto.service';
import { EligibilityService } from '../contacts/eligibility.service';
import { SuppressionService } from '../contacts/suppression.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
import { MetaCloudApiService } from '../whatsapp/meta-cloud-api.service';
import { WhatsAppCampaignsService } from '../whatsapp/whatsapp-campaigns.service';

const OPT_OUT_KEYWORDS = new Set(['STOP', 'UNSUBSCRIBE', 'OPT OUT', 'OPTOUT', 'CANCEL']);

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body?: string };
        }>;
        statuses?: Array<{
          id: string;
          status: 'sent' | 'delivered' | 'read' | 'failed';
          timestamp: string;
          recipient_id?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
    private readonly metaApi: MetaCloudApiService,
    private readonly queueService: QueueService,
    private readonly eligibilityService: EligibilityService,
    private readonly suppressionService: SuppressionService,
    private readonly whatsAppCampaignsService: WhatsAppCampaignsService,
    private readonly notificationsService: NotificationsService,
    private readonly gateway: NotificationsGateway,
    private readonly moduleRef?: ModuleRef,
  ) {}

  async verifyMetaChallenge(params: {
    mode?: string;
    verifyToken?: string;
    challenge?: string;
  }): Promise<string> {
    if (params.mode !== 'subscribe' || !params.verifyToken || !params.challenge) {
      throw new BadRequestException('Invalid webhook verification query');
    }

    const envToken = this.configService.get<string>('META_WEBHOOK_VERIFY_TOKEN');
    const matchingAccount = await this.prisma.whatsAppAccount.findFirst({
      where: {
        isActive: true,
        webhookVerifyToken: params.verifyToken,
      },
    });

    if (!matchingAccount && (!envToken || params.verifyToken !== envToken)) {
      throw new ForbiddenException('Webhook verify token mismatch');
    }

    if (matchingAccount) {
      await this.prisma.whatsAppAccount.update({
        where: { id: matchingAccount.id },
        data: { webhookStatus: 'VERIFIED' },
      });
    }

    return params.challenge;
  }

  async ingestMetaWebhook(
    rawBody: Buffer | undefined,
    payload: MetaWebhookBody,
    signatureHeader?: string,
  ) {
    const phoneNumberId =
      payload.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;

    const account = phoneNumberId
      ? await this.prisma.whatsAppAccount.findUnique({
          where: { phoneNumberId },
        })
      : await this.prisma.whatsAppAccount.findFirst({ where: { isActive: true } });

    const appSecret =
      (account?.metaAppSecretEnc
        ? this.cryptoService.decrypt(account.metaAppSecretEnc)
        : undefined) || this.configService.get<string>('META_APP_SECRET');

    let signatureValid = false;
    if (appSecret) {
      signatureValid = this.metaApi.verifyWebhookSignature(
        rawBody,
        signatureHeader,
        appSecret,
      );
      if (!signatureValid) {
        throw new ForbiddenException('Invalid Meta webhook signature');
      }
    } else {
      signatureValid = !signatureHeader;
    }

    const externalEventId = this.cryptoService.sha256(
      JSON.stringify(payload),
    );

    const existing = await this.prisma.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: WebhookProvider.META_WHATSAPP,
          externalEventId,
        },
      },
    });
    if (existing) {
      return { status: 'duplicate_ignored', eventId: existing.id };
    }

    const eventRecord = await this.prisma.webhookEvent.create({
      data: {
        provider: WebhookProvider.META_WHATSAPP,
        externalEventId,
        eventType: payload.entry?.[0]?.changes?.[0]?.field || 'messages',
        signatureValid,
        payload: payload as unknown as Prisma.InputJsonValue,
        status: WebhookProcessingStatus.RECEIVED,
      },
    });

    const queueHealth = await this.queueService.getHealth();
    if (queueHealth.redisStatus === 'CONNECTED') {
      await this.queueService.addJob(
        QueueName.WEBHOOK_EVENTS,
        'process-meta-webhook',
        { webhookEventId: eventRecord.id },
        { jobId: `wh-${eventRecord.id}` },
      );
      await this.prisma.webhookEvent.update({
        where: { id: eventRecord.id },
        data: { status: WebhookProcessingStatus.QUEUED },
      });
    } else {
      setImmediate(() => {
        void this.processWebhookEventById(eventRecord.id);
      });
    }

    return { status: 'accepted', eventId: eventRecord.id };
  }

  async processWebhookEventById(webhookEventId: string): Promise<void> {
    const event = await this.prisma.webhookEvent.findUnique({
      where: { id: webhookEventId },
    });
    if (!event || event.status === WebhookProcessingStatus.PROCESSED) {
      return;
    }

    try {
      if (event.provider === WebhookProvider.META_WHATSAPP) {
        await this.processMetaPayload(event.payload as unknown as MetaWebhookBody);
      } else if (event.provider === WebhookProvider.AWS_SES_SNS) {
        await this.processSesPayload(event.payload as unknown as Record<string, unknown>);
      }

      await this.prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: {
          status: WebhookProcessingStatus.PROCESSED,
          processedAt: new Date(),
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Webhook processing failed';
      this.logger.error(`Failed webhook event ${webhookEventId}: ${msg}`);
      await this.prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: {
          status: WebhookProcessingStatus.FAILED,
          errorMessage: msg,
        },
      });
      await this.notificationsService.notifyRoleCodes([RoleCode.SUPER_ADMIN], {
        type: NotificationType.WEBHOOK_FAILURE,
        title: 'Webhook Processing Error',
        message: `Failed to process ${event.provider} event: ${msg}`,
        linkUrl: '/integrations/webhooks',
      });
    }
  }

  async processMetaPayload(payload: MetaWebhookBody): Promise<void> {
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        if (!value) continue;

        const phoneNumberId = value.metadata?.phone_number_id;
        const account = phoneNumberId
          ? await this.prisma.whatsAppAccount.findUnique({
              where: { phoneNumberId },
            })
          : null;

        // 1. Handle outbound message status callbacks (out-of-order safe)
        for (const st of value.statuses || []) {
          const eventTime = st.timestamp
            ? new Date(Number(st.timestamp) * 1000)
            : new Date();
          const mappedStatus = this.mapMetaStatus(st.status);
          const errInfo = st.errors?.[0];

          const recipient = await this.prisma.campaignRecipient.findFirst({
            where: { providerMessageId: st.id },
          });

          if (recipient) {
            const shouldUpdate =
              mappedStatus === RecipientStatus.FAILED ||
              this.whatsAppCampaignsService.canAdvanceStatus(
                recipient.status,
                mappedStatus,
              );

            await this.prisma.messageEvent.create({
              data: {
                campaignRecipientId: recipient.id,
                providerMessageId: st.id,
                eventType: `WHATSAPP_${st.status.toUpperCase()}`,
                status: mappedStatus,
                errorCode: errInfo?.code ? String(errInfo.code) : null,
                errorMessage: errInfo?.message || errInfo?.title || null,
                payload: st as unknown as Prisma.InputJsonValue,
                eventTimestamp: eventTime,
              },
            });

            if (shouldUpdate) {
              await this.prisma.campaignRecipient.update({
                where: { id: recipient.id },
                data: {
                  status: mappedStatus,
                  ...(mappedStatus === RecipientStatus.SENT ? { sentAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.DELIVERED ? { deliveredAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.READ ? { readAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.FAILED
                    ? {
                        failedAt: eventTime,
                        errorCode: errInfo?.code ? String(errInfo.code) : 'DELIVERY_FAILED',
                        errorMessage: errInfo?.message || errInfo?.title || 'Delivery failed',
                      }
                    : {}),
                },
              });
            }
          }

          const waMsg = await this.prisma.whatsAppMessage.findUnique({
            where: { providerMessageId: st.id },
          });
          if (waMsg) {
            const canAdvance =
              mappedStatus === RecipientStatus.FAILED ||
              this.whatsAppCampaignsService.canAdvanceStatus(waMsg.status, mappedStatus);

            if (canAdvance) {
              await this.prisma.whatsAppMessage.update({
                where: { id: waMsg.id },
                data: {
                  status: mappedStatus,
                  ...(mappedStatus === RecipientStatus.SENT ? { sentAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.DELIVERED ? { deliveredAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.READ ? { readAt: eventTime } : {}),
                  ...(mappedStatus === RecipientStatus.FAILED
                    ? {
                        failedAt: eventTime,
                        errorCode: errInfo?.code ? String(errInfo.code) : 'DELIVERY_FAILED',
                        errorMessage: errInfo?.message || errInfo?.title || null,
                      }
                    : {}),
                },
              });

              this.gateway.emitToOrg(SocketEvents.WHATSAPP_MESSAGE_STATUS, {
                conversationId: waMsg.conversationId,
                messageId: waMsg.id,
                status: mappedStatus,
              });
            }
          }
        }

        // 2. Handle incoming WhatsApp customer messages
        for (const msg of value.messages || []) {
          if (!account) continue;
          const rawPhone = msg.from.startsWith('+') ? msg.from : `+${msg.from}`;
          const norm = this.eligibilityService.normalizePhone(rawPhone);
          const canonicalPhone = norm.e164 || rawPhone;
          const msgTime = msg.timestamp
            ? new Date(Number(msg.timestamp) * 1000)
            : new Date();
          const bodyText = msg.text?.body || `[${msg.type}]`;
          const profileName =
            value.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name ||
            canonicalPhone;

          let contact = await this.prisma.contact.findFirst({
            where: { normalizedPhone: canonicalPhone, deletedAt: null },
          });

          if (!contact) {
            const parts = profileName.trim().split(/\s+/);
            contact = await this.prisma.contact.create({
              data: {
                firstName: parts[0] || 'WhatsApp',
                lastName: parts.slice(1).join(' ') || null,
                phone: canonicalPhone,
                normalizedPhone: canonicalPhone,
                leadSource: 'WhatsApp Inbound',
              },
            });
          }

          const conversation = await this.prisma.whatsAppConversation.upsert({
            where: {
              accountId_contactId: {
                accountId: account.id,
                contactId: contact.id,
              },
            },
            update: {
              customerPhone: canonicalPhone,
              unreadCount: { increment: 1 },
              lastMessageAt: msgTime,
              lastInboundAt: msgTime,
              lastMessageText: bodyText,
            },
            create: {
              accountId: account.id,
              contactId: contact.id,
              customerPhone: canonicalPhone,
              unreadCount: 1,
              lastMessageAt: msgTime,
              lastInboundAt: msgTime,
              lastMessageText: bodyText,
            },
          });

          const existingMsg = await this.prisma.whatsAppMessage.findUnique({
            where: { providerMessageId: msg.id },
          });
          if (!existingMsg) {
            const saved = await this.prisma.whatsAppMessage.create({
              data: {
                conversationId: conversation.id,
                direction: MessageDirection.INBOUND,
                messageType: msg.type,
                providerMessageId: msg.id,
                body: bodyText,
                status: RecipientStatus.REPLIED,
                deliveredAt: msgTime,
              },
            });

            this.gateway.emitToOrg(SocketEvents.WHATSAPP_MESSAGE_NEW, {
              conversationId: conversation.id,
              message: saved,
            });
          }

          // Check opt-out keywords and automatically stop promotional communication
          if (OPT_OUT_KEYWORDS.has(bodyText.trim().toUpperCase())) {
            await this.suppressionService.suppressIdentifier({
              channel: ChannelType.WHATSAPP,
              identifier: canonicalPhone,
              reason: SuppressionReason.OPT_OUT,
              source: 'WhatsApp Inbound Keyword',
              contactId: contact.id,
              notes: `Inbound keyword: "${bodyText}"`,
            });
          }

          await this.notificationsService.notifyRoleCodes(
            [RoleCode.SUPER_ADMIN, RoleCode.MARKETING_MANAGER, RoleCode.MARKETING_EXECUTIVE],
            {
              type: NotificationType.NEW_WHATSAPP_REPLY,
              title: `WhatsApp Reply from ${contact.firstName}`,
              message: bodyText.slice(0, 120),
              linkUrl: `/whatsapp/inbox`,
            },
          );

          try {
            const auto = this.moduleRef?.get(AutomationService, { strict: false });
            if (auto && typeof auto.evaluateTrigger === 'function') {
              void auto
                .evaluateTrigger({
                  trigger: AutomationTrigger.CAMPAIGN_REPLY_RECEIVED,
                  contactId: contact.id,
                  eventKey: `wa-reply-${msg.id}`,
                  payload: { body: bodyText },
                })
                .catch(() => undefined);
            }
          } catch {
            // Optional in tests
          }
        }
      }
    }
  }

  async ingestSesSnsWebhook(rawPayload: Record<string, unknown> | string) {
    let body: Record<string, unknown>;
    if (typeof rawPayload === 'string') {
      if (!rawPayload.trim()) {
        throw new BadRequestException('Empty SNS payload');
      }
      try {
        body = JSON.parse(rawPayload) as Record<string, unknown>;
      } catch {
        throw new BadRequestException('Invalid JSON inside SNS text payload');
      }
    } else {
      body = rawPayload || {};
    }

    const snsType = String(body.Type || '');
    if (snsType === 'SubscriptionConfirmation' && typeof body.SubscribeURL === 'string') {
      const url = new URL(body.SubscribeURL);
      if (url.protocol !== 'https:' || !url.hostname.endsWith('.amazonaws.com')) {
        throw new ForbiddenException('Invalid SNS SubscribeURL host');
      }
      await axios.get(body.SubscribeURL, { timeout: 10000 });
      return { status: 'subscription_confirmed' };
    }

    let sesEvent: Record<string, unknown> = body;
    if (snsType === 'Notification' && typeof body.Message === 'string') {
      sesEvent = JSON.parse(body.Message) as Record<string, unknown>;
    }

    const eventType = String(sesEvent.eventType || sesEvent.notificationType || 'Unknown');
    const mail = (sesEvent.mail as { messageId?: string } | undefined) || {};
    const externalEventId = this.cryptoService.sha256(
      `${String(body.MessageId || mail.messageId || '')}:${eventType}:${JSON.stringify(sesEvent)}`,
    );

    const existing = await this.prisma.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: WebhookProvider.AWS_SES_SNS,
          externalEventId,
        },
      },
    });
    if (existing) {
      return { status: 'duplicate_ignored', eventId: existing.id };
    }

    const record = await this.prisma.webhookEvent.create({
      data: {
        provider: WebhookProvider.AWS_SES_SNS,
        externalEventId,
        eventType,
        signatureValid: Boolean(body.Signature || body.TopicArn),
        payload: sesEvent as Prisma.InputJsonValue,
        status: WebhookProcessingStatus.RECEIVED,
      },
    });

    const queueHealth = await this.queueService.getHealth();
    if (queueHealth.redisStatus === 'CONNECTED') {
      await this.queueService.addJob(
        QueueName.WEBHOOK_EVENTS,
        'process-ses-webhook',
        { webhookEventId: record.id },
        { jobId: `wh-${record.id}` },
      );
      await this.prisma.webhookEvent.update({
        where: { id: record.id },
        data: { status: WebhookProcessingStatus.QUEUED },
      });
    } else {
      setImmediate(() => {
        void this.processWebhookEventById(record.id);
      });
    }

    return { status: 'accepted', eventId: record.id };
  }

  async processSesPayload(sesEvent: Record<string, unknown>): Promise<void> {
    const eventType = String(sesEvent.eventType || sesEvent.notificationType || 'Send');
    const mail = (sesEvent.mail as { messageId?: string; timestamp?: string; destination?: string[] }) || {};
    const messageId = mail.messageId;
    const eventTime = mail.timestamp ? new Date(mail.timestamp) : new Date();

    const recipient = messageId
      ? await this.prisma.campaignRecipient.findFirst({
          where: { providerMessageId: messageId },
        })
      : null;

    const bounce = sesEvent.bounce as
      | { bounceType?: string; bounceSubType?: string; bouncedRecipients?: Array<{ emailAddress?: string }> }
      | undefined;
    const complaint = sesEvent.complaint as
      | { complaintFeedbackType?: string; complainedRecipients?: Array<{ emailAddress?: string }> }
      | undefined;
    const click = sesEvent.click as { link?: string; userAgent?: string; ipAddress?: string } | undefined;
    const open = sesEvent.open as { userAgent?: string; ipAddress?: string } | undefined;

    await this.prisma.emailEvent.create({
      data: {
        campaignRecipientId: recipient?.id ?? null,
        providerMessageId: messageId || null,
        sesMessageId: messageId || null,
        eventType,
        bounceType: bounce?.bounceType || null,
        bounceSubType: bounce?.bounceSubType || null,
        complaintType: complaint?.complaintFeedbackType || null,
        linkUrl: click?.link || null,
        userAgent: click?.userAgent || open?.userAgent || null,
        ipAddress: click?.ipAddress || open?.ipAddress || null,
        payload: sesEvent as Prisma.InputJsonValue,
        eventTimestamp: eventTime,
      },
    });

    if (recipient) {
      if (eventType === 'Send' && this.whatsAppCampaignsService.canAdvanceStatus(recipient.status, RecipientStatus.SENT)) {
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: { status: RecipientStatus.SENT, sentAt: eventTime },
        });
      } else if (
        eventType === 'Delivery' &&
        this.whatsAppCampaignsService.canAdvanceStatus(recipient.status, RecipientStatus.DELIVERED)
      ) {
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: { status: RecipientStatus.DELIVERED, deliveredAt: eventTime },
        });
      } else if (eventType === 'Bounce') {
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: {
            status: RecipientStatus.BOUNCED,
            bouncedAt: eventTime,
            errorCode: bounce?.bounceType || 'BOUNCE',
            errorMessage: bounce?.bounceSubType || 'Email bounced',
            isPermanentFailure: bounce?.bounceType === 'Permanent',
          },
        });
      } else if (eventType === 'Complaint') {
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: {
            status: RecipientStatus.COMPLAINED,
            complainedAt: eventTime,
            errorCode: 'COMPLAINT',
            errorMessage: complaint?.complaintFeedbackType || 'Spam complaint',
            isPermanentFailure: true,
          },
        });
      } else if (eventType === 'Reject' || eventType === 'Rendering Failure') {
        await this.prisma.campaignRecipient.update({
          where: { id: recipient.id },
          data: {
            status: RecipientStatus.FAILED,
            failedAt: eventTime,
            errorCode: eventType.toUpperCase().replace(/\s+/g, '_'),
            errorMessage: `SES ${eventType}`,
            isPermanentFailure: true,
          },
        });
      }
    }

    // Automatic suppression for Hard Bounces & Complaints
    if (eventType === 'Bounce' && bounce?.bounceType === 'Permanent') {
      const addresses =
        bounce.bouncedRecipients?.map((r) => r.emailAddress).filter((e): e is string => Boolean(e)) ||
        mail.destination ||
        [];
      for (const email of addresses) {
        await this.suppressionService.suppressIdentifier({
          channel: ChannelType.EMAIL,
          identifier: email,
          reason: SuppressionReason.HARD_BOUNCE,
          source: 'Amazon SES Bounce Notification',
          contactId: recipient?.contactId ?? null,
          notes: `SES ${bounce.bounceType} / ${bounce.bounceSubType || ''}`,
        });
      }
    }

    if (eventType === 'Complaint') {
      const addresses =
        complaint?.complainedRecipients?.map((r) => r.emailAddress).filter((e): e is string => Boolean(e)) ||
        mail.destination ||
        [];
      for (const email of addresses) {
        await this.suppressionService.suppressIdentifier({
          channel: ChannelType.EMAIL,
          identifier: email,
          reason: SuppressionReason.COMPLAINT,
          source: 'Amazon SES Complaint Notification',
          contactId: recipient?.contactId ?? null,
          notes: complaint?.complaintFeedbackType || 'Spam complaint',
        });
      }
    }
  }

  async listEvents(page = 1, limit = 30) {
    const [items, total] = await Promise.all([
      this.prisma.webhookEvent.findMany({
        orderBy: { receivedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.webhookEvent.count(),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  private mapMetaStatus(status: string): RecipientStatus {
    switch (status.toLowerCase()) {
      case 'sent':
        return RecipientStatus.SENT;
      case 'delivered':
        return RecipientStatus.DELIVERED;
      case 'read':
        return RecipientStatus.READ;
      case 'failed':
        return RecipientStatus.FAILED;
      default:
        return RecipientStatus.SUBMITTED;
    }
  }
}
