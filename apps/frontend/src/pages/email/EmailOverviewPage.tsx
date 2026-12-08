import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileCode, Mail, Palette, Plus, Server } from 'lucide-react';
import { apiClient } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function EmailOverviewPage() {
  const accountsQuery = useQuery({
    queryKey: ['email-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; senderEmail: string; connectionStatus: string; productionAccess: boolean }>;
      }>('/email/accounts');
      return res.data.data;
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['email-templates'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string }> }>('/email/templates');
      return res.data.data;
    },
  });

  const campaignsQuery = useQuery({
    queryKey: ['email-campaigns'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string }> }>('/email/campaigns');
      return res.data.data;
    },
  });

  const accounts = accountsQuery.data || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Email Marketing (Amazon SES v2)</h1>
          <p className="text-xs text-muted-foreground">
            Privacy-safe individual queue delivery, drag-and-drop email builder, and SNS event tracking.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/email/builder">
              <Palette className="h-3.5 w-3.5" />
              Email Builder
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/email/campaigns/new">
              <Plus className="h-3.5 w-3.5" />
              Create Campaign
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              SES Connection
            </CardTitle>
            <CardDescription>Verified sender identity & mode</CardDescription>
          </CardHeader>
          <CardContent>
            {accounts.length ? (
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium truncate">{accounts[0].senderEmail}</span>
                <Badge variant={accounts[0].connectionStatus === 'CONNECTED' ? 'success' : 'warning'}>
                  {accounts[0].connectionStatus}
                </Badge>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <Badge variant="warning">NOT CONFIGURED</Badge>
                <Button size="sm" variant="link" asChild>
                  <Link to="/email/ses">Configure</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileCode className="h-4 w-4 text-primary" />
              Email Templates
            </CardTitle>
            <CardDescription>Ready-made & custom templates</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-2xl font-semibold tabular-nums">
              {templatesQuery.data?.length ?? 0}
            </span>
            <Button size="sm" variant="outline" asChild>
              <Link to="/email/templates">Browse</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              Email Campaigns
            </CardTitle>
            <CardDescription>Total SES broadcasts created</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-2xl font-semibold tabular-nums">
              {campaignsQuery.data?.length ?? 0}
            </span>
            <Button size="sm" variant="outline" asChild>
              <Link to="/email/campaigns">View All</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
