import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface WebhookEventRow {
  id: string;
  provider: string;
  externalEventId: string;
  eventType: string;
  signatureValid: boolean;
  status: string;
  errorMessage: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export function WebhooksPage() {
  const { data } = useQuery({
    queryKey: ['webhook-events'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: WebhookEventRow[] }>('/webhooks/events');
      return res.data.data;
    },
  });

  const base = window.location.origin;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Webhooks & Provider Callbacks</h1>
        <p className="text-xs text-muted-foreground">
          Signature-verified asynchronous ingestion for Meta WhatsApp and Amazon SES SNS notifications.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Meta WhatsApp Webhook URL</CardTitle>
            <CardDescription>Configure in Meta Developer App → WhatsApp → Configuration</CardDescription>
          </CardHeader>
          <CardContent>
            <code className="block rounded bg-muted p-2.5 text-xs font-mono break-all">
              {base}/api/v1/webhooks/meta/whatsapp
            </code>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Amazon SES / SNS Event Endpoint</CardTitle>
            <CardDescription>Configure as HTTPS subscription endpoint in AWS SNS Topic</CardDescription>
          </CardHeader>
          <CardContent>
            <code className="block rounded bg-muted p-2.5 text-xs font-mono break-all">
              {base}/api/v1/webhooks/ses/events
            </code>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Webhook Events</CardTitle>
          <CardDescription>Deduplicated raw provider callbacks persisted in PostgreSQL</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Provider</TableHead>
                <TableHead>Event Type</TableHead>
                <TableHead>Signature</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Received</TableHead>
                <TableHead>Error</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.length ? (
                data.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="text-xs font-medium">{ev.provider}</TableCell>
                    <TableCell className="text-xs font-mono">{ev.eventType}</TableCell>
                    <TableCell>
                      <Badge variant={ev.signatureValid ? 'success' : 'warning'}>
                        {ev.signatureValid ? 'VALID' : 'UNVERIFIED'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={ev.status === 'PROCESSED' ? 'success' : ev.status === 'FAILED' ? 'destructive' : 'secondary'}>
                        {ev.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(ev.receivedAt)}
                    </TableCell>
                    <TableCell className="text-xs text-destructive max-w-xs truncate">
                      {ev.errorMessage || '—'}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                    No webhook callbacks received yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
