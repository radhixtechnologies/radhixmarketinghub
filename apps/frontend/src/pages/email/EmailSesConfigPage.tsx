import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Mail, RefreshCw, ShieldAlert, Unplug, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { UpsertEmailAccountInput, upsertEmailAccountSchema } from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { formatDateTime, formatNumber } from '@/utils/format';

interface EmailAccountItem {
  id: string;
  name: string;
  awsRegion: string;
  maskedAccessKey: string;
  senderEmail: string;
  senderName: string;
  replyToEmail: string | null;
  configurationSet: string | null;
  snsTopicArn: string | null;
  connectionStatus: string;
  productionAccess: boolean;
  domainVerified: boolean;
  identityVerified: boolean;
  max24HourSend: number | null;
  sentLast24Hours: number | null;
  maxSendRate: number | null;
  lastTestedAt: string | null;
  lastError: string | null;
  isActive: boolean;
  isDefault: boolean;
}

export function EmailSesConfigPage() {
  const queryClient = useQueryClient();
  const [testingId, setTestingId] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['email-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: EmailAccountItem[] }>('/email/accounts');
      return res.data.data;
    },
  });

  const form = useForm<UpsertEmailAccountInput>({
    resolver: zodResolver(upsertEmailAccountSchema),
    defaultValues: {
      name: 'Radhix Amazon SES',
      awsRegion: 'ap-south-1',
      awsAccessKeyId: '',
      awsSecretAccessKey: '',
      senderEmail: '',
      senderName: 'Radhix Technologies',
      replyToEmail: '',
      configurationSet: '',
      snsTopicArn: '',
      isDefault: true,
    },
  });

  const onSubmit = async (values: UpsertEmailAccountInput) => {
    try {
      await apiClient.post('/email/accounts', values);
      toast.success('Amazon SES credentials saved securely');
      form.setValue('awsAccessKeyId', '');
      form.setValue('awsSecretAccessKey', '');
      void queryClient.invalidateQueries({ queryKey: ['email-accounts'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const testMutation = useMutation({
    mutationFn: async (id: string) => {
      setTestingId(id);
      const res = await apiClient.post<{
        data: EmailAccountItem & {
          testResult: { connected: boolean; errorMessage?: string };
        };
      }>(`/email/accounts/${id}/test`);
      return res.data.data;
    },
    onSuccess: (data) => {
      if (data.testResult.connected) {
        toast.success(
          `Connected to SES (${data.productionAccess ? 'PRODUCTION' : 'SANDBOX'})`,
        );
      } else {
        toast.error(`SES test failed: ${data.testResult.errorMessage}`);
      }
      void queryClient.invalidateQueries({ queryKey: ['email-accounts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
    onSettled: () => setTestingId(null),
  });

  const suppressionMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/email/accounts/${id}/enable-suppression`);
    },
    onSuccess: () => {
      toast.success('Enabled Amazon SES account-level suppression for BOUNCE and COMPLAINT');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const disconnectMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.post(`/email/accounts/${id}/disconnect`);
    },
    onSuccess: () => {
      toast.success('SES account disconnected');
      void queryClient.invalidateQueries({ queryKey: ['email-accounts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const accounts = accountsQuery.data || [];
  const snsEndpoint = `${window.location.origin}/api/v1/webhooks/ses/events`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Amazon SES v2 Configuration</h1>
        <p className="text-xs text-muted-foreground">
          Backend-only encrypted AWS IAM credentials, SES Configuration Sets, domain DKIM/SPF status, and sending quotas.
        </p>
      </div>

      {accounts.length === 0 && (
        <Alert variant="warning">
          <Mail className="h-4 w-4" />
          <AlertTitle>Status: NOT CONFIGURED</AlertTitle>
          <AlertDescription>
            No Amazon SES sender account is configured yet. Enter your AWS IAM Access Key, Secret Key, Region, and Verified Sender Email below.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Configure Amazon SES Account</CardTitle>
            <CardDescription>
              SNS Event Endpoint: <code className="font-mono text-[11px]">{snsEndpoint}</code>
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
                  <Label>AWS Region *</Label>
                  <Input autoComplete="off" placeholder="ap-south-1" {...form.register('awsRegion')} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>AWS Access Key ID *</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    placeholder="AKIA..."
                    {...form.register('awsAccessKeyId')}
                  />
                </div>
                <div className="space-y-1">
                  <Label>AWS Secret Access Key *</Label>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    placeholder="Encrypted at rest"
                    {...form.register('awsSecretAccessKey')}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Verified Sender Email *</Label>
                  <Input autoComplete="off" type="email" placeholder="marketing@radhix.com" {...form.register('senderEmail')} />
                </div>
                <div className="space-y-1">
                  <Label>Sender Name *</Label>
                  <Input autoComplete="off" {...form.register('senderName')} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Reply-To Email</Label>
                  <Input autoComplete="off" type="email" placeholder="hello@radhix.com" {...form.register('replyToEmail')} />
                </div>
                <div className="space-y-1">
                  <Label>SES Configuration Set</Label>
                  <Input autoComplete="off" placeholder="radhix-tracking-set" {...form.register('configurationSet')} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>SNS Topic ARN (optional)</Label>
                <Input autoComplete="off" placeholder="arn:aws:sns:ap-south-1:..." {...form.register('snsTopicArn')} />
              </div>
              <div className="flex items-center justify-between rounded-md border p-2.5">
                <span className="text-xs font-medium">Set as Default Email Account</span>
                <Switch
                  checked={Boolean(form.watch('isDefault'))}
                  onCheckedChange={(v) => form.setValue('isDefault', v)}
                />
              </div>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving...' : 'Save SES Configuration'}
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
                      {acc.senderName} &lt;{acc.senderEmail}&gt; · {acc.awsRegion}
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
                    <span className="text-muted-foreground">Account Access</span>
                    <p className="font-semibold">
                      {acc.productionAccess ? 'PRODUCTION' : 'SANDBOX (Limited Quota)'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Domain / Identity Verified</span>
                    <p className="font-semibold">
                      {acc.domainVerified ? 'Domain Verified' : acc.identityVerified ? 'Email Verified' : 'Unverified'}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">24h Sending Quota</span>
                    <p className="font-mono">
                      {formatNumber(acc.sentLast24Hours || 0)} / {formatNumber(acc.max24HourSend || 0)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Max Send Rate</span>
                    <p className="font-mono">{acc.maxSendRate || 0} emails/sec</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">IAM Access Key</span>
                    <p className="font-mono">{acc.maskedAccessKey}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Last Tested</span>
                    <p>{formatDateTime(acc.lastTestedAt)}</p>
                  </div>
                </div>

                {acc.connectionStatus === 'CONNECTED' && !acc.productionAccess && (
                  <Alert variant="warning">
                    <ShieldAlert className="h-4 w-4" />
                    <AlertDescription>
                      AWS SES is currently in Sandbox mode. Request SES Production Access in AWS Console before running bulk 20,000-recipient campaigns.
                    </AlertDescription>
                  </Alert>
                )}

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
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => suppressionMutation.mutate(acc.id)}
                  >
                    Enable Bounce/Complaint Suppression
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
                      Verified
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
