import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface ScheduledRow {
  id: string;
  scheduledFor: string;
  timezone: string;
  status: string;
  executedAt: string | null;
  campaign: {
    id: string;
    name: string;
    channel: string;
    eligibleCount: number;
  };
}

export function ScheduledCampaignsPage() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newTime, setNewTime] = useState('');

  const listQuery = useQuery({
    queryKey: ['scheduled-campaigns'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ScheduledRow[] }>('/scheduled-campaigns');
      return res.data.data;
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/scheduled-campaigns/${id}/cancel`);
    },
    onSuccess: () => {
      toast.success('Scheduled run cancelled');
      void queryClient.invalidateQueries({ queryKey: ['scheduled-campaigns'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const rescheduleMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.patch(`/scheduled-campaigns/${id}`, {
        scheduledFor: new Date(newTime).toISOString(),
        timezone: 'Asia/Kolkata',
      });
    },
    onSuccess: () => {
      toast.success('Campaign rescheduled');
      setEditingId(null);
      setNewTime('');
      void queryClient.invalidateQueries({ queryKey: ['scheduled-campaigns'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Scheduled Campaigns</h1>
        <p className="text-xs text-muted-foreground">
          Database-backed BullMQ delayed jobs (default timezone: Asia/Kolkata) surviving restarts.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            Campaign Schedule Queue
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Scheduled For</TableHead>
                <TableHead>Timezone</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listQuery.data?.length ? (
                listQuery.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs font-medium">{row.campaign.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{row.campaign.channel}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {editingId === row.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="datetime-local"
                            value={newTime}
                            onChange={(e) => setNewTime(e.target.value)}
                            className="rounded border px-2 py-1 text-xs"
                          />
                          <Button
                            size="sm"
                            disabled={!newTime}
                            onClick={() => rescheduleMutation.mutate(row.id)}
                          >
                            Save
                          </Button>
                        </div>
                      ) : (
                        formatDateTime(row.scheduledFor)
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.timezone}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.status === 'EXECUTED'
                            ? 'success'
                            : row.status === 'CANCELLED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-1">
                      {row.status === 'SCHEDULED' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingId(row.id)}
                          >
                            Reschedule
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelMutation.mutate(row.id)}
                          >
                            <XCircle className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-xs text-muted-foreground py-8">
                    No scheduled campaigns queued yet.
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
