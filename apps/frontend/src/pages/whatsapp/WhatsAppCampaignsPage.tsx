import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Send, TestTube2 } from 'lucide-react';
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrencyInr, formatDateTime } from '@/utils/format';

interface CampaignRow {
  id: string;
  name: string;
  status: string;
  eligibleCount: number;
  estimatedCostInr: string | number;
  createdAt: string;
  whatsappTemplate?: { name: string; language: string } | null;
  _count: { recipients: number };
}

export function WhatsAppCampaignsPage() {
  const queryClient = useQueryClient();
  const [testTargetId, setTestTargetId] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState('');
  const [sendTarget, setSendTarget] = useState<CampaignRow | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['whatsapp-campaigns'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: CampaignRow[] }>('/whatsapp/campaigns');
      return res.data.data;
    },
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{
        data: { mode: string; message?: string; providerMessageId?: string };
      }>(`/whatsapp/campaigns/${testTargetId}/test-send`, { toPhone: testPhone });
      return res.data.data;
    },
    onSuccess: (data) => {
      toast.success(
        data.mode === 'SANDBOX_DRY_RUN'
          ? data.message || 'Sandbox dry-run validated'
          : `Test sent (${data.providerMessageId})`,
      );
      setTestTargetId(null);
      setTestPhone('');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const sendMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      const res = await apiClient.post<{
        data: { reservedCount: number; enqueuedToQueue: number };
      }>(`/whatsapp/campaigns/${campaignId}/send`, { confirmProductionSend: true });
      return res.data.data;
    },
    onSuccess: (data) => {
      toast.success(`Campaign processing started (${data.reservedCount} recipients queued)`);
      setSendTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-campaigns'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">WhatsApp Campaigns</h1>
          <p className="text-xs text-muted-foreground">
            Create, test, approve, and queue Meta WhatsApp Cloud API broadcasts.
          </p>
        </div>
        <Button size="sm" asChild>
          <Link to="/whatsapp/campaigns/new">
            <Plus className="h-3.5 w-3.5" />
            Create Campaign
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All WhatsApp Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Eligible / Queued</TableHead>
                <TableHead>Est. Cost</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaignsQuery.data?.length ? (
                campaignsQuery.data.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium text-xs">{c.name}</TableCell>
                    <TableCell className="text-xs font-mono">
                      {c.whatsappTemplate?.name || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{c.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {c.eligibleCount} / {c._count.recipients}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatCurrencyInr(Number(c.estimatedCostInr))}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(c.createdAt)}
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setTestTargetId(c.id)}
                      >
                        <TestTube2 className="h-3.5 w-3.5" />
                        Test
                      </Button>
                      {(c.status === 'APPROVED' || c.status === 'DRAFT') && (
                        <Button size="sm" onClick={() => setSendTarget(c)}>
                          <Send className="h-3.5 w-3.5" />
                          Dispatch
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-8">
                    No WhatsApp campaigns created yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={Boolean(testTargetId)} onOpenChange={() => setTestTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Test WhatsApp Message</DialogTitle>
            <DialogDescription>
              Verify template rendering against an internal test number.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Test Phone Number (E.164)</Label>
            <Input
              placeholder="+919876543210"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
            />
            <Button
              className="w-full"
              disabled={!testPhone.trim() || testMutation.isPending}
              onClick={() => testMutation.mutate()}
            >
              Send Test
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(sendTarget)} onOpenChange={() => setSendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Campaign Dispatch</DialogTitle>
            <DialogDescription>
              Queue "{sendTarget?.name}" for {sendTarget?.eligibleCount} opted-in recipients?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSendTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={sendMutation.isPending}
              onClick={() => sendTarget && sendMutation.mutate(sendTarget.id)}
            >
              Confirm & Queue Campaign
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
