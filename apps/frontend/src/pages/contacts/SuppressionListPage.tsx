import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface SuppressionItem {
  id: string;
  channel: 'WHATSAPP' | 'EMAIL';
  identifier: string;
  reason: string;
  source: string;
  suppressedAt: string;
  contact?: { firstName: string; lastName: string | null } | null;
}

export function SuppressionListPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [channel, setChannel] = useState<'EMAIL' | 'WHATSAPP'>('EMAIL');
  const [identifier, setIdentifier] = useState('');
  const [reason, setReason] = useState<'MANUAL' | 'UNSUBSCRIBED' | 'HARD_BOUNCE' | 'COMPLAINT' | 'OPT_OUT'>('MANUAL');
  const [notes, setNotes] = useState('');

  const listQuery = useQuery({
    queryKey: ['suppression-list', search, channelFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (channelFilter) params.set('channel', channelFilter);
      const res = await apiClient.get<{ data: SuppressionItem[] }>(
        `/contacts/suppression?${params.toString()}`,
      );
      return res.data.data;
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/contacts/suppression', {
        channel,
        identifier,
        reason,
        notes,
      });
    },
    onSuccess: () => {
      setIdentifier('');
      setNotes('');
      toast.success('Identifier added to suppression list');
      void queryClient.invalidateQueries({ queryKey: ['suppression-list'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Suppression List</h1>
        <p className="text-xs text-muted-foreground">
          Channel-specific blocks for unsubscribes, hard bounces, complaints, and opt-outs.
        </p>
      </div>

      <Alert variant="warning">
        <Ban className="h-4 w-4" />
        <AlertDescription>
          Suppressed contacts are blocked at both campaign audience calculation and BullMQ worker dispatch time and are never automatically reactivated.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Add Manual Suppression</CardTitle>
          <CardDescription>Immediately suppress an email address or phone number on a specific channel.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <div className="space-y-1">
            <Label>Channel</Label>
            <Select
              value={channel}
              onChange={(e) => setChannel(e.target.value as 'EMAIL' | 'WHATSAPP')}
            >
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Email or Phone</Label>
            <Input
              placeholder={channel === 'EMAIL' ? 'user@domain.com' : '+919876543210'}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Reason</Label>
            <Select
              value={reason}
              onChange={(e) =>
                setReason(
                  e.target.value as
                    | 'MANUAL'
                    | 'UNSUBSCRIBED'
                    | 'HARD_BOUNCE'
                    | 'COMPLAINT'
                    | 'OPT_OUT',
                )
              }
            >
              <option value="MANUAL">Manual Block</option>
              <option value="UNSUBSCRIBED">Unsubscribed</option>
              <option value="HARD_BOUNCE">Hard Bounce</option>
              <option value="COMPLAINT">Complaint</option>
              <option value="OPT_OUT">WhatsApp Opt-Out</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Input
              placeholder="Optional reason"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <Button
            disabled={!identifier.trim() || addMutation.isPending}
            onClick={() => addMutation.mutate()}
          >
            <Plus className="h-3.5 w-3.5" />
            Suppress
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <CardTitle>Active Suppression Entries</CardTitle>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Select
              className="w-full sm:w-36"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
            >
              <option value="">All Channels</option>
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
            </Select>
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search identifier..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Channel</TableHead>
                <TableHead>Identifier</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Suppressed At</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listQuery.data?.length ? (
                listQuery.data.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <Badge variant="outline">{entry.channel}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{entry.identifier}</TableCell>
                    <TableCell className="text-xs">
                      {entry.contact
                        ? `${entry.contact.firstName} ${entry.contact.lastName || ''}`
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="destructive">{entry.reason}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{entry.source}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(entry.suppressedAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-6">
                    No active suppression records.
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
