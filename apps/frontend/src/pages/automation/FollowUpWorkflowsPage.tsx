import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface FollowUpRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  dueAt: string;
  contact: { id: string; firstName: string; lastName: string | null; phone: string | null };
  assignedTo?: { firstName: string; lastName: string } | null;
}

export function FollowUpWorkflowsPage() {
  const queryClient = useQueryClient();

  const tasksQuery = useQuery({
    queryKey: ['automation-follow-ups'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: FollowUpRow[] }>('/automation/follow-ups');
      return res.data.data;
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (taskId: string) => {
      await apiClient.patch(`/contacts/follow-ups/${taskId}`, { status: 'COMPLETED' });
    },
    onSuccess: () => {
      toast.success('Follow-up completed');
      void queryClient.invalidateQueries({ queryKey: ['automation-follow-ups'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Follow-up Workflows</h1>
        <p className="text-xs text-muted-foreground">
          Scheduled manual and automation-generated follow-up tasks across Sales & Marketing.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            Assigned Follow-up Tasks
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Assignee</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due At</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasksQuery.data?.length ? (
                tasksQuery.data.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="text-xs font-medium">{t.title}</TableCell>
                    <TableCell className="text-xs">
                      <Link
                        to={`/contacts/${t.contact.id}`}
                        className="text-primary hover:underline"
                      >
                        {t.contact.firstName} {t.contact.lastName || ''}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {t.assignedTo
                        ? `${t.assignedTo.firstName} ${t.assignedTo.lastName}`
                        : 'Unassigned'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{t.priority}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{formatDateTime(t.dueAt)}</TableCell>
                    <TableCell>
                      <Badge variant={t.status === 'COMPLETED' ? 'success' : 'secondary'}>
                        {t.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {t.status !== 'COMPLETED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => completeMutation.mutate(t.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-8">
                    No follow-up tasks scheduled yet.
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
