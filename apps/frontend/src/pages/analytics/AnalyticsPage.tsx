import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { ChartTooltip } from '@/components/analytics/ChartTooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCurrencyInr, formatDateTime, formatNumber } from '@/utils/format';

interface AnalyticsPayload {
  range: { from: string; to: string };
  whatsapp: {
    queued: number;
    submitted: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    replied: number;
    deliveryRate: number;
    readRate: number;
    costInr: number;
  };
  email: {
    queued: number;
    submitted: number;
    delivered: number;
    bounced: number;
    complained: number;
    opens: number;
    clicks: number;
    unsubscribes: number;
    deliveryRate: number;
    bounceRate: number;
    costInr: number;
  };
  business: {
    leadsGenerated: number;
    leadsConverted: number;
    serviceEnquiries: Array<{ service: string; count: number }>;
    campaignAttributedLeads: Array<{ utmCampaign: string; leads: number }>;
    channelComparison: Array<{
      channel: string;
      attempted: number;
      delivered: number;
      costInr: number;
    }>;
  };
  employeePerformance: Array<{
    id: string;
    name: string;
    role: string;
    campaignsCreated: number;
    campaignsApproved: number;
    contactsImported: number;
    followUpTasks: number;
    leadsAssigned: number;
    leadsConverted: number;
  }>;
  expenses: Array<{
    id: string;
    campaignName: string;
    channel: string;
    category: string;
    description: string;
    totalInr: number;
    incurredAt: string;
  }>;
}

function pathToTab(pathname: string): string {
  if (pathname.endsWith('/whatsapp')) return 'whatsapp';
  if (pathname.endsWith('/email')) return 'email';
  if (pathname.endsWith('/team')) return 'team';
  if (pathname.endsWith('/expenses')) return 'expenses';
  return 'overview';
}

export function AnalyticsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const activeTab = pathToTab(location.pathname);

  const [preset, setPreset] = useState('last30days');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const analyticsQuery = useQuery({
    queryKey: ['analytics', preset, from, to],
    queryFn: async () => {
      const params = new URLSearchParams({ preset });
      if (preset === 'custom' && from && to) {
        params.set('from', from);
        params.set('to', to);
      }
      const res = await apiClient.get<{ data: AnalyticsPayload }>(
        `/analytics?${params.toString()}`,
      );
      return res.data.data;
    },
  });

  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    try {
      const section =
        activeTab === 'expenses'
          ? 'expenses'
          : activeTab === 'team'
            ? 'team'
            : 'campaigns';
      const params = new URLSearchParams({ format, section, preset });
      if (preset === 'custom' && from && to) {
        params.set('from', from);
        params.set('to', to);
      }
      const res = await apiClient.get(`/analytics/export?${params.toString()}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `radhix-${section}-report.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  if (analyticsQuery.isLoading || !analyticsQuery.data) {
    return <Skeleton className="h-96 w-full" />;
  }

  const data = analyticsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Analytics & Reporting</h1>
          <p className="text-xs text-muted-foreground">
            Verified PostgreSQL delivery, engagement, attribution, employee KPIs, and INR cost reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select className="w-full sm:w-44" value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last7days">Last 7 Days</option>
            <option value="last30days">Last 30 Days</option>
            <option value="thisMonth">This Month</option>
            <option value="previousMonth">Previous Month</option>
            <option value="custom">Custom Range</option>
          </Select>
          {preset === 'custom' && (
            <div className="flex w-full sm:w-auto flex-wrap gap-2">
              <Input type="date" className="w-full sm:w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Input type="date" className="w-full sm:w-36" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>
              <Download className="h-3.5 w-3.5" />
              XLSX
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>
              <Download className="h-3.5 w-3.5" />
              PDF
            </Button>
          </div>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          const map: Record<string, string> = {
            overview: '/analytics',
            whatsapp: '/analytics/whatsapp',
            email: '/analytics/email',
            team: '/analytics/team',
            expenses: '/analytics/expenses',
          };
          navigate(map[val] || '/analytics');
        }}
      >
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="overview">Campaign & Business</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp Reports</TabsTrigger>
          <TabsTrigger value="email">Email Reports</TabsTrigger>
          <TabsTrigger value="team">Employee Performance</TabsTrigger>
          <TabsTrigger value="expenses">Expense Reports</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xs:grid-cols-2 lg:grid-cols-4">
            <Card className="card-hover">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Leads Generated</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{formatNumber(data.business.leadsGenerated)}</p>
              </CardContent>
            </Card>
            <Card className="card-hover">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Leads Converted</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatNumber(data.business.leadsConverted)}
                </p>
              </CardContent>
            </Card>
            <Card className="card-hover">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">WhatsApp Delivery Rate</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{data.whatsapp.deliveryRate}%</p>
              </CardContent>
            </Card>
            <Card className="card-hover">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Email Delivery Rate</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{data.email.deliveryRate}%</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="min-w-0 card-hover">
              <CardHeader>
                <CardTitle>Channel Performance Comparison</CardTitle>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.business.channelComparison}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/70" />
                    <XAxis dataKey="channel" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="attempted" name="Attempted" fill="#6366f1" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="delivered" name="Delivered" fill="#10b981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="min-w-0 card-hover">
              <CardHeader>
                <CardTitle>Service-wise Enquiries & UTM Attribution</CardTitle>
                <CardDescription>Interested services & campaign-attributed leads</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div>
                  <p className="mb-1.5 font-semibold text-muted-foreground">Service Enquiries</p>
                  {data.business.serviceEnquiries.length ? (
                    data.business.serviceEnquiries.map((s) => (
                      <div key={s.service} className="flex justify-between py-1 border-b last:border-0">
                        <span>{s.service}</span>
                        <Badge variant="secondary">{s.count}</Badge>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground">No service enquiries in range.</p>
                  )}
                </div>
                <div>
                  <p className="mb-1.5 font-semibold text-muted-foreground">UTM Campaign Leads</p>
                  {data.business.campaignAttributedLeads.length ? (
                    data.business.campaignAttributedLeads.map((u) => (
                      <div key={u.utmCampaign} className="flex justify-between py-1 border-b last:border-0">
                        <span className="font-mono">{u.utmCampaign}</span>
                        <Badge variant="outline">{u.leads}</Badge>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground">No UTM-attributed leads in range.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="whatsapp">
          <Card>
            <CardHeader>
              <CardTitle>WhatsApp Delivery & Engagement Funnel</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 text-xs">
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Queued</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.whatsapp.queued}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Submitted</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.whatsapp.submitted}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Delivered</span><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{data.whatsapp.delivered}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Read ({data.whatsapp.readRate}%)</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.whatsapp.read}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Replies / Failed</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.whatsapp.replied} / {data.whatsapp.failed}</p></div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="email">
          <Card>
            <CardHeader>
              <CardTitle>Amazon SES Email Funnel</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Delivered ({data.email.deliveryRate}%)</span><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">{data.email.delivered}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Bounced ({data.email.bounceRate}%)</span><p className="mt-1 text-lg font-semibold tabular-nums text-destructive">{data.email.bounced}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Opens / Clicks</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.email.opens} / {data.email.clicks}</p></div>
              <div className="rounded-lg border p-3.5 interactive-row"><span className="text-muted-foreground">Complaints / Unsubs</span><p className="mt-1 text-lg font-semibold tabular-nums">{data.email.complained} / {data.email.unsubscribes}</p></div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team">
          <Card>
            <CardHeader>
              <CardTitle>Employee Performance</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Campaigns Created</TableHead>
                    <TableHead>Approved</TableHead>
                    <TableHead>Follow-ups</TableHead>
                    <TableHead>Leads Assigned</TableHead>
                    <TableHead>Converted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.employeePerformance.map((emp) => (
                    <TableRow key={emp.id}>
                      <TableCell className="text-xs font-medium">{emp.name}</TableCell>
                      <TableCell className="text-xs">{emp.role}</TableCell>
                      <TableCell className="text-xs tabular-nums">{emp.campaignsCreated}</TableCell>
                      <TableCell className="text-xs tabular-nums">{emp.campaignsApproved}</TableCell>
                      <TableCell className="text-xs tabular-nums">{emp.followUpTasks}</TableCell>
                      <TableCell className="text-xs tabular-nums">{emp.leadsAssigned}</TableCell>
                      <TableCell className="text-xs tabular-nums font-semibold text-emerald-600">{emp.leadsConverted}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="expenses">
          <Card>
            <CardHeader>
              <CardTitle>Campaign Expense Ledger (INR)</CardTitle>
              <CardDescription>
                WhatsApp: {formatCurrencyInr(data.whatsapp.costInr)} · Email: {formatCurrencyInr(data.email.costInr)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Amount (INR)</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.expenses.length ? (
                    data.expenses.map((exp) => (
                      <TableRow key={exp.id}>
                        <TableCell className="text-xs font-medium">{exp.campaignName}</TableCell>
                        <TableCell><Badge variant="outline">{exp.channel}</Badge></TableCell>
                        <TableCell className="text-xs">{exp.category}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{exp.description || '—'}</TableCell>
                        <TableCell className="text-xs font-semibold tabular-nums">{formatCurrencyInr(exp.totalInr)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatDateTime(exp.incurredAt)}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                        No campaign expenditure recorded in this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
