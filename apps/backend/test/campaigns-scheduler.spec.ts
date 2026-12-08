import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ApprovalDecision, CampaignStatus, ChannelType, RecipientStatus } from '@prisma/client';
import { ApprovalsService } from '../src/approvals/approvals.service';
import { ScheduledCampaignsService } from '../src/campaigns/scheduled-campaigns.service';
import { WhatsAppCampaignsService } from '../src/whatsapp/whatsapp-campaigns.service';

describe('Phase 5 Unified Campaign Approvals, Scheduling & Cancellation Safety', () => {
  it('captures immutable approved content snapshot on campaign approval and enforces rejection notes', async () => {
    const campaignUpdateMock = vi.fn().mockResolvedValue({});
    const approvalUpdateMock = vi.fn().mockResolvedValue({
      id: 'app-1',
      decision: ApprovalDecision.APPROVED,
    });

    const mockPrisma = {
      campaignApproval: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'app-1',
          campaignId: 'camp-1',
          requestedById: 'u-creator',
          decision: ApprovalDecision.PENDING,
          campaign: {
            id: 'camp-1',
            name: 'Launch Campaign',
            channel: ChannelType.EMAIL,
            subject: 'Launch Offer',
            htmlContent: '<p>Hi</p>',
            templateVariables: {},
            whatsappTemplate: null,
          },
        }),
      },
      $transaction: vi.fn(async (cb) =>
        cb({
          campaignApproval: { update: approvalUpdateMock },
          campaign: { update: campaignUpdateMock },
        }),
      ),
    };

    const approvals = new ApprovalsService(
      mockPrisma as never,
      { log: vi.fn().mockResolvedValue(undefined) } as never,
      {
        createForUser: vi.fn().mockResolvedValue(undefined),
        notifyRoleCodes: vi.fn().mockResolvedValue(undefined),
      } as never,
    );

    const reviewer = { id: 'u-admin', firstName: 'Admin', lastName: 'User' } as never;
    const result = await approvals.approve('app-1', 'Looks good', reviewer);
    expect(result.decision).toBe(ApprovalDecision.APPROVED);
    expect(campaignUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: CampaignStatus.APPROVED,
          approvedById: 'u-admin',
          approvedContentSnapshot: expect.objectContaining({
            name: 'Launch Campaign',
            approvedById: 'u-admin',
          }),
        }),
      }),
    );

    await expect(approvals.reject('app-1', '', reviewer)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('prevents duplicate overlapping schedules and past schedule dates', async () => {
    const mockPrisma = {
      campaign: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'camp-1',
          name: 'Q1 Broadcast',
          status: CampaignStatus.APPROVED,
        }),
      },
      systemSetting: {
        findUnique: vi.fn().mockResolvedValue({ campaignApprovalRequired: true }),
      },
      scheduledCampaign: {
        findFirst: vi.fn().mockResolvedValue({ id: 'sched-existing', status: 'SCHEDULED' }),
      },
    };

    const scheduler = new ScheduledCampaignsService(
      mockPrisma as never,
      {} as never,
      { log: vi.fn() } as never,
      {} as never,
      {} as never,
    );

    await expect(
      scheduler.schedule(
        {
          campaignId: 'camp-1',
          scheduledFor: new Date(Date.now() - 60_000).toISOString(),
          timezone: 'Asia/Kolkata',
        },
        { id: 'u1' } as never,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      scheduler.schedule(
        {
          campaignId: 'camp-1',
          scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
          timezone: 'Asia/Kolkata',
        },
        { id: 'u1' } as never,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('aborts unsent recipients cleanly if campaign was PAUSED or CANCELLED', async () => {
    const recipientUpdateMock = vi.fn().mockResolvedValue({});
    const mockPrisma = {
      campaignRecipient: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'rec-1',
          campaignId: 'camp-1',
          contactId: 'c1',
          campaign: { status: CampaignStatus.PAUSED },
        }),
        update: recipientUpdateMock,
      },
    };

    const metaSendSpy = vi.fn();
    const waService = new WhatsAppCampaignsService(
      mockPrisma as never,
      {} as never,
      {} as never,
      { sendTemplateMessage: metaSendSpy } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await waService.processRecipientDispatch('rec-1');
    expect(metaSendSpy).not.toHaveBeenCalled();
    expect(recipientUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: RecipientStatus.SKIPPED,
        }),
      }),
    );
  });
});
