import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plug, RefreshCw, Unplug, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { UpsertWhatsAppAccountInput, upsertWhatsAppAccountSchema } from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { formatDateTime } from '@/utils/format';

interface WhatsAppAccountItem {
  id: string;
  name: string;
  metaAppId: string | null;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  maskedAccessToken: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  graphApiVersion: string;
  hasWebhookVerifyToken: boolean;
  webhookStatus: string;
  connectionStatus: string;
  qualityRating: string | null;
  messagingLimitTier: string | null;
  lastTestedAt: string | null;
  lastError: string | null;
  isActive: boolean;
  isDefault: boolean;
}

export function WhatsAppAccountsPage() {
  const queryClient = useQueryClient();
  const [testingId, setTestingId] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['whatsapp-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: WhatsAppAccountItem[] }>('/whatsapp/accounts');
      return res.data.data;
    },
  });

  const form = useForm<UpsertWhatsAppAccountInput>({
    resolver: zodResolver(upsertWhatsAppAccountSchema),
    defaultValues: {
      name: 'Radhix Official WhatsApp',
      metaAppId: '',
      metaAppSecret: '',
      wabaId: '',
      phoneNumberId: '',
      accessToken: '',
      graphApiVersion: 'v21.0',
      webhookVerifyToken: '',
      isDefault: true,
    },
  });

  const onSubmit = async (values: UpsertWhatsAppAccountInput) => {
    try {
      await apiClient.post('/whatsapp/accounts', values);
      toast.success('WhatsApp Business Cloud API credentials saved securely');
      form.setValue('accessToken', '');
      form.setValue('metaAppSecret', '');
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const testMutation = useMutation({
    mutationFn: async (id: string) => {
      setTestingId(id);
      const res = await apiClient.post<{
        data: WhatsAppAccountItem & {
          testResult: { connected: boolean; errorMessage?: string };
        };
      }>(`/whatsapp/accounts/${id}/test`);
      return res.data.data;
    },
    onSuccess: (data) => {
      if (data.testResult.connected) {
        toast.success(`Connected to ${data.verifiedName || data.displayPhoneNumber}`);
      } else {
        toast.error(`Connection failed: ${data.testResult.errorMessage}`);
      }
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-accounts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
    onSettled: () => setTestingId(null),
  });

  const disconnectMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/whatsapp/accounts/${id}/disconnect`);
    },
    onSuccess: () => {
      toast.success('WhatsApp account disconnected');
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-accounts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const accounts = accountsQuery.data || [];
  const callbackUrl = `${window.location.origin}/api/v1/webhooks/meta/whatsapp`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Meta WhatsApp Business Cloud API
        </h1>
        <p className="text-xs text-muted-foreground">
          Configure official Meta Cloud API credentials. Access tokens & App Secrets are encrypted with AES-256-GCM at rest and never returned to the browser.
        </p>
      </div>

      {accounts.length === 0 && (
        <Alert variant="warning">
          <Plug className="h-4 w-4" />
          <AlertTitle>Status: NOT CONFIGURED</AlertTitle>
          <AlertDescription>
            No Meta WhatsApp Business account is configured yet. Enter your Meta WABA ID, Phone Number ID, and System User Access Token below, then run Test Connection.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Configure Meta Cloud API Account</CardTitle>
            <CardDescription>
              Webhook Callback URL: <code className="font-mono text-[11px]">{callbackUrl}</code>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(onSubmit)} autoComplete="off" className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Account Label *</Label>
                  <Input autoComplete="off" {...form.register('name')} />
                </div>
                <div className="space-y-1">
                  <Label>Graph API Version</Label>
                  <Input autoComplete="off" {...form.register('graphApiVersion')} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>WhatsApp Business Account ID (WABA) *</Label>
                  <Input autoComplete="off" placeholder="1029384756..." {...form.register('wabaId')} />
                </div>
                <div className="space-y-1">
                  <Label>Phone Number ID *</Label>
                  <Input autoComplete="off" placeholder="1092837465..." {...form.register('phoneNumberId')} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Meta App ID</Label>
                  <Input autoComplete="off" {...form.register('metaAppId')} />
                </div>
                <div className="space-y-1">
                  <Label>Meta App Secret</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    placeholder="Encrypted server-side"
                    {...form.register('metaAppSecret')}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Permanent System User Access Token *</Label>
                <Input
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  placeholder="EAAG..."
                  {...form.register('accessToken')}
                />
              </div>
              <div className="space-y-1">
                <Label>Webhook Verify Token</Label>
                <Input
                  autoComplete="off"
                  data-lpignore="true"
                  placeholder="Custom verify secret for Meta Hub"
                  {...form.register('webhookVerifyToken')}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border p-2.5">
                <span className="text-xs font-medium">Set as Default Sending Account</span>
                <Switch
                  checked={Boolean(form.watch('isDefault'))}
                  onCheckedChange={(v) => form.setValue('isDefault', v)}
                />
              </div>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving...' : 'Save Credentials Securely'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {accounts.map((acc) => (
            <Card key={acc.id}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle>{acc.name}</CardTitle>
                    <CardDescription>
                      Phone ID: {acc.phoneNumberId} · WABA: {acc.wabaId}
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      acc.connectionStatus === 'CONNECTED'
                        ? 'success'
                        : acc.connectionStatus === 'ERROR'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {acc.connectionStatus}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-md border p-3">
                  <div>
                    <span className="text-muted-foreground">Display Phone</span>
                    <p className="font-medium font-mono">
                      {acc.displayPhoneNumber || 'Not verified'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Verified Business Name</span>
                    <p className="font-medium">{acc.verifiedName || 'Not verified'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Quality / Tier</span>
                    <p className="font-medium">
                      {acc.qualityRating || '—'} / {acc.messagingLimitTier || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Webhook Status</span>
                    <p className="font-medium">{acc.webhookStatus}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Access Token</span>
                    <p className="font-mono">{acc.maskedAccessToken}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Last Tested</span>
                    <p>{formatDateTime(acc.lastTestedAt)}</p>
                  </div>
                </div>

                {acc.lastError && (
                  <Alert variant="destructive">
                    <XCircle className="h-4 w-4" />
                    <AlertDescription>{acc.lastError}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => testMutation.mutate(acc.id)}
                    disabled={testingId === acc.id}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${testingId === acc.id ? 'animate-spin' : ''}`} />
                    Test Connection
                  </Button>
                  {acc.isActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => disconnectMutation.mutate(acc.id)}
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      Disconnect
                    </Button>
                  )}
                  {acc.connectionStatus === 'CONNECTED' && (
                    <Badge variant="success" className="ml-auto">
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      API Verified
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
