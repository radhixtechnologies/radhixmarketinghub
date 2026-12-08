import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Send, TestTube2 } from 'lucide-react';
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
import { formatDateTime } from '@/utils/format';

interface EmailCampaignRow {
  id: string;
  name: string;
  subject: string | null;
  status: string;
  eligibleCount: number;
  createdAt: string;
  _count: { recipients: number };
}

export function EmailCampaignsPage() {
  const queryClient = useQueryClient();
  const [previewHtml, setPreviewHtml] = useState<{ subject: string; html: string } | null>(null);
  const [testId, setTestId] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState('');
  const [sendTarget, setSendTarget] = useState<EmailCampaignRow | null>(null);

  const campaignsQuery = useQuery({
    queryKey: ['email-campaigns'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: EmailCampaignRow[] }>('/email/campaigns');
      return res.data.data;
    },
  });

  const handlePreview = async (id: string) => {
    try {
      const res = await apiClient.get<{ data: { subject: string; html: string } }>(
        `/email/campaigns/${id}/preview`,
      );
      setPreviewHtml(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{
        data: { mode: string; message?: string; messageId?: string };
      }>(`/email/campaigns/${testId}/test-send`, { toEmail: testEmail });
      return res.data.data;
    },
    onSuccess: (data) => {
      toast.success(
        data.mode === 'SANDBOX_DRY_RUN'
          ? data.message || 'Sandbox dry-run validated'
          : `Test email sent (${data.messageId})`,
      );
      setTestId(null);
      setTestEmail('');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const sendMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.post<{ data: { reservedCount: number } }>(
        `/email/campaigns/${id}/send`,
        { confirmProductionSend: true },
      );
      return res.data.data;
    },
    onSuccess: (d) => {
      toast.success(`Email campaign processing (${d.reservedCount} queued)`);
      setSendTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['email-campaigns'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Email Campaigns</h1>
          <p className="text-xs text-muted-foreground">
            Preview, test, and queue individual Amazon SES marketing campaigns.
          </p>
        </div>
        <Button size="sm" asChild>
          <Link to="/email/campaigns/new">
            <Plus className="h-3.5 w-3.5" />
            Create Email Campaign
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Email Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Eligible / Queued</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaignsQuery.data?.length ? (
                campaignsQuery.data.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="text-xs font-medium">{c.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{c.subject}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{c.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {c.eligibleCount} / {c._count.recipients}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(c.createdAt)}
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      <Button size="sm" variant="ghost" onClick={() => handlePreview(c.id)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setTestId(c.id)}>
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
                  <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                    No email campaigns created yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={Boolean(previewHtml)} onOpenChange={() => setPreviewHtml(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewHtml?.subject}</DialogTitle>
          </DialogHeader>
          <iframe
            title="Rendered Email"
            srcDoc={previewHtml?.html || ''}
            sandbox=""
            className="h-[440px] w-full rounded border bg-white"
          />
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(testId)} onOpenChange={() => setTestId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Test Email</DialogTitle>
            <DialogDescription>Verify rendered email formatting and unsubscribe link.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Test Recipient Email</Label>
            <Input
              type="email"
              placeholder="you@radhix.com"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
            <Button
              className="w-full"
              disabled={!testEmail.trim() || testMutation.isPending}
              onClick={() => testMutation.mutate()}
            >
              Send Test Email
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(sendTarget)} onOpenChange={() => setSendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Email Campaign Dispatch</DialogTitle>
            <DialogDescription>
              Queue "{sendTarget?.name}" for {sendTarget?.eligibleCount} subscribed recipient(s)?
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
              Confirm & Queue
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
