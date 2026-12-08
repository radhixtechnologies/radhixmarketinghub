import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface MessageLogRow {
  id: string;
  destination: string;
  status: string;
  providerMessageId: string | null;
  errorMessage: string | null;
  updatedAt: string;
  campaign: { id: string; name: string };
  contact: { firstName: string; lastName: string | null };
}

export function WhatsAppLogsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');

  const { data } = useQuery({
    queryKey: ['whatsapp-logs', page, status],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '30' });
      if (status) params.set('status', status);
      const res = await apiClient.get<{
        data: MessageLogRow[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/whatsapp/messages?${params.toString()}`);
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">WhatsApp Message Logs</h1>
          <p className="text-xs text-muted-foreground">
            Recipient-level delivery, read, and error diagnostics reported by Meta webhooks.
          </p>
        </div>
        <Select className="w-full sm:w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="QUEUED">QUEUED</option>
          <option value="SUBMITTED">SUBMITTED</option>
          <option value="SENT">SENT</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="READ">READ</option>
          <option value="FAILED">FAILED</option>
          <option value="SKIPPED">SKIPPED</option>
        </Select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Message Dispatch Logs</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Contact</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Campaign</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Provider Message ID</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data.length ? (
                data.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs font-medium">
                      {row.contact.firstName} {row.contact.lastName || ''}
                    </TableCell>
                    <TableCell className="text-xs font-mono">{row.destination}</TableCell>
                    <TableCell className="text-xs">{row.campaign.name}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.status === 'DELIVERED' || row.status === 'READ'
                            ? 'success'
                            : row.status === 'FAILED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[11px] font-mono text-muted-foreground">
                      {row.providerMessageId || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                      {row.errorMessage || 'OK'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(row.updatedAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-8">
                    No WhatsApp dispatch logs recorded yet.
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
              disabled={page >= (data?.meta.totalPages ?? 1)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
