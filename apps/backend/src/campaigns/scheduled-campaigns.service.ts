import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CampaignStatus, ChannelType } from '@prisma/client';
import { AuthenticatedUserProfile, QueueName, RoleCode } from '@radhix/shared-types';
import { ScheduleCampaignInput } from '@radhix/validation';
import { AuditService } from '../audit/audit.service';
import { EmailCampaignsService } from '../email/email-campaigns.service';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
import { WhatsAppCampaignsService } from '../whatsapp/whatsapp-campaigns.service';

@Injectable()
export class ScheduledCampaignsService {
  private readonly logger = new Logger(ScheduledCampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly auditService: AuditService,
    private readonly whatsAppCampaignsService: WhatsAppCampaignsService,
    private readonly emailCampaignsService: EmailCampaignsService,
  ) {}

  async list() {
    return this.prisma.scheduledCampaign.findMany({
      include: {
        campaign: {
          select: {
            id: true,
            name: true,
            channel: true,
            status: true,
            eligibleCount: true,
          },
        },
      },
      orderBy: { scheduledFor: 'asc' },
    });
  }

  async schedule(input: ScheduleCampaignInput, user: AuthenticatedUserProfile) {
    const targetDate = new Date(input.scheduledFor);
    if (Number.isNaN(targetDate.getTime()) || targetDate <= new Date()) {
      throw new BadRequestException('Scheduled date and time must be in the future');
    }

    const campaign = await this.prisma.campaign.findFirst({
      where: { id: input.campaignId, deletedAt: null },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');

    const settings = await this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } });
    if (settings?.campaignApprovalRequired && campaign.status !== CampaignStatus.APPROVED) {
      throw new BadRequestException(
        `Campaign must be APPROVED before scheduling (current status: ${campaign.status})`,
      );
    }
    if (
      !settings?.campaignApprovalRequired &&
      ![CampaignStatus.DRAFT, CampaignStatus.APPROVED].includes(campaign.status as never)
    ) {
      throw new ConflictException(`Cannot schedule campaign in status ${campaign.status}`);
    }

    const existingSchedule = await this.prisma.scheduledCampaign.findFirst({
      where: {
        campaignId: input.campaignId,
        status: 'SCHEDULED',
      },
    });
    if (existingSchedule) {
      throw new ConflictException(
        'This campaign already has an active scheduled run. Edit or cancel the existing schedule.',
      );
    }

    const bullJobId = `sched-${campaign.id}-${targetDate.getTime()}`;
    const record = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.SCHEDULED },
      });

      return tx.scheduledCampaign.create({
        data: {
          campaignId: campaign.id,
          scheduledFor: targetDate,
          timezone: input.timezone || 'Asia/Kolkata',
          bullJobId,
          status: 'SCHEDULED',
        },
      });
    });

    const delayMs = Math.max(0, targetDate.getTime() - Date.now());
    const queueHealth = await this.queueService.getHealth();
    if (queueHealth.redisStatus === 'CONNECTED') {
      await this.queueService.addJob(
        QueueName.SCHEDULED_CAMPAIGNS,
        'execute-scheduled-campaign',
        { scheduledCampaignId: record.id },
        { jobId: bullJobId, delay: delayMs },
      );
    }

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_SCHEDULED',
      resource: 'scheduled-campaigns',
      resourceId: record.id,
      summary: `Scheduled "${campaign.name}" for ${targetDate.toISOString()} (${record.timezone})`,
    });

    return record;
  }

  async reschedule(
    id: string,
    scheduledFor: string,
    timezone: string,
    user: AuthenticatedUserProfile,
  ) {
    const existing = await this.prisma.scheduledCampaign.findUnique({
      where: { id },
      include: { campaign: true },
    });
    if (!existing) throw new NotFoundException('Scheduled campaign not found');
    if (existing.status !== 'SCHEDULED') {
      throw new ConflictException(`Cannot edit schedule in status ${existing.status}`);
    }

    const targetDate = new Date(scheduledFor);
    if (Number.isNaN(targetDate.getTime()) || targetDate <= new Date()) {
      throw new BadRequestException('Rescheduled time must be in the future');
    }

    const bullJobId = `sched-${existing.campaignId}-${targetDate.getTime()}`;
    const updated = await this.prisma.scheduledCampaign.update({
      where: { id },
      data: {
        scheduledFor: targetDate,
        timezone: timezone || existing.timezone,
        bullJobId,
      },
    });

    const queueHealth = await this.queueService.getHealth();
    if (queueHealth.redisStatus === 'CONNECTED') {
      const delayMs = Math.max(0, targetDate.getTime() - Date.now());
      await this.queueService.addJob(
        QueueName.SCHEDULED_CAMPAIGNS,
        'execute-scheduled-campaign',
        { scheduledCampaignId: id },
        { jobId: bullJobId, delay: delayMs },
      );
    }

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_RESCHEDULED',
      resource: 'scheduled-campaigns',
      resourceId: id,
      summary: `Rescheduled "${existing.campaign.name}" to ${targetDate.toISOString()}`,
    });

    return updated;
  }

  async cancel(id: string, user: AuthenticatedUserProfile) {
    const existing = await this.prisma.scheduledCampaign.findUnique({
      where: { id },
      include: { campaign: true },
    });
    if (!existing) throw new NotFoundException('Scheduled campaign not found');
    if (existing.status !== 'SCHEDULED' && existing.status !== 'PAUSED') {
      throw new ConflictException(`Schedule is already ${existing.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: existing.campaignId },
        data: { status: CampaignStatus.APPROVED },
      });
      return tx.scheduledCampaign.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_SCHEDULE_CANCELLED',
      resource: 'scheduled-campaigns',
      resourceId: id,
      summary: `Cancelled scheduled run for "${existing.campaign.name}"`,
    });

    return updated;
  }

  async executeScheduledRun(scheduledCampaignId: string): Promise<void> {
    // Atomic claim so BullMQ delayed job and DB recovery poller never execute twice
    const claimed = await this.prisma.scheduledCampaign.updateMany({
      where: {
        id: scheduledCampaignId,
        status: 'SCHEDULED',
        scheduledFor: { lte: new Date() },
      },
      data: {
        status: 'EXECUTED',
        executedAt: new Date(),
      },
    });
    if (claimed.count === 0) return;

    const schedule = await this.prisma.scheduledCampaign.findUnique({
      where: { id: scheduledCampaignId },
      include: {
        campaign: {
          include: { createdBy: { include: { role: true } } },
        },
      },
    });
    if (!schedule || schedule.campaign.status !== CampaignStatus.SCHEDULED) {
      return;
    }

    // Temporarily transition campaign to APPROVED so startDispatch executes cleanly
    await this.prisma.campaign.update({
      where: { id: schedule.campaignId },
      data: { status: CampaignStatus.APPROVED },
    });

    const systemActor: AuthenticatedUserProfile = {
      id: schedule.campaign.createdBy.id,
      email: schedule.campaign.createdBy.email,
      firstName: schedule.campaign.createdBy.firstName,
      lastName: schedule.campaign.createdBy.lastName,
      isActive: true,
      twoFactorEnabled: false,
      role: {
        id: schedule.campaign.createdBy.role.id,
        code: schedule.campaign.createdBy.role.code as RoleCode,
        name: schedule.campaign.createdBy.role.name,
      },
      permissions: [],
    };

    try {
      if (schedule.campaign.channel === ChannelType.WHATSAPP) {
        await this.whatsAppCampaignsService.startDispatch(
          schedule.campaignId,
          { confirmProductionSend: true },
          systemActor,
        );
      } else {
        await this.emailCampaignsService.startDispatch(
          schedule.campaignId,
          { confirmProductionSend: true },
          systemActor,
        );
      }
    } catch (error) {
      this.logger.error(
        `Scheduled campaign ${schedule.campaignId} dispatch failed: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
      await this.prisma.campaign.update({
        where: { id: schedule.campaignId },
        data: { status: CampaignStatus.FAILED },
      });
    }
  }

  async processDueSchedules(): Promise<void> {
    const due = await this.prisma.scheduledCampaign.findMany({
      where: {
        status: 'SCHEDULED',
        scheduledFor: { lte: new Date() },
      },
      select: { id: true },
      take: 25,
    });

    for (const item of due) {
      await this.executeScheduledRun(item.id);
    }
  }
}
