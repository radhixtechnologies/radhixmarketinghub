import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, Inbox, MessageSquare, Plug, Plus } from 'lucide-react';
import { apiClient } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function WhatsAppOverviewPage() {
  const accountsQuery = useQuery({
    queryKey: ['whatsapp-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; name: string; connectionStatus: string; displayPhoneNumber: string | null }>;
      }>('/whatsapp/accounts');
      return res.data.data;
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['whatsapp-templates'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; status: string }> }>(
        '/whatsapp/templates',
      );
      return res.data.data;
    },
  });

  const campaignsQuery = useQuery({
    queryKey: ['whatsapp-campaigns'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; status: string }> }>(
        '/whatsapp/campaigns',
      );
      return res.data.data;
    },
  });

  const accounts = accountsQuery.data || [];
  const approvedTemplates = (templatesQuery.data || []).filter((t) => t.status === 'APPROVED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">WhatsApp Marketing</h1>
          <p className="text-xs text-muted-foreground">
            Official Meta WhatsApp Business Cloud API broadcasts, approved templates, and 24-hour inbox.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/whatsapp/inbox">
              <Inbox className="h-3.5 w-3.5" />
              Open Inbox
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/whatsapp/campaigns/new">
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
              <Plug className="h-4 w-4 text-primary" />
              Meta Cloud API
            </CardTitle>
            <CardDescription>Connected business phone lines</CardDescription>
          </CardHeader>
          <CardContent>
            {accounts.length ? (
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{accounts[0].displayPhoneNumber || accounts[0].name}</span>
                <Badge variant={accounts[0].connectionStatus === 'CONNECTED' ? 'success' : 'warning'}>
                  {accounts[0].connectionStatus}
                </Badge>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <Badge variant="warning">NOT CONFIGURED</Badge>
                <Button size="sm" variant="link" asChild>
                  <Link to="/whatsapp/accounts">Configure</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Approved Templates
            </CardTitle>
            <CardDescription>Synced from Meta Business Manager</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-2xl font-semibold tabular-nums">{approvedTemplates}</span>
            <Button size="sm" variant="outline" asChild>
              <Link to="/whatsapp/templates">Manage</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              WhatsApp Campaigns
            </CardTitle>
            <CardDescription>Total WhatsApp broadcasts</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-2xl font-semibold tabular-nums">
              {campaignsQuery.data?.length ?? 0}
            </span>
            <Button size="sm" variant="outline" asChild>
              <Link to="/whatsapp/campaigns">View All</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
