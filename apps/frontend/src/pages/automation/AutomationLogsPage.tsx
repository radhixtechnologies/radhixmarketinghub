import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface ExecutionLogRow {
  id: string;
  status: string;
  errorMessage: string | null;
  executedAt: string;
  rule: { name: string; trigger: string };
}

export function AutomationLogsPage() {
  const { data } = useQuery({
    queryKey: ['automation-logs'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ExecutionLogRow[] }>('/automation/logs');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Automation Execution Logs</h1>
        <p className="text-xs text-muted-foreground">
          Deduplicated automation executions and diagnostic outcomes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Rule Runs</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>Trigger</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Error</TableHead>
                <TableHead>Executed At</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.length ? (
                data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs font-medium">{row.rule.name}</TableCell>
                    <TableCell className="text-xs font-mono">{row.rule.trigger}</TableCell>
                    <TableCell>
                      <Badge variant={row.status === 'SUCCESS' ? 'success' : 'destructive'}>
                        {row.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-destructive">
                      {row.errorMessage || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(row.executedAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-xs text-muted-foreground py-8">
                    No automation executions recorded yet.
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
