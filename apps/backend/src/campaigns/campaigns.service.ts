import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CampaignStatus,
  ChannelType,
  OutboxStatus,
  Prisma,
  RecipientStatus,
} from '@prisma/client';
import { AuthenticatedUserProfile, QueueName } from '@radhix/shared-types';
import { RecordCampaignCostInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly auditService: AuditService,
  ) {}

  async list(params: {
    page: number;
    limit: number;
    channel?: ChannelType;
    status?: CampaignStatus;
    search?: string;
  }) {
    const where: Prisma.CampaignWhereInput = {
      deletedAt: null,
      ...(params.channel ? { channel: params.channel } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: 'insensitive' } },
              { subject: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaign.findMany({
        where,
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          approvedBy: { select: { id: true, firstName: true, lastName: true } },
          whatsappTemplate: { select: { name: true } },
          emailTemplate: { select: { name: true } },
          schedules: {
            where: { status: 'SCHEDULED' },
            orderBy: { scheduledFor: 'asc' },
            take: 1,
          },
          _count: { select: { recipients: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.campaign.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / params.limit)),
      },
    };
  }

  async findOne(id: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, deletedAt: null },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        approvedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        whatsappAccount: { select: { id: true, name: true, displayPhoneNumber: true } },
        whatsappTemplate: true,
        emailAccount: { select: { id: true, name: true, senderEmail: true } },
        emailTemplate: { select: { id: true, name: true } },
        audiences: true,
        approvals: {
          include: {
            requestedBy: { select: { firstName: true, lastName: true } },
            reviewedBy: { select: { firstName: true, lastName: true } },
          },
          orderBy: { requestedAt: 'desc' },
        },
        schedules: { orderBy: { createdAt: 'desc' } },
        costs: { orderBy: { incurredAt: 'desc' } },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');

    const groupedStatus = await this.prisma.campaignRecipient.groupBy({
      by: ['status'],
      where: { campaignId: id },
      _count: { status: true },
    });

    const stats: Record<string, number> = {};
    for (const row of groupedStatus) {
      stats[row.status] = row._count.status;
    }

    return {
      ...campaign,
      estimatedCostInr: Number(campaign.estimatedCostInr),
      costs: campaign.costs.map((c) => ({
        ...c,
        unitCostInr: Number(c.unitCostInr),
        totalInr: Number(c.totalInr),
      })),
      recipientStats: stats,
    };
  }

  async pause(id: string, user: AuthenticatedUserProfile) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, deletedAt: null } });
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (
      campaign.status !== CampaignStatus.PROCESSING &&
      campaign.status !== CampaignStatus.SCHEDULED
    ) {
      throw new ConflictException(`Cannot pause campaign in status ${campaign.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.scheduledCampaign.updateMany({
        where: { campaignId: id, status: 'SCHEDULED' },
        data: { status: 'PAUSED' },
      });
      return tx.campaign.update({
        where: { id },
        data: { status: CampaignStatus.PAUSED },
      });
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_PAUSED',
      resource: 'campaigns',
      resourceId: id,
      summary: `Paused campaign "${campaign.name}"`,
    });

    return updated;
  }

  async resume(id: string, user: AuthenticatedUserProfile) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, deletedAt: null } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    if (campaign.status !== CampaignStatus.PAUSED) {
      throw new ConflictException('Only PAUSED campaigns can be resumed');
    }

    const updated = await this.prisma.campaign.update({
      where: { id },
      data: { status: CampaignStatus.PROCESSING },
    });

    const pendingRecipients = await this.prisma.campaignRecipient.findMany({
      where: {
        campaignId: id,
        status: { in: [RecipientStatus.PENDING, RecipientStatus.QUEUED] },
      },
      select: { id: true, idempotencyKey: true },
    });

    const queueName =
      campaign.channel === ChannelType.WHATSAPP
        ? QueueName.WHATSAPP_CAMPAIGNS
        : QueueName.EMAIL_CAMPAIGNS;
    const jobName =
      campaign.channel === ChannelType.WHATSAPP
        ? 'send-whatsapp-recipient'
        : 'send-email-recipient';

    const health = await this.queueService.getHealth();
    let requeued = 0;
    if (health.redisStatus === 'CONNECTED') {
      for (const rec of pendingRecipients) {
        await this.queueService.addJob(
          queueName,
          jobName,
          { campaignId: id, recipientId: rec.id },
          { jobId: `${rec.idempotencyKey}-resume-${Date.now()}` },
        );
        requeued += 1;
      }
    }

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_RESUMED',
      resource: 'campaigns',
      resourceId: id,
      summary: `Resumed campaign "${campaign.name}" (${requeued} pending recipients re-queued)`,
    });

    return { ...updated, pendingCount: pendingRecipients.length, requeued };
  }

  async cancel(id: string, user: AuthenticatedUserProfile) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, deletedAt: null } });
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (
      campaign.status === CampaignStatus.COMPLETED ||
      campaign.status === CampaignStatus.CANCELLED
    ) {
      throw new ConflictException(`Campaign is already ${campaign.status}`);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.campaignRecipient.updateMany({
        where: {
          campaignId: id,
          status: { in: [RecipientStatus.PENDING, RecipientStatus.QUEUED] },
        },
        data: {
          status: RecipientStatus.SKIPPED,
          errorCode: 'CAMPAIGN_CANCELLED',
          errorMessage: 'Campaign cancelled before recipient dispatch',
        },
      });

      await tx.scheduledCampaign.updateMany({
        where: { campaignId: id, status: { in: ['SCHEDULED', 'PAUSED'] } },
        data: { status: 'CANCELLED', cancelledAt: now },
      });

      await tx.outboxEvent.updateMany({
        where: {
          status: OutboxStatus.PENDING,
          payload: { path: ['campaignId'], equals: id },
        },
        data: { status: OutboxStatus.FAILED, lastError: 'Campaign cancelled' },
      });

      return tx.campaign.update({
        where: { id },
        data: { status: CampaignStatus.CANCELLED, cancelledAt: now },
      });
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_CANCELLED',
      resource: 'campaigns',
      resourceId: id,
      summary: `Cancelled campaign "${campaign.name}"`,
    });

    return updated;
  }

  async recordCost(
    campaignId: string,
    input: RecordCampaignCostInput,
    user: AuthenticatedUserProfile,
  ) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, deletedAt: null },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');

    const cost = await this.prisma.campaignCost.create({
      data: {
        campaignId,
        channel: campaign.channel,
        category: input.category,
        description: input.description || null,
        unitCount: input.unitCount,
        unitCostInr: input.unitCostInr,
        totalInr: input.totalInr,
        currency: 'INR',
      },
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_COST_RECORDED',
      resource: 'campaigns',
      resourceId: campaignId,
      summary: `Recorded INR ${input.totalInr} cost for campaign "${campaign.name}"`,
    });

    return {
      ...cost,
      unitCostInr: Number(cost.unitCostInr),
      totalInr: Number(cost.totalInr),
    };
  }

  async getRecipients(campaignId: string, page = 1, limit = 30, status?: RecipientStatus) {
    const where: Prisma.CampaignRecipientWhereInput = {
      campaignId,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campaignRecipient.findMany({
        where,
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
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
}
