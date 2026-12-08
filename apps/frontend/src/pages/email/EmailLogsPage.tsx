import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface EmailLogRow {
  id: string;
  destination: string;
  status: string;
  providerMessageId: string | null;
  errorMessage: string | null;
  updatedAt: string;
  campaign: { name: string };
  contact: { firstName: string; lastName: string | null };
  emailEvents: Array<{ id: string; eventType: string; eventTimestamp: string }>;
}

export function EmailLogsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');

  const { data } = useQuery({
    queryKey: ['email-logs', page, status],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '30' });
      if (status) params.set('status', status);
      const res = await apiClient.get<{
        data: EmailLogRow[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/email/logs?${params.toString()}`);
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Email Delivery & Event Logs</h1>
          <p className="text-xs text-muted-foreground">
            Amazon SES Send, Delivery, Bounce, Complaint, Open, Click, and Unsubscribe telemetry.
          </p>
        </div>
        <Select className="w-full sm:w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="QUEUED">QUEUED</option>
          <option value="SUBMITTED">SUBMITTED</option>
          <option value="SENT">SENT</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="BOUNCED">BOUNCED</option>
          <option value="COMPLAINED">COMPLAINED</option>
          <option value="FAILED">FAILED</option>
          <option value="SKIPPED">SKIPPED</option>
        </Select>
      </div>

      <Alert>
        <AlertDescription>
          Note: Email Open events rely on tracking pixels and proxy fetches (e.g., Apple MPP) and are recorded as directional signals rather than definitive human engagement.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Recipient Email Telemetry</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Contact</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Campaign</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Recent SES Events</TableHead>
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
                          row.status === 'DELIVERED'
                            ? 'success'
                            : row.status === 'BOUNCED' || row.status === 'COMPLAINED' || row.status === 'FAILED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="flex flex-wrap gap-1">
                        {row.emailEvents.map((e) => (
                          <Badge key={e.id} variant="outline" className="text-[10px]">
                            {e.eventType}
                          </Badge>
                        ))}
                        {row.errorMessage && (
                          <span className="text-destructive text-[11px]">{row.errorMessage}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(row.updatedAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                    No email dispatch logs recorded yet.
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
