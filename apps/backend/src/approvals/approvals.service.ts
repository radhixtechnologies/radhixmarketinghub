import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalDecision,
  CampaignStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { AuthenticatedUserProfile, RoleCode } from '@radhix/shared-types';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async list(decision?: ApprovalDecision) {
    return this.prisma.campaignApproval.findMany({
      where: decision ? { decision } : undefined,
      include: {
        campaign: {
          include: {
            whatsappTemplate: { select: { name: true, bodyText: true } },
            emailTemplate: { select: { name: true } },
            createdBy: { select: { firstName: true, lastName: true, email: true } },
          },
        },
        requestedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        reviewedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { requestedAt: 'desc' },
    });
  }

  async requestApproval(
    campaignId: string,
    requestNotes: string | undefined,
    user: AuthenticatedUserProfile,
  ) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, deletedAt: null },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (campaign.status !== CampaignStatus.DRAFT) {
      throw new ConflictException(
        `Only DRAFT campaigns can be submitted for approval (current status: ${campaign.status})`,
      );
    }

    const approval = await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaignId },
        data: { status: CampaignStatus.PENDING_APPROVAL },
      });

      return tx.campaignApproval.create({
        data: {
          campaignId,
          requestedById: user.id,
          decision: ApprovalDecision.PENDING,
          requestNotes: requestNotes || null,
        },
      });
    });

    await this.auditService.log({
      userId: user.id,
      action: 'CAMPAIGN_APPROVAL_REQUESTED',
      resource: 'approvals',
      resourceId: approval.id,
      summary: `Requested approval for campaign "${campaign.name}"`,
    });

    await this.notificationsService.notifyRoleCodes([RoleCode.SUPER_ADMIN], {
      type: NotificationType.CAMPAIGN_APPROVAL_REQUIRED,
      title: 'Campaign Approval Required',
      message: `${user.firstName} ${user.lastName} submitted "${campaign.name}" (${campaign.channel}) for approval.`,
      linkUrl: '/campaigns/approvals',
    });

    return approval;
  }

  async approve(
    approvalId: string,
    reviewNotes: string | undefined,
    reviewer: AuthenticatedUserProfile,
  ) {
    const approval = await this.prisma.campaignApproval.findUnique({
      where: { id: approvalId },
      include: {
        campaign: {
          include: { whatsappTemplate: true },
        },
      },
    });
    if (!approval) throw new NotFoundException('Approval request not found');
    if (approval.decision !== ApprovalDecision.PENDING) {
      throw new ConflictException(`Approval request is already ${approval.decision}`);
    }

    const now = new Date();
    const contentSnapshot = {
      name: approval.campaign.name,
      channel: approval.campaign.channel,
      subject: approval.campaign.subject,
      htmlContent: approval.campaign.htmlContent,
      templateName: approval.campaign.whatsappTemplate?.name,
      templateBody: approval.campaign.whatsappTemplate?.bodyText,
      templateVariables: approval.campaign.templateVariables,
      approvedAt: now.toISOString(),
      approvedById: reviewer.id,
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedApproval = await tx.campaignApproval.update({
        where: { id: approvalId },
        data: {
          decision: ApprovalDecision.APPROVED,
          reviewedById: reviewer.id,
          reviewNotes: reviewNotes || null,
          reviewedAt: now,
        },
      });

      await tx.campaign.update({
        where: { id: approval.campaignId },
        data: {
          status: CampaignStatus.APPROVED,
          approvedById: reviewer.id,
          approvedAt: now,
          approvedContentSnapshot: contentSnapshot as unknown as Prisma.InputJsonValue,
        },
      });

      return updatedApproval;
    });

    await this.auditService.log({
      userId: reviewer.id,
      action: 'CAMPAIGN_APPROVED',
      resource: 'approvals',
      resourceId: approvalId,
      summary: `Approved campaign "${approval.campaign.name}"`,
    });

    await this.notificationsService.createForUser({
      userId: approval.requestedById,
      type: NotificationType.CAMPAIGN_APPROVED,
      title: 'Campaign Approved',
      message: `Your campaign "${approval.campaign.name}" was approved by ${reviewer.firstName} ${reviewer.lastName}.`,
      linkUrl: `/campaigns/${approval.campaignId}`,
    });

    return updated;
  }

  async reject(
    approvalId: string,
    reviewNotes: string | undefined,
    reviewer: AuthenticatedUserProfile,
  ) {
    const approval = await this.prisma.campaignApproval.findUnique({
      where: { id: approvalId },
      include: { campaign: true },
    });
    if (!approval) throw new NotFoundException('Approval request not found');
    if (approval.decision !== ApprovalDecision.PENDING) {
      throw new ConflictException(`Approval request is already ${approval.decision}`);
    }

    if (!reviewNotes?.trim()) {
      throw new BadRequestException('Please provide review notes explaining the rejection');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updatedApproval = await tx.campaignApproval.update({
        where: { id: approvalId },
        data: {
          decision: ApprovalDecision.REJECTED,
          reviewedById: reviewer.id,
          reviewNotes,
          reviewedAt: new Date(),
        },
      });

      await tx.campaign.update({
        where: { id: approval.campaignId },
        data: { status: CampaignStatus.DRAFT },
      });

      return updatedApproval;
    });

    await this.auditService.log({
      userId: reviewer.id,
      action: 'CAMPAIGN_REJECTED',
      resource: 'approvals',
      resourceId: approvalId,
      summary: `Rejected campaign "${approval.campaign.name}": ${reviewNotes}`,
    });

    await this.notificationsService.createForUser({
      userId: approval.requestedById,
      type: NotificationType.CAMPAIGN_REJECTED,
      title: 'Campaign Rejected',
      message: `"${approval.campaign.name}" was returned to Draft: ${reviewNotes}`,
      linkUrl: `/campaigns/${approval.campaignId}`,
    });

    return updated;
  }
}
