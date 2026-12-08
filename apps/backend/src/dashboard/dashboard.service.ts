import { Injectable } from '@nestjs/common';
import {
  CampaignStatus,
  ChannelType,
  ConsentStatus,
  RecipientStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
  ) {}

  async getSummary() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    fourteenDaysAgo.setHours(0, 0, 0, 0);

    const [
      totalContacts,
      whatsappOptedIn,
      emailSubscribed,
      totalCampaigns,
      whatsappCampaigns,
      emailCampaigns,
      messagesSent,
      deliveredMessages,
      failedMessages,
      emailOpens,
      emailClicks,
      totalExpenseAgg,
      monthlySentCount,
      settings,
      recentCampaigns,
      upcomingScheduled,
      pendingApprovals,
      recentWhatsappReplies,
      whatsAppAccounts,
      emailAccounts,
      recentAuditLogs,
      queueHealth,
      dbHealth,
      recentRecipients,
      campaignCosts,
      employees,
    ] = await Promise.all([
      this.prisma.contact.count({ where: { deletedAt: null } }),
      this.prisma.contactConsent.count({
        where: {
          channel: ChannelType.WHATSAPP,
          status: ConsentStatus.OPTED_IN,
          contact: { deletedAt: null },
        },
      }),
      this.prisma.contactConsent.count({
        where: {
          channel: ChannelType.EMAIL,
          status: ConsentStatus.OPTED_IN,
          contact: { deletedAt: null },
        },
      }),
      this.prisma.campaign.count({ where: { deletedAt: null } }),
      this.prisma.campaign.count({
        where: { deletedAt: null, channel: ChannelType.WHATSAPP },
      }),
      this.prisma.campaign.count({
        where: { deletedAt: null, channel: ChannelType.EMAIL },
      }),
      this.prisma.campaignRecipient.count({
        where: {
          status: {
            in: [
              RecipientStatus.SUBMITTED,
              RecipientStatus.SENT,
              RecipientStatus.DELIVERED,
              RecipientStatus.READ,
              RecipientStatus.REPLIED,
            ],
          },
        },
      }),
      this.prisma.campaignRecipient.count({
        where: {
          status: {
            in: [
              RecipientStatus.DELIVERED,
              RecipientStatus.READ,
              RecipientStatus.REPLIED,
            ],
          },
        },
      }),
      this.prisma.campaignRecipient.count({
        where: {
          status: {
            in: [RecipientStatus.FAILED, RecipientStatus.BOUNCED, RecipientStatus.COMPLAINED],
          },
        },
      }),
      this.prisma.emailEvent.count({ where: { eventType: 'Open' } }),
      this.prisma.emailEvent.count({ where: { eventType: 'Click' } }),
      this.prisma.campaignCost.aggregate({ _sum: { totalInr: true } }),
      this.prisma.campaignRecipient.count({
        where: {
          createdAt: { gte: startOfMonth },
          status: {
            in: [
              RecipientStatus.SUBMITTED,
              RecipientStatus.SENT,
              RecipientStatus.DELIVERED,
              RecipientStatus.READ,
              RecipientStatus.REPLIED,
            ],
          },
        },
      }),
      this.prisma.systemSetting.findUnique({ where: { key: 'GLOBAL' } }),
      this.prisma.campaign.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          createdBy: { select: { firstName: true, lastName: true } },
          _count: { select: { recipients: true } },
        },
      }),
      this.prisma.scheduledCampaign.findMany({
        where: { status: 'SCHEDULED', scheduledFor: { gte: now } },
        orderBy: { scheduledFor: 'asc' },
        take: 5,
        include: {
          campaign: { select: { id: true, name: true, channel: true, eligibleCount: true } },
        },
      }),
      this.prisma.campaignApproval.findMany({
        where: { decision: 'PENDING' },
        orderBy: { requestedAt: 'desc' },
        take: 5,
        include: {
          campaign: { select: { id: true, name: true, channel: true, eligibleCount: true } },
          requestedBy: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.whatsAppMessage.findMany({
        where: { direction: 'INBOUND' },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          conversation: {
            select: {
              id: true,
              customerPhone: true,
              contact: { select: { firstName: true, lastName: true } },
            },
          },
        },
      }),
      this.prisma.whatsAppAccount.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          displayPhoneNumber: true,
          connectionStatus: true,
          webhookStatus: true,
          qualityRating: true,
          lastError: true,
        },
      }),
      this.prisma.emailAccount.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          senderEmail: true,
          awsRegion: true,
          connectionStatus: true,
          productionAccess: true,
          domainVerified: true,
          max24HourSend: true,
          sentLast24Hours: true,
          maxSendRate: true,
          lastError: true,
        },
      }),
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
        },
      }),
      this.queueService.getHealth(),
      this.prisma.healthCheck(),
      this.prisma.campaignRecipient.findMany({
        where: { createdAt: { gte: fourteenDaysAgo } },
        select: { channel: true, status: true, createdAt: true },
      }),
      this.prisma.campaignCost.findMany({
        orderBy: { incurredAt: 'asc' },
        select: { channel: true, totalInr: true, incurredAt: true },
      }),
      this.prisma.user.findMany({
        where: { isActive: true, deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          _count: {
            select: {
              createdCampaigns: true,
              approvedCampaigns: true,
            },
          },
        },
        take: 8,
      }),
    ]);

    // Build Daily Sending Activity (last 14 days from actual records)
    const dailyMap = new Map<string, { date: string; whatsapp: number; email: number }>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, whatsapp: 0, email: 0 });
    }
    for (const rec of recentRecipients) {
      const key = rec.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (!bucket) continue;
      if (rec.channel === ChannelType.WHATSAPP) bucket.whatsapp += 1;
      if (rec.channel === ChannelType.EMAIL) bucket.email += 1;
    }

    // Monthly Expenses series
    const monthCostMap = new Map<string, { month: string; whatsappInr: number; emailInr: number }>();
    for (const cost of campaignCosts) {
      const monthKey = cost.incurredAt.toISOString().slice(0, 7);
      const bucket = monthCostMap.get(monthKey) || {
        month: monthKey,
        whatsappInr: 0,
        emailInr: 0,
      };
      if (cost.channel === ChannelType.WHATSAPP) bucket.whatsappInr += Number(cost.totalInr);
      if (cost.channel === ChannelType.EMAIL) bucket.emailInr += Number(cost.totalInr);
      monthCostMap.set(monthKey, bucket);
    }

    const monthlyTarget = settings?.monthlyCombinedTarget ?? 20000;
    const warningPercent = settings?.warningThresholdPercent ?? 80;
    const usagePercent =
      monthlyTarget > 0 ? Math.min(100, Math.round((monthlySentCount / monthlyTarget) * 100)) : 0;

    return {
      kpis: {
        totalContacts,
        whatsappOptedIn,
        emailSubscribed,
        totalCampaigns,
        whatsappCampaigns,
        emailCampaigns,
        messagesSent,
        deliveredMessages,
        failedMessages,
        emailOpens,
        emailClicks,
        totalMarketingExpensesInr: Number(totalExpenseAgg._sum.totalInr ?? 0),
      },
      charts: {
        dailySendingActivity: Array.from(dailyMap.values()),
        channelCampaignComparison: [
          { channel: 'WhatsApp', count: whatsappCampaigns },
          { channel: 'Email', count: emailCampaigns },
        ],
        deliveryPerformance: [
          { name: 'Delivered', value: deliveredMessages },
          { name: 'Failed / Bounced', value: failedMessages },
          {
            name: 'In-flight / Submitted',
            value: Math.max(0, messagesSent - deliveredMessages - failedMessages),
          },
        ],
        emailEngagement: [
          { metric: 'Opens', count: emailOpens },
          { metric: 'Clicks', count: emailClicks },
        ],
        monthlyExpenses: Array.from(monthCostMap.values()),
        employeeActivity: employees.map((emp) => ({
          employee: `${emp.firstName} ${emp.lastName}`,
          createdCampaigns: emp._count.createdCampaigns,
          approvedCampaigns: emp._count.approvedCampaigns,
        })),
        campaignComparison: recentCampaigns.map((c) => ({
          name: c.name,
          channel: c.channel,
          eligible: c.eligibleCount,
          recipients: c._count.recipients,
        })),
      },
      widgets: {
        recentCampaigns,
        upcomingScheduled,
        pendingApprovals,
        recentWhatsappReplies,
        providerStatus: {
          whatsapp:
            whatsAppAccounts.length > 0
              ? whatsAppAccounts
              : [{ id: 'unconfigured', name: 'Meta WhatsApp Cloud API', connectionStatus: 'NOT_CONFIGURED' }],
          email:
            emailAccounts.length > 0
              ? emailAccounts
              : [{ id: 'unconfigured', name: 'Amazon SES v2', connectionStatus: 'NOT_CONFIGURED' }],
        },
        queueHealth: {
          databaseStatus: dbHealth,
          redisStatus: queueHealth.redisStatus,
          queues: queueHealth.queues,
        },
        sesQuota:
          emailAccounts[0]
            ? {
                configured: true,
                productionAccess: emailAccounts[0].productionAccess,
                max24HourSend: emailAccounts[0].max24HourSend ?? 0,
                sentLast24Hours: emailAccounts[0].sentLast24Hours ?? 0,
                maxSendRate: emailAccounts[0].maxSendRate ?? 0,
              }
            : {
                configured: false,
                productionAccess: false,
                max24HourSend: 0,
                sentLast24Hours: 0,
                maxSendRate: 0,
              },
        monthlySendingUsage: {
          sentThisMonth: monthlySentCount,
          monthlyTarget,
          usagePercent,
          warningThresholdPercent: warningPercent,
          approachingLimit: usagePercent >= warningPercent,
          liveDispatchEnabled: settings?.enableLiveDispatch ?? false,
        },
        recentActivityLogs: recentAuditLogs,
      },
    };
  }
}
