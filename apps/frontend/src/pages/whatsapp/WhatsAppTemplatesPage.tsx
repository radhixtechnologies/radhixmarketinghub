import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { formatDateTime } from '@/utils/format';

interface TemplateItem {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  qualityScore: string | null;
  headerType: string | null;
  headerContent: string | null;
  bodyText: string;
  footerText: string | null;
  variablesCount: number;
  buttons?: Array<{ type: string; text: string; url?: string }> | null;
  lastSyncedAt: string | null;
}

export function WhatsAppTemplatesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [previewTpl, setPreviewTpl] = useState<TemplateItem | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['whatsapp-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>(
        '/whatsapp/accounts',
      );
      return res.data.data;
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['whatsapp-templates', selectedAccountId, statusFilter, search],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (selectedAccountId) params.set('accountId', selectedAccountId);
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);
      const res = await apiClient.get<{ data: TemplateItem[] }>(
        `/whatsapp/templates?${params.toString()}`,
      );
      return res.data.data;
    },
  });

  const syncMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const res = await apiClient.post<{ data: { syncedCount: number } }>(
        '/whatsapp/templates/sync',
        { accountId },
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      toast.success(`Synced ${data.syncedCount} template(s) from Meta`);
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-templates'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const activeAccountId = selectedAccountId || accountsQuery.data?.[0]?.id || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">WhatsApp Templates</h1>
          <p className="text-xs text-muted-foreground">
            Synchronize official Meta-approved message templates. Only APPROVED templates can be dispatched in campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Select
            className="w-full sm:w-52"
            value={activeAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
          >
            <option value="">Select Account...</option>
            {accountsQuery.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            className="w-full sm:w-auto"
            disabled={!activeAccountId || syncMutation.isPending}
            onClick={() => syncMutation.mutate(activeAccountId)}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            Sync from Meta
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          className="w-full sm:w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Approval Statuses</option>
          <option value="APPROVED">APPROVED</option>
          <option value="PENDING">PENDING</option>
          <option value="REJECTED">REJECTED</option>
        </Select>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 grid gap-3 sm:grid-cols-2">
          {templatesQuery.data?.length ? (
            templatesQuery.data.map((tpl) => (
              <Card
                key={tpl.id}
                className={`cursor-pointer card-hover ${
                  previewTpl?.id === tpl.id ? 'border-primary ring-1 ring-primary/20' : ''
                }`}
                onClick={() => setPreviewTpl(tpl)}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-sm font-mono">{tpl.name}</CardTitle>
                    <Badge
                      variant={
                        tpl.status === 'APPROVED'
                          ? 'success'
                          : tpl.status === 'REJECTED'
                            ? 'destructive'
                            : 'warning'
                      }
                    >
                      {tpl.status}
                    </Badge>
                  </div>
                  <CardDescription>
                    {tpl.category} · {tpl.language} · {tpl.variablesCount} variable(s)
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  <p className="line-clamp-3">{tpl.bodyText}</p>
                  <p className="mt-2 text-[10px]">Synced: {formatDateTime(tpl.lastSyncedAt)}</p>
                </CardContent>
              </Card>
            ))
          ) : (
            <Card className="sm:col-span-2">
              <CardContent className="py-10 text-center text-xs text-muted-foreground">
                No WhatsApp templates synced yet. Configure an account and click "Sync from Meta".
              </CardContent>
            </Card>
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Template Preview</CardTitle>
            <CardDescription>WhatsApp message bubble preview</CardDescription>
          </CardHeader>
          <CardContent>
            {previewTpl ? (
              <div className="rounded-lg border bg-emerald-500/5 p-4 space-y-2 text-xs">
                {previewTpl.headerType && (
                  <p className="font-semibold text-foreground">
                    [{previewTpl.headerType}] {previewTpl.headerContent || ''}
                  </p>
                )}
                <p className="whitespace-pre-wrap">{previewTpl.bodyText}</p>
                {previewTpl.footerText && (
                  <p className="text-[11px] text-muted-foreground">{previewTpl.footerText}</p>
                )}
                {previewTpl.buttons && previewTpl.buttons.length > 0 && (
                  <div className="pt-2 border-t space-y-1">
                    {previewTpl.buttons.map((b, i) => (
                      <div
                        key={i}
                        className="rounded border bg-background py-1.5 text-center font-medium text-primary"
                      >
                        {b.text} ({b.type})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                Click any template to inspect its full header, body, footer, and interactive buttons.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
