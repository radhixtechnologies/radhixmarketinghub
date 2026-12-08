import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { IndianRupee, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrencyInr, formatDateTime } from '@/utils/format';

interface CampaignDetail {
  id: string;
  name: string;
  description: string | null;
  channel: string;
  status: string;
  eligibleCount: number;
  excludedCount: number;
  estimatedCostInr: number;
  approvedAt: string | null;
  createdAt: string;
  createdBy: { firstName: string; lastName: string };
  approvedBy?: { firstName: string; lastName: string } | null;
  recipientStats: Record<string, number>;
  costs: Array<{
    id: string;
    category: string;
    description: string | null;
    totalInr: number;
    incurredAt: string;
  }>;
}

export function CampaignDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [costDesc, setCostDesc] = useState('');
  const [costTotal, setCostTotal] = useState('');

  const detailQuery = useQuery({
    queryKey: ['campaign-detail', id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: CampaignDetail }>(`/campaigns/${id}`);
      return res.data.data;
    },
    enabled: Boolean(id),
  });

  const recipientsQuery = useQuery({
    queryKey: ['campaign-recipients', id],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{
          id: string;
          destination: string;
          status: string;
          errorMessage: string | null;
          updatedAt: string;
          contact: { firstName: string; lastName: string | null };
        }>;
      }>(`/campaigns/${id}/recipients?limit=50`);
      return res.data.data;
    },
    enabled: Boolean(id),
  });

  const addCostMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/campaigns/${id}/costs`, {
        category: 'MESSAGING',
        description: costDesc || 'Provider messaging spend',
        totalInr: Number(costTotal),
      });
    },
    onSuccess: () => {
      setCostDesc('');
      setCostTotal('');
      toast.success('Campaign expenditure recorded');
      void queryClient.invalidateQueries({ queryKey: ['campaign-detail', id] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (detailQuery.isLoading || !detailQuery.data) {
    return <Skeleton className="h-96 w-full" />;
  }

  const c = detailQuery.data;
  const totalActualSpend = c.costs.reduce((sum, item) => sum + item.totalInr, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{c.name}</h1>
          <p className="text-xs text-muted-foreground">
            {c.channel} · Owner: {c.createdBy.firstName} {c.createdBy.lastName} · Created{' '}
            {formatDateTime(c.createdAt)}
          </p>
        </div>
        <Badge variant="outline">{c.status}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Eligible Recipients</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{c.eligibleCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Delivered / Read</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-600">
              {(c.recipientStats.DELIVERED || 0) + (c.recipientStats.READ || 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Failed / Bounced</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-destructive">
              {(c.recipientStats.FAILED || 0) + (c.recipientStats.BOUNCED || 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Actual Spend (Est. {formatCurrencyInr(c.estimatedCostInr)})</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {formatCurrencyInr(totalActualSpend)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-primary" />
              Campaign Expenditure
            </CardTitle>
            <CardDescription>Record real billing expenditure for this campaign.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Description</Label>
              <Input
                placeholder="Meta marketing conversation fees"
                value={costDesc}
                onChange={(e) => setCostDesc(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Amount (INR)</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="850.00"
                value={costTotal}
                onChange={(e) => setCostTotal(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              disabled={!costTotal || addCostMutation.isPending}
              onClick={() => addCostMutation.mutate()}
            >
              <Plus className="h-3.5 w-3.5" />
              Record Expense
            </Button>

            <div className="space-y-1.5 pt-2 border-t">
              {c.costs.map((cost) => (
                <div key={cost.id} className="flex justify-between">
                  <span className="text-muted-foreground">{cost.description || cost.category}</span>
                  <span className="font-semibold">{formatCurrencyInr(cost.totalInr)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recipient Delivery Report</CardTitle>
            <CardDescription>Per-contact delivery status and error telemetry</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contact</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipientsQuery.data?.length ? (
                  recipientsQuery.data.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-xs font-medium">
                        {r.contact.firstName} {r.contact.lastName || ''}
                      </TableCell>
                      <TableCell className="text-xs font-mono">{r.destination}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{r.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.errorMessage || 'OK'}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-6">
                      No recipients queued yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
