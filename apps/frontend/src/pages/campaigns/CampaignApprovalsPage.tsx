import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/utils/format';

interface ApprovalRow {
  id: string;
  decision: string;
  requestNotes: string | null;
  reviewNotes: string | null;
  requestedAt: string;
  reviewedAt: string | null;
  campaign: {
    id: string;
    name: string;
    channel: string;
    eligibleCount: number;
    subject: string | null;
  };
  requestedBy: { firstName: string; lastName: string };
}

export function CampaignApprovalsPage() {
  const queryClient = useQueryClient();
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const approvalsQuery = useQuery({
    queryKey: ['campaign-approvals'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ApprovalRow[] }>('/approvals');
      return res.data.data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) => {
      await apiClient.post(`/approvals/${id}/${decision}`, {
        reviewNotes: notesById[id] || '',
      });
    },
    onSuccess: (_d, vars) => {
      toast.success(`Campaign ${vars.decision}d`);
      void queryClient.invalidateQueries({ queryKey: ['campaign-approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Campaign Approvals</h1>
        <p className="text-xs text-muted-foreground">
          Review content, audience counts, and compliance before approving campaigns for dispatch.
        </p>
      </div>

      <div className="space-y-4">
        {approvalsQuery.data?.length ? (
          approvalsQuery.data.map((item) => (
            <Card key={item.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{item.campaign.name}</CardTitle>
                    <CardDescription>
                      {item.campaign.channel} · {item.campaign.eligibleCount} recipients · Requested by{' '}
                      {item.requestedBy.firstName} {item.requestedBy.lastName} on{' '}
                      {formatDateTime(item.requestedAt)}
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      item.decision === 'APPROVED'
                        ? 'success'
                        : item.decision === 'REJECTED'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {item.decision}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {item.decision === 'PENDING' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="flex-1 min-w-[200px]"
                      placeholder="Optional approval note or required rejection reason..."
                      value={notesById[item.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                    />
                    <Button
                      size="sm"
                      onClick={() => reviewMutation.mutate({ id: item.id, decision: 'approve' })}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => reviewMutation.mutate({ id: item.id, decision: 'reject' })}
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    Review note: {item.reviewNotes || '—'} · Reviewed at{' '}
                    {formatDateTime(item.reviewedAt)}
                  </p>
                )}
              </CardContent>
            </Card>
          ))
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-xs text-muted-foreground">
              No campaign approval requests found.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
