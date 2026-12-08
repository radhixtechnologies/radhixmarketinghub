import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrencyInr, formatDateTime } from '@/utils/format';

interface UnifiedCampaignRow {
  id: string;
  name: string;
  channel: 'WHATSAPP' | 'EMAIL';
  status: string;
  eligibleCount: number;
  estimatedCostInr: string | number;
  createdAt: string;
  createdBy: { firstName: string; lastName: string };
  _count: { recipients: number };
}

export function CampaignsManagerPage() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const isHistory = location.pathname.endsWith('/history');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState(isHistory ? 'COMPLETED' : '');

  const [scheduleTarget, setScheduleTarget] = useState<UnifiedCampaignRow | null>(null);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [scheduleTimezone, setScheduleTimezone] = useState('Asia/Kolkata');

  const campaignsQuery = useQuery({
    queryKey: ['campaigns', page, search, channel, status],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (channel) params.set('channel', channel);
      if (status) params.set('status', status);
      const res = await apiClient.get<{
        data: UnifiedCampaignRow[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/campaigns?${params.toString()}`);
      return res.data;
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
  };

  const requestApprovalMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      await apiClient.post(`/approvals/request/${campaignId}`, {});
    },
    onSuccess: () => {
      toast.success('Submitted campaign for Super Admin approval');
      refresh();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'pause' | 'resume' | 'cancel' }) => {
      await apiClient.post(`/campaigns/${id}/${action}`);
    },
    onSuccess: (_data, vars) => {
      toast.success(`Campaign ${vars.action}d`);
      refresh();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const dispatchMutation = useMutation({
    mutationFn: async (c: UnifiedCampaignRow) => {
      const endpoint =
        c.channel === 'WHATSAPP'
          ? `/whatsapp/campaigns/${c.id}/send`
          : `/email/campaigns/${c.id}/send`;
      await apiClient.post(endpoint, { confirmProductionSend: true });
    },
    onSuccess: () => {
      toast.success('Campaign dispatch started');
      refresh();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const scheduleMutation = useMutation({
    mutationFn: async () => {
      if (!scheduleTarget) return;
      await apiClient.post('/scheduled-campaigns', {
        campaignId: scheduleTarget.id,
        scheduledFor: new Date(scheduleDateTime).toISOString(),
        timezone: scheduleTimezone,
      });
    },
    onSuccess: () => {
      toast.success('Campaign scheduled');
      setScheduleTarget(null);
      setScheduleDateTime('');
      refresh();
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {isHistory ? 'Campaign History' : 'Unified Campaign Manager'}
          </h1>
          <p className="text-xs text-muted-foreground">
            Manage approvals, scheduling (Asia/Kolkata), pause/resume, cancellation, and recipient telemetry.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/whatsapp/campaigns/new">
              <Plus className="h-3.5 w-3.5" />
              WhatsApp Campaign
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/email/campaigns/new">
              <Plus className="h-3.5 w-3.5" />
              Email Campaign
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search campaigns..."
                className="pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Channels</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="EMAIL">Email</option>
            </Select>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
              <option value="APPROVED">APPROVED</option>
              <option value="SCHEDULED">SCHEDULED</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="PAUSED">PAUSED</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="FAILED">FAILED</option>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Eligible / Dispatched</TableHead>
                <TableHead>Est. Cost</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Workflow Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaignsQuery.data?.data.length ? (
                campaignsQuery.data.data.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link
                        to={`/campaigns/${c.id}`}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        {c.name}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDateTime(c.createdAt)}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{c.channel}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          c.status === 'COMPLETED' || c.status === 'APPROVED'
                            ? 'success'
                            : c.status === 'FAILED' || c.status === 'CANCELLED'
                              ? 'destructive'
                              : c.status === 'PENDING_APPROVAL' || c.status === 'PAUSED'
                                ? 'warning'
                                : 'secondary'
                        }
                      >
                        {c.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {c.eligibleCount} / {c._count.recipients}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatCurrencyInr(Number(c.estimatedCostInr))}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {c.createdBy.firstName} {c.createdBy.lastName}
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {c.status === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => requestApprovalMutation.mutate(c.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Request Approval
                        </Button>
                      )}
                      {c.status === 'APPROVED' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setScheduleTarget(c)}
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            Schedule
                          </Button>
                          <Button size="sm" onClick={() => dispatchMutation.mutate(c)}>
                            <Send className="h-3.5 w-3.5" />
                            Send
                          </Button>
                        </>
                      )}
                      {(c.status === 'PROCESSING' || c.status === 'SCHEDULED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => actionMutation.mutate({ id: c.id, action: 'pause' })}
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {c.status === 'PAUSED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => actionMutation.mutate({ id: c.id, action: 'resume' })}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'PROCESSING', 'PAUSED'].includes(
                        c.status,
                      ) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => actionMutation.mutate({ id: c.id, action: 'cancel' })}
                        >
                          <XCircle className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-8">
                    No campaigns match the current filter.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= (campaignsQuery.data?.meta.totalPages ?? 1)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(scheduleTarget)} onOpenChange={() => setScheduleTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Campaign</DialogTitle>
            <DialogDescription>
              Schedule "{scheduleTarget?.name}" for automated BullMQ dispatch.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Date & Time</Label>
              <Input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Timezone</Label>
              <Input
                value={scheduleTimezone}
                onChange={(e) => setScheduleTimezone(e.target.value)}
              />
            </div>
            <Button
              className="w-full"
              disabled={!scheduleDateTime || scheduleMutation.isPending}
              onClick={() => scheduleMutation.mutate()}
            >
              Confirm Schedule
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
