import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MessageDirection, Prisma, RecipientStatus } from '@prisma/client';
import { AuthenticatedUserProfile, SocketEvents } from '@radhix/shared-types';
import { ReplyWhatsAppConversationInput } from '@radhix/validation';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { MetaCloudApiService } from './meta-cloud-api.service';
import { WhatsAppAccountsService } from './whatsapp-accounts.service';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class WhatsAppInboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountsService: WhatsAppAccountsService,
    private readonly metaApi: MetaCloudApiService,
    private readonly gateway: NotificationsGateway,
  ) {}

  async listConversations(params: { search?: string; assignedToId?: string }) {
    const where: Prisma.WhatsAppConversationWhereInput = {
      ...(params.assignedToId ? { assignedToId: params.assignedToId } : {}),
      ...(params.search
        ? {
            OR: [
              { customerPhone: { contains: params.search, mode: 'insensitive' } },
              {
                contact: {
                  OR: [
                    { firstName: { contains: params.search, mode: 'insensitive' } },
                    { lastName: { contains: params.search, mode: 'insensitive' } },
                    { companyName: { contains: params.search, mode: 'insensitive' } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const conversations = await this.prisma.whatsAppConversation.findMany({
      where,
      include: {
        contact: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            companyName: true,
            email: true,
            leadStatus: true,
          },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        account: { select: { id: true, name: true, displayPhoneNumber: true } },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
    });

    const now = Date.now();
    return conversations.map((c) => {
      const windowExpiresAt = c.lastInboundAt
        ? new Date(c.lastInboundAt.getTime() + TWENTY_FOUR_HOURS_MS)
        : null;
      const windowOpen = Boolean(windowExpiresAt && windowExpiresAt.getTime() > now);
      return {
        ...c,
        windowOpen,
        windowExpiresAt,
      };
    });
  }

  async getConversationDetail(conversationId: string) {
    const conversation = await this.prisma.whatsAppConversation.findUnique({
      where: { id: conversationId },
      include: {
        contact: {
          include: {
            tags: { include: { tag: true } },
            consents: true,
          },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true } },
        account: { select: { id: true, name: true, displayPhoneNumber: true } },
        messages: {
          include: {
            senderUser: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    if (conversation.unreadCount > 0) {
      await this.prisma.whatsAppConversation.update({
        where: { id: conversationId },
        data: { unreadCount: 0 },
      });
    }

    const windowExpiresAt = conversation.lastInboundAt
      ? new Date(conversation.lastInboundAt.getTime() + TWENTY_FOUR_HOURS_MS)
      : null;
    const windowOpen = Boolean(windowExpiresAt && windowExpiresAt.getTime() > Date.now());

    return {
      ...conversation,
      unreadCount: 0,
      windowOpen,
      windowExpiresAt,
    };
  }

  async updateConversationMeta(
    conversationId: string,
    input: { assignedToId?: string | null; internalNotes?: string },
  ) {
    const existing = await this.prisma.whatsAppConversation.findUnique({
      where: { id: conversationId },
    });
    if (!existing) throw new NotFoundException('Conversation not found');

    return this.prisma.whatsAppConversation.update({
      where: { id: conversationId },
      data: {
        ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
        ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
      },
    });
  }

  async reply(
    conversationId: string,
    input: ReplyWhatsAppConversationInput,
    user: AuthenticatedUserProfile,
  ) {
    const conversation = await this.prisma.whatsAppConversation.findUnique({
      where: { id: conversationId },
      include: { contact: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const windowOpen = Boolean(
      conversation.lastInboundAt &&
        Date.now() - conversation.lastInboundAt.getTime() <= TWENTY_FOUR_HOURS_MS,
    );

    if (input.mode === 'TEXT') {
      if (!windowOpen) {
        throw new UnprocessableEntityException({
          code: 'CUSTOMER_SERVICE_WINDOW_CLOSED',
          message:
            '24-hour customer service window has expired. Only approved WhatsApp templates are allowed outside this window.',
        });
      }
      if (!input.text?.trim()) {
        throw new BadRequestException('Message text is required');
      }
    }

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    let messageBody = input.text || '';
    let templateName: string | null = null;
    let providerMessageId: string | null = null;

    if (input.mode === 'TEMPLATE') {
      if (!input.templateId) {
        throw new BadRequestException('Template selection is required');
      }
      const template = await this.prisma.whatsAppTemplate.findUnique({
        where: { id: input.templateId },
      });
      if (!template || template.status.toUpperCase() !== 'APPROVED') {
        throw new BadRequestException('Only an approved WhatsApp template may be used');
      }
      templateName = template.name;
      messageBody = template.bodyText;

      if (settings?.enableLiveDispatch) {
        const creds = await this.accountsService.getDecryptedCredentials(
          conversation.accountId,
        );
        const res = await this.metaApi.sendTemplateMessage({
          graphApiVersion: creds.account.graphApiVersion,
          phoneNumberId: creds.account.phoneNumberId,
          accessToken: creds.accessToken,
          toPhone: conversation.customerPhone,
          templateName: template.name,
          languageCode: template.language,
          bodyParameters: Object.values(input.variables || {}),
        });
        providerMessageId = res.providerMessageId;
      }
    } else if (settings?.enableLiveDispatch) {
      const creds = await this.accountsService.getDecryptedCredentials(
        conversation.accountId,
      );
      const res = await this.metaApi.sendTextMessage({
        graphApiVersion: creds.account.graphApiVersion,
        phoneNumberId: creds.account.phoneNumberId,
        accessToken: creds.accessToken,
        toPhone: conversation.customerPhone,
        text: messageBody,
      });
      providerMessageId = res.providerMessageId;
    }

    const savedMessage = await this.prisma.whatsAppMessage.create({
      data: {
        conversationId,
        senderUserId: user.id,
        direction: MessageDirection.OUTBOUND,
        messageType: input.mode === 'TEMPLATE' ? 'template' : 'text',
        providerMessageId,
        templateName,
        body: messageBody,
        status: settings?.enableLiveDispatch
          ? RecipientStatus.SUBMITTED
          : RecipientStatus.SKIPPED,
        sentAt: new Date(),
      },
      include: {
        senderUser: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    await this.prisma.whatsAppConversation.update({
      where: { id: conversationId },
      data: {
        lastMessageAt: new Date(),
        lastMessageText: messageBody,
      },
    });

    this.gateway.emitToOrg(SocketEvents.WHATSAPP_MESSAGE_NEW, {
      conversationId,
      message: savedMessage,
    });

    return {
      message: savedMessage,
      sandboxDryRun: !settings?.enableLiveDispatch,
    };
  }
}
