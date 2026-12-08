import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  Mail,
  Megaphone,
  MessageSquare,
  MousePointerClick,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { ChartTooltip } from '@/components/analytics/ChartTooltip';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrencyInr, formatDateTime, formatNumber } from '@/utils/format';

interface DashboardSummary {
  kpis: {
    totalContacts: number;
    whatsappOptedIn: number;
    emailSubscribed: number;
    totalCampaigns: number;
    whatsappCampaigns: number;
    emailCampaigns: number;
    messagesSent: number;
    deliveredMessages: number;
    failedMessages: number;
    emailOpens: number;
    emailClicks: number;
    totalMarketingExpensesInr: number;
  };
  charts: {
    dailySendingActivity: Array<{ date: string; whatsapp: number; email: number }>;
    channelCampaignComparison: Array<{ channel: string; count: number }>;
    deliveryPerformance: Array<{ name: string; value: number }>;
    emailEngagement: Array<{ metric: string; count: number }>;
    monthlyExpenses: Array<{ month: string; whatsappInr: number; emailInr: number }>;
    employeeActivity: Array<{
      employee: string;
      createdCampaigns: number;
      approvedCampaigns: number;
    }>;
  };
  widgets: {
    recentCampaigns: Array<{
      id: string;
      name: string;
      channel: string;
      status: string;
      eligibleCount: number;
      createdAt: string;
    }>;
    upcomingScheduled: Array<{
      id: string;
      scheduledFor: string;
      timezone: string;
      campaign: { id: string; name: string; channel: string };
    }>;
    pendingApprovals: Array<{
      id: string;
      requestedAt: string;
      campaign: { id: string; name: string; channel: string };
      requestedBy: { firstName: string; lastName: string };
    }>;
    recentWhatsappReplies: Array<{
      id: string;
      body: string | null;
      createdAt: string;
      conversation: {
        customerPhone: string;
        contact: { firstName: string; lastName: string | null };
      };
    }>;
    providerStatus: {
      whatsapp: Array<{ id: string; name: string; connectionStatus: string; displayPhoneNumber?: string | null }>;
      email: Array<{ id: string; name: string; connectionStatus: string; senderEmail?: string }>;
    };
    queueHealth: {
      databaseStatus: 'UP' | 'DOWN';
      redisStatus: 'CONNECTED' | 'DISCONNECTED';
      queues: Array<{ name: string; waiting: number; active: number; failed: number }>;
    };
    sesQuota: {
      configured: boolean;
      productionAccess: boolean;
      max24HourSend: number;
      sentLast24Hours: number;
      maxSendRate: number;
    };
    monthlySendingUsage: {
      sentThisMonth: number;
      monthlyTarget: number;
      usagePercent: number;
      warningThresholdPercent: number;
      approachingLimit: boolean;
      liveDispatchEnabled: boolean;
    };
    recentActivityLogs: Array<{
      id: string;
      action: string;
      resource: string;
      summary: string;
      createdAt: string;
      user?: { firstName: string; lastName: string; email: string } | null;
    }>;
  };
}

const PIE_COLORS = ['#10b981', '#ef4444', '#6366f1'];

export function DashboardPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: DashboardSummary }>('/dashboard/summary');
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-8 w-36 rounded-full" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 w-full" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-72 w-full lg:col-span-2" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Unable to load dashboard metrics</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-4">
          <span>{getApiErrorMessage(error)}</span>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const { kpis, charts, widgets } = data;
  const kpiCards = [
    {
      label: 'Total Contacts',
      value: formatNumber(kpis.totalContacts),
      icon: Users,
      tone: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'WhatsApp Opted-in',
      value: formatNumber(kpis.whatsappOptedIn),
      icon: MessageSquare,
      tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Email Subscribed',
      value: formatNumber(kpis.emailSubscribed),
      icon: Mail,
      tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Total Campaigns',
      value: formatNumber(kpis.totalCampaigns),
      icon: Megaphone,
      tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    },
    {
      label: 'WhatsApp Campaigns',
      value: formatNumber(kpis.whatsappCampaigns),
      icon: MessageSquare,
      tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Email Campaigns',
      value: formatNumber(kpis.emailCampaigns),
      icon: Mail,
      tone: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Messages Sent',
      value: formatNumber(kpis.messagesSent),
      icon: Send,
      tone: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Delivered Messages',
      value: formatNumber(kpis.deliveredMessages),
      icon: CheckCircle2,
      tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Failed Messages',
      value: formatNumber(kpis.failedMessages),
      icon: XCircle,
      tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Email Opens',
      value: formatNumber(kpis.emailOpens),
      icon: Mail,
      tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Email Clicks',
      value: formatNumber(kpis.emailClicks),
      icon: MousePointerClick,
      tone: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
    },
    {
      label: 'Marketing Expenses',
      value: formatCurrencyInr(kpis.totalMarketingExpensesInr),
      icon: IndianRupee,
      tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    },
  ];

  const hasDeliveryData = charts.deliveryPerformance.some((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            Marketing Operations Overview
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Live telemetry from PostgreSQL, BullMQ queues, Meta WhatsApp Cloud API & Amazon SES
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={widgets.monthlySendingUsage.liveDispatchEnabled ? 'success' : 'warning'}>
            <span
              className={`mr-1.5 h-1.5 w-1.5 rounded-full ${
                widgets.monthlySendingUsage.liveDispatchEnabled
                  ? 'bg-emerald-500 animate-pulse'
                  : 'bg-amber-500'
              }`}
            />
            {widgets.monthlySendingUsage.liveDispatchEnabled
              ? 'LIVE DISPATCH ENABLED'
              : 'SANDBOX / SAFE MODE'}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {widgets.monthlySendingUsage.approachingLimit && (
        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Monthly Sending Target Alert</AlertTitle>
          <AlertDescription>
            Combined sending volume has reached {widgets.monthlySendingUsage.usagePercent}% (
            {formatNumber(widgets.monthlySendingUsage.sentThisMonth)} /{' '}
            {formatNumber(widgets.monthlySendingUsage.monthlyTarget)}) of your configured monthly target.
          </AlertDescription>
        </Alert>
      )}

      {/* 12 Real PostgreSQL KPI Cards */}
      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {kpiCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.label}
              className="group card-hover animate-fade-up"
              style={{ animationDelay: `${idx * 25}ms` }}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-muted-foreground">
                    {card.label}
                  </span>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-110 ${card.tone}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2.5 text-xl font-semibold tracking-tight tabular-nums">
                  {card.value}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2 card-hover">
          <CardHeader>
            <CardTitle>Daily Sending Activity (Last 14 Days)</CardTitle>
            <CardDescription>WhatsApp vs Email recipient dispatches recorded in PostgreSQL</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.dailySendingActivity}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/70" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="whatsapp"
                  name="WhatsApp"
                  stroke="#10b981"
                  strokeWidth={2.25}
                  dot={false}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="email"
                  name="Email"
                  stroke="#4f46e5"
                  strokeWidth={2.25}
                  dot={false}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>Delivery Performance</CardTitle>
            <CardDescription>Verified provider delivery states</CardDescription>
          </CardHeader>
          <CardContent className="h-60 sm:h-64 flex items-center justify-center">
            {hasDeliveryData ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.deliveryPerformance}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={3}
                  >
                    {charts.deliveryPerformance.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs text-muted-foreground text-center">
                No message delivery events recorded yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>WhatsApp vs Email Campaigns</CardTitle>
            <CardDescription>Total campaigns created per channel</CardDescription>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.channelCampaignComparison}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/70" />
                <XAxis dataKey="channel" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" name="Campaigns" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>Employee Campaign Activity</CardTitle>
            <CardDescription>Campaigns created and approved per team member</CardDescription>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.employeeActivity}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/70" />
                <XAxis dataKey="employee" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="createdCampaigns" name="Created" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="approvedCampaigns" name="Approved" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="min-w-0 md:col-span-2 lg:col-span-1 card-hover">
          <CardHeader>
            <CardTitle>Monthly Sending Quota Usage</CardTitle>
            <CardDescription>
              Combined WhatsApp & Email monthly target ({formatNumber(widgets.monthlySendingUsage.monthlyTarget)})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Used This Month</span>
                <span className="font-semibold tabular-nums">
                  {formatNumber(widgets.monthlySendingUsage.sentThisMonth)} (
                  {widgets.monthlySendingUsage.usagePercent}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
                  style={{ width: `${Math.min(100, widgets.monthlySendingUsage.usagePercent)}%` }}
                />
              </div>
            </div>
            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">SES 24h Quota</span>
                <span className="font-medium tabular-nums">
                  {widgets.sesQuota.configured
                    ? `${formatNumber(widgets.sesQuota.sentLast24Hours)} / ${formatNumber(widgets.sesQuota.max24HourSend)}`
                    : 'NOT CONFIGURED'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">SES Access Mode</span>
                <Badge variant={widgets.sesQuota.productionAccess ? 'success' : 'secondary'}>
                  {widgets.sesQuota.configured
                    ? widgets.sesQuota.productionAccess
                      ? 'PRODUCTION'
                      : 'SANDBOX'
                    : 'NOT CONFIGURED'}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Infrastructure, Providers & Operational Widgets */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>Provider Connection Status</CardTitle>
            <CardDescription>Live integration state (never simulated)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Meta WhatsApp Business</p>
              {widgets.providerStatus.whatsapp.map((acc) => (
                <div key={acc.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 interactive-row">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{acc.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {acc.displayPhoneNumber || 'No phone number verified'}
                    </p>
                  </div>
                  <Badge variant={acc.connectionStatus === 'CONNECTED' ? 'success' : 'warning'}>
                    {acc.connectionStatus}
                  </Badge>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Amazon SES v2</p>
              {widgets.providerStatus.email.map((acc) => (
                <div key={acc.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 interactive-row">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{acc.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {acc.senderEmail || 'No sender identity configured'}
                    </p>
                  </div>
                  <Badge variant={acc.connectionStatus === 'CONNECTED' ? 'success' : 'warning'}>
                    {acc.connectionStatus}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>System & BullMQ Queue Health</CardTitle>
            <CardDescription>PostgreSQL, Redis & worker queue depths</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border p-2.5 interactive-row">
              <span className="flex items-center gap-2 font-medium">
                <span
                  className={`h-2 w-2 rounded-full ${
                    widgets.queueHealth.databaseStatus === 'UP'
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-destructive'
                  }`}
                />
                PostgreSQL Database
              </span>
              <Badge variant={widgets.queueHealth.databaseStatus === 'UP' ? 'success' : 'destructive'}>
                {widgets.queueHealth.databaseStatus}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-2.5 interactive-row">
              <span className="flex items-center gap-2 font-medium">
                <span
                  className={`h-2 w-2 rounded-full ${
                    widgets.queueHealth.redisStatus === 'CONNECTED'
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-amber-500'
                  }`}
                />
                Redis / BullMQ Broker
              </span>
              <Badge variant={widgets.queueHealth.redisStatus === 'CONNECTED' ? 'success' : 'warning'}>
                {widgets.queueHealth.redisStatus}
              </Badge>
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {widgets.queueHealth.queues.map((q) => (
                <div key={q.name} className="flex items-center justify-between gap-2 text-[11px] py-1.5 border-b border-border/60 last:border-0">
                  <span className="font-mono text-muted-foreground truncate">{q.name}</span>
                  <span className="tabular-nums shrink-0">
                    W:{q.waiting} · A:{q.active} · F:{q.failed}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 md:col-span-2 lg:col-span-1 card-hover">
          <CardHeader>
            <CardTitle>Pending Approvals & Schedules</CardTitle>
            <CardDescription>Items awaiting manager/admin review or scheduled run</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Pending Approvals</p>
              {widgets.pendingApprovals.length ? (
                widgets.pendingApprovals.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 mb-1.5 interactive-row">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{a.campaign.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        By {a.requestedBy.firstName} {a.requestedBy.lastName}
                      </p>
                    </div>
                    <Badge variant="warning">PENDING</Badge>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground py-2">No pending campaign approvals.</p>
              )}
            </div>
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Upcoming Scheduled</p>
              {widgets.upcomingScheduled.length ? (
                widgets.upcomingScheduled.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 mb-1.5 interactive-row">
                    <span className="font-medium truncate">{s.campaign.name}</span>
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground shrink-0">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(s.scheduledFor)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground py-2">No scheduled campaigns queued.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Campaigns, Replies & Audit Logs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>Recent Campaigns & WhatsApp Replies</CardTitle>
            <CardDescription>Latest outbound campaigns and inbound customer replies</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Recent Campaigns</p>
              {widgets.recentCampaigns.length ? (
                <div className="space-y-1.5">
                  {widgets.recentCampaigns.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 interactive-row">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{c.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {c.channel} · {formatNumber(c.eligibleCount)} recipients
                        </p>
                      </div>
                      <Badge variant="outline">{c.status}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground py-2">No campaigns created yet.</p>
              )}
            </div>
            <div>
              <p className="mb-1.5 font-medium text-muted-foreground">Recent WhatsApp Replies</p>
              {widgets.recentWhatsappReplies.length ? (
                <div className="space-y-1.5">
                  {widgets.recentWhatsappReplies.map((r) => (
                    <div key={r.id} className="rounded-lg border p-2.5 interactive-row">
                      <div className="flex flex-wrap justify-between gap-1 font-medium">
                        <span className="truncate">
                          {r.conversation.contact.firstName}{' '}
                          {r.conversation.contact.lastName || ''} ({r.conversation.customerPhone})
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {formatDateTime(r.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-muted-foreground truncate">
                        {r.body || '[Media message]'}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground py-2">No inbound WhatsApp replies yet.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 card-hover">
          <CardHeader>
            <CardTitle>Recent Activity Logs</CardTitle>
            <CardDescription>Auditable internal team actions across Radhix Marketing Hub</CardDescription>
          </CardHeader>
          <CardContent>
            {widgets.recentActivityLogs.length ? (
              <div className="space-y-2">
                {widgets.recentActivityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-lg px-2 py-2 border-b border-border/60 last:border-0 text-xs transition-colors hover:bg-accent/50"
                  >
                    <div className="min-w-0">
                      <p className="font-medium break-words">{log.summary}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {log.user
                          ? `${log.user.firstName} ${log.user.lastName} (${log.user.email})`
                          : 'System'}{' '}
                        · {log.action}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No audit activity recorded yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
