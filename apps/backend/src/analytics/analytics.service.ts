import { Injectable } from '@nestjs/common';
import { ChannelType, LeadStatus, RecipientStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReportTableInput } from '../reports/reports.service';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last30days'
  | 'thisMonth'
  | 'previousMonth'
  | 'custom';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  resolveDateRange(
    preset: DateRangePreset = 'last30days',
    customFrom?: string,
    customTo?: string,
  ): { from: Date; to: Date } {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    switch (preset) {
      case 'today':
        return { from: startOfToday, to: endOfToday };
      case 'yesterday': {
        const yStart = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
        const yEnd = new Date(startOfToday.getTime() - 1);
        return { from: yStart, to: yEnd };
      }
      case 'last7days':
        return {
          from: new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000),
          to: endOfToday,
        };
      case 'thisMonth':
        return {
          from: new Date(now.getFullYear(), now.getMonth(), 1),
          to: endOfToday,
        };
      case 'previousMonth':
        return {
          from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
          to: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
        };
      case 'custom':
        if (customFrom && customTo) {
          const f = new Date(customFrom);
          const t = new Date(customTo);
          if (!Number.isNaN(f.getTime()) && !Number.isNaN(t.getTime())) {
            t.setHours(23, 59, 59, 999);
            return { from: f, to: t };
          }
        }
        return {
          from: new Date(startOfToday.getTime() - 29 * 24 * 60 * 60 * 1000),
          to: endOfToday,
        };
      case 'last30days':
      default:
        return {
          from: new Date(startOfToday.getTime() - 29 * 24 * 60 * 60 * 1000),
          to: endOfToday,
        };
    }
  }

  computeRates(counts: {
    queued: number;
    submitted: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    bounced: number;
    complained: number;
    replied: number;
  }) {
    // Exclude unprocessed (PENDING/QUEUED/SKIPPED) from attempted denominator;
    // never count failed or unprocessed records as delivered!
    const deliveredTotal = counts.delivered + counts.read + counts.replied;
    const attemptedTotal =
      counts.submitted +
      counts.sent +
      deliveredTotal +
      counts.failed +
      counts.bounced +
      counts.complained;

    const deliveryRate =
      attemptedTotal > 0 ? Number(((deliveredTotal / attemptedTotal) * 100).toFixed(2)) : 0;
    const readRate =
      deliveredTotal > 0 ? Number(((counts.read / deliveredTotal) * 100).toFixed(2)) : 0;
    const bounceRate =
      attemptedTotal > 0 ? Number(((counts.bounced / attemptedTotal) * 100).toFixed(2)) : 0;

    return { deliveryRate, readRate, bounceRate, deliveredTotal, attemptedTotal };
  }

  async getFullAnalytics(params: {
    preset?: DateRangePreset;
    from?: string;
    to?: string;
  }) {
    const { from, to } = this.resolveDateRange(params.preset, params.from, params.to);

    const [
      waRecipientGroups,
      emailRecipientGroups,
      emailEventGroups,
      waInboundReplies,
      costs,
      leadsGenerated,
      leadsConverted,
      serviceGroups,
      attributedCampaignGroups,
      employees,
      campaigns,
    ] = await Promise.all([
      this.prisma.campaignRecipient.groupBy({
        by: ['status'],
        where: { channel: ChannelType.WHATSAPP, createdAt: { gte: from, lte: to } },
        _count: { status: true },
      }),
      this.prisma.campaignRecipient.groupBy({
        by: ['status'],
        where: { channel: ChannelType.EMAIL, createdAt: { gte: from, lte: to } },
        _count: { status: true },
      }),
      this.prisma.emailEvent.groupBy({
        by: ['eventType'],
        where: { eventTimestamp: { gte: from, lte: to } },
        _count: { eventType: true },
      }),
      this.prisma.whatsAppMessage.count({
        where: { direction: 'INBOUND', createdAt: { gte: from, lte: to } },
      }),
      this.prisma.campaignCost.findMany({
        where: { incurredAt: { gte: from, lte: to } },
        include: { campaign: { select: { name: true, channel: true } } },
        orderBy: { incurredAt: 'desc' },
      }),
      this.prisma.contact.count({
        where: { deletedAt: null, createdAt: { gte: from, lte: to } },
      }),
      this.prisma.contact.count({
        where: {
          deletedAt: null,
          leadStatus: LeadStatus.CONVERTED,
          updatedAt: { gte: from, lte: to },
        },
      }),
      this.prisma.contact.groupBy({
        by: ['interestedService'],
        where: {
          deletedAt: null,
          interestedService: { not: null },
          createdAt: { gte: from, lte: to },
        },
        _count: { interestedService: true },
      }),
      this.prisma.contact.groupBy({
        by: ['utmCampaign'],
        where: {
          deletedAt: null,
          OR: [{ attributedCampaignId: { not: null } }, { utmCampaign: { not: null } }],
          createdAt: { gte: from, lte: to },
        },
        _count: { id: true },
      }),
      this.prisma.user.findMany({
        where: { isActive: true, deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: { select: { name: true } },
          _count: {
            select: {
              createdCampaigns: true,
              approvedCampaigns: true,
              assignedContacts: true,
              assignedTasks: true,
              importJobs: true,
            },
          },
        },
      }),
      this.prisma.campaign.findMany({
        where: { deletedAt: null, createdAt: { gte: from, lte: to } },
        include: {
          _count: { select: { recipients: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const toMap = (rows: Array<{ status: RecipientStatus; _count: { status: number } }>) => {
      const m = new Map<RecipientStatus, number>();
      for (const r of rows) m.set(r.status, r._count.status);
      return m;
    };

    const waMap = toMap(waRecipientGroups);
    const emMap = toMap(emailRecipientGroups);
    const evMap = new Map(emailEventGroups.map((e) => [e.eventType, e._count.eventType]));

    const waCounts = {
      queued: waMap.get(RecipientStatus.QUEUED) || 0,
      submitted: waMap.get(RecipientStatus.SUBMITTED) || 0,
      sent: waMap.get(RecipientStatus.SENT) || 0,
      delivered: waMap.get(RecipientStatus.DELIVERED) || 0,
      read: waMap.get(RecipientStatus.READ) || 0,
      failed: waMap.get(RecipientStatus.FAILED) || 0,
      bounced: 0,
      complained: 0,
      replied: waMap.get(RecipientStatus.REPLIED) || waInboundReplies,
    };
    const waRates = this.computeRates(waCounts);

    const emailCounts = {
      queued: emMap.get(RecipientStatus.QUEUED) || 0,
      submitted: emMap.get(RecipientStatus.SUBMITTED) || 0,
      sent: emMap.get(RecipientStatus.SENT) || 0,
      delivered: emMap.get(RecipientStatus.DELIVERED) || 0,
      read: 0,
      failed: emMap.get(RecipientStatus.FAILED) || 0,
      bounced: emMap.get(RecipientStatus.BOUNCED) || 0,
      complained: emMap.get(RecipientStatus.COMPLAINED) || 0,
      replied: 0,
    };
    const emailRates = this.computeRates(emailCounts);

    const whatsappCostInr = costs
      .filter((c) => c.channel === ChannelType.WHATSAPP)
      .reduce((sum, c) => sum + Number(c.totalInr), 0);
    const emailCostInr = costs
      .filter((c) => c.channel === ChannelType.EMAIL)
      .reduce((sum, c) => sum + Number(c.totalInr), 0);

    const convertedGrouped = await this.prisma.contact.groupBy({
      by: ['assignedToId'],
      where: { deletedAt: null, leadStatus: LeadStatus.CONVERTED, assignedToId: { not: null } },
      _count: { id: true },
    });
    const convMap = new Map(convertedGrouped.map((c) => [c.assignedToId!, c._count.id]));

    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      whatsapp: {
        ...waCounts,
        deliveryRate: waRates.deliveryRate,
        readRate: waRates.readRate,
        costInr: Number(whatsappCostInr.toFixed(2)),
      },
      email: {
        ...emailCounts,
        opens: evMap.get('Open') || 0,
        clicks: evMap.get('Click') || 0,
        unsubscribes: emMap.get(RecipientStatus.UNSUBSCRIBED) || 0,
        deliveryRate: emailRates.deliveryRate,
        bounceRate: emailRates.bounceRate,
        costInr: Number(emailCostInr.toFixed(2)),
      },
      business: {
        leadsGenerated,
        leadsConverted,
        serviceEnquiries: serviceGroups.map((s) => ({
          service: s.interestedService || 'Unspecified',
          count: s._count.interestedService,
        })),
        campaignAttributedLeads: attributedCampaignGroups.map((a) => ({
          utmCampaign: a.utmCampaign || 'Direct Campaign Attribution',
          leads: a._count.id,
        })),
        channelComparison: [
          {
            channel: 'WhatsApp',
            attempted: waRates.attemptedTotal,
            delivered: waRates.deliveredTotal,
            costInr: Number(whatsappCostInr.toFixed(2)),
          },
          {
            channel: 'Email',
            attempted: emailRates.attemptedTotal,
            delivered: emailRates.deliveredTotal,
            costInr: Number(emailCostInr.toFixed(2)),
          },
        ],
      },
      employeePerformance: employees.map((e) => ({
        id: e.id,
        name: `${e.firstName} ${e.lastName}`,
        email: e.email,
        role: e.role.name,
        campaignsCreated: e._count.createdCampaigns,
        campaignsApproved: e._count.approvedCampaigns,
        contactsImported: e._count.importJobs,
        followUpTasks: e._count.assignedTasks,
        leadsAssigned: e._count.assignedContacts,
        leadsConverted: convMap.get(e.id) || 0,
      })),
      expenses: costs.map((c) => ({
        id: c.id,
        campaignName: c.campaign.name,
        channel: c.channel,
        category: c.category,
        description: c.description || '',
        totalInr: Number(c.totalInr),
        incurredAt: c.incurredAt.toISOString(),
      })),
      campaignsSummary: campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        channel: c.channel,
        status: c.status,
        eligibleCount: c.eligibleCount,
        recipientsCount: c._count.recipients,
        estimatedCostInr: Number(c.estimatedCostInr),
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  async buildExportDataset(
    section: 'campaigns' | 'expenses' | 'team' | 'summary',
    params: { preset?: DateRangePreset; from?: string; to?: string },
  ): Promise<ReportTableInput> {
    const data = await this.getFullAnalytics(params);
    const subtitle = `Period: ${data.range.from.slice(0, 10)} to ${data.range.to.slice(0, 10)}`;

    if (section === 'expenses') {
      return {
        title: 'Radhix Marketing Expense Report',
        subtitle,
        columns: [
          { key: 'campaignName', header: 'Campaign', width: 28 },
          { key: 'channel', header: 'Channel', width: 14 },
          { key: 'category', header: 'Category', width: 16 },
          { key: 'description', header: 'Description', width: 30 },
          { key: 'totalInr', header: 'Amount (INR)', width: 16 },
          { key: 'incurredAt', header: 'Date', width: 22 },
        ],
        rows: data.expenses,
      };
    }

    if (section === 'team') {
      return {
        title: 'Radhix Employee Performance Report',
        subtitle,
        columns: [
          { key: 'name', header: 'Employee', width: 24 },
          { key: 'role', header: 'Role', width: 20 },
          { key: 'campaignsCreated', header: 'Campaigns Created', width: 18 },
          { key: 'campaignsApproved', header: 'Campaigns Approved', width: 18 },
          { key: 'leadsAssigned', header: 'Leads Assigned', width: 16 },
          { key: 'leadsConverted', header: 'Leads Converted', width: 16 },
        ],
        rows: data.employeePerformance,
      };
    }

    return {
      title: 'Radhix Campaign Performance Report',
      subtitle,
      columns: [
        { key: 'name', header: 'Campaign', width: 28 },
        { key: 'channel', header: 'Channel', width: 14 },
        { key: 'status', header: 'Status', width: 16 },
        { key: 'eligibleCount', header: 'Eligible', width: 12 },
        { key: 'recipientsCount', header: 'Processed', width: 12 },
        { key: 'estimatedCostInr', header: 'Est. Cost (INR)', width: 16 },
      ],
      rows: data.campaignsSummary,
    };
  }
}
