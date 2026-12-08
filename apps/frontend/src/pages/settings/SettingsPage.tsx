import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  UpdateBackupSettingsInput,
  UpdateGeneralSettingsInput,
  UpdateSecuritySettingsInput,
  UpdateSendingLimitsInput,
  updateBackupSettingsSchema,
  updateGeneralSettingsSchema,
  updateSecuritySettingsSchema,
  updateSendingLimitsSchema,
} from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface SystemSettingsData {
  companyName: string;
  applicationName: string;
  tagline: string;
  timezone: string;
  currency: string;
  defaultSenderName: string;
  defaultSenderEmail: string | null;
  campaignApprovalRequired: boolean;
  monthlyCombinedTarget: number;
  whatsappMonthlyTarget: number;
  emailMonthlyTarget: number;
  monthlyBudgetInr: number;
  whatsappDailyLimit: number;
  emailDailyLimit: number;
  warningThresholdPercent: number;
  enableLiveDispatch: boolean;
  sessionTimeoutMinutes: number;
  refreshSessionDays: number;
  requireTwoFactorAdmins: boolean;
  maxFailedLoginAttempts: number;
  lockoutDurationMinutes: number;
  webhookRetentionDays: number;
  auditRetentionDays: number;
  autoBackupEnabled: boolean;
  backupFrequencyCron: string;
  backupRetentionCount: number;
  backupStoragePath: string;
}

interface NotificationPreferenceRow {
  type: string;
  inApp: boolean;
  email: boolean;
}

function routeToTab(pathname: string): string {
  if (pathname.endsWith('/limits')) return 'limits';
  if (pathname.endsWith('/security')) return 'security';
  if (pathname.endsWith('/notifications')) return 'notifications';
  if (pathname.endsWith('/backup')) return 'backup';
  return 'general';
}

export function SettingsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeTab = routeToTab(location.pathname);

  const settingsQuery = useQuery({
    queryKey: ['system-settings'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: SystemSettingsData }>('/settings');
      return res.data.data;
    },
  });

  const notifPrefsQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: NotificationPreferenceRow[] }>(
        '/notifications/preferences',
      );
      return res.data.data;
    },
  });

  const generalForm = useForm<UpdateGeneralSettingsInput>({
    resolver: zodResolver(updateGeneralSettingsSchema),
  });
  const limitsForm = useForm<UpdateSendingLimitsInput>({
    resolver: zodResolver(updateSendingLimitsSchema),
  });
  const securityForm = useForm<UpdateSecuritySettingsInput>({
    resolver: zodResolver(updateSecuritySettingsSchema),
  });
  const backupForm = useForm<UpdateBackupSettingsInput>({
    resolver: zodResolver(updateBackupSettingsSchema),
  });

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    generalForm.reset({
      companyName: s.companyName,
      applicationName: s.applicationName,
      tagline: s.tagline,
      timezone: s.timezone,
      currency: s.currency,
      defaultSenderName: s.defaultSenderName,
      defaultSenderEmail: s.defaultSenderEmail || '',
      campaignApprovalRequired: s.campaignApprovalRequired,
    });
    limitsForm.reset({
      monthlyCombinedTarget: s.monthlyCombinedTarget,
      whatsappMonthlyTarget: s.whatsappMonthlyTarget,
      emailMonthlyTarget: s.emailMonthlyTarget,
      monthlyBudgetInr: s.monthlyBudgetInr,
      whatsappDailyLimit: s.whatsappDailyLimit,
      emailDailyLimit: s.emailDailyLimit,
      warningThresholdPercent: s.warningThresholdPercent,
      enableLiveDispatch: s.enableLiveDispatch,
    });
    securityForm.reset({
      sessionTimeoutMinutes: s.sessionTimeoutMinutes,
      refreshSessionDays: s.refreshSessionDays,
      requireTwoFactorForAdmins: s.requireTwoFactorAdmins,
      maxFailedLoginAttempts: s.maxFailedLoginAttempts,
      lockoutDurationMinutes: s.lockoutDurationMinutes,
      webhookRetentionDays: s.webhookRetentionDays,
      auditRetentionDays: s.auditRetentionDays,
    });
    backupForm.reset({
      autoBackupEnabled: s.autoBackupEnabled,
      backupFrequencyCron: s.backupFrequencyCron,
      backupRetentionCount: s.backupRetentionCount,
      backupStoragePath: s.backupStoragePath,
    });
  }, [settingsQuery.data, generalForm, limitsForm, securityForm, backupForm]);

  const saveGeneral = async (values: UpdateGeneralSettingsInput) => {
    try {
      await apiClient.put('/settings/general', values);
      toast.success('General settings saved');
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const saveLimits = async (values: UpdateSendingLimitsInput) => {
    try {
      await apiClient.put('/settings/limits', values);
      toast.success('Sending limits updated');
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const saveSecurity = async (values: UpdateSecuritySettingsInput) => {
    try {
      await apiClient.put('/settings/security', values);
      toast.success('Security policies updated');
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const saveBackup = async (values: UpdateBackupSettingsInput) => {
    try {
      await apiClient.put('/settings/backup', values);
      toast.success('Backup configuration saved');
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const updateNotifMutation = useMutation({
    mutationFn: async (preferences: NotificationPreferenceRow[]) => {
      await apiClient.put('/notifications/preferences', { preferences });
    },
    onSuccess: () => {
      toast.success('Notification preferences updated');
      void queryClient.invalidateQueries({ queryKey: ['notification-preferences'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (settingsQuery.isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Platform Settings</h1>
        <p className="text-xs text-muted-foreground">
          Configure Radhix Marketing Hub workspace defaults, sending quotas, security policies, and backups.
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          const map: Record<string, string> = {
            general: '/settings',
            limits: '/settings/limits',
            security: '/settings/security',
            notifications: '/settings/notifications',
            backup: '/settings/backup',
          };
          navigate(map[val] || '/settings');
        }}
      >
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="limits">Sending Limits</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="backup">Backup Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <Card>
            <CardHeader>
              <CardTitle>General Organization Settings</CardTitle>
              <CardDescription>Radhix Technologies workspace identity, timezone, and approval policy.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={generalForm.handleSubmit(saveGeneral)} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Company Name</Label>
                  <Input {...generalForm.register('companyName')} />
                </div>
                <div className="space-y-1">
                  <Label>Application Name</Label>
                  <Input {...generalForm.register('applicationName')} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Tagline</Label>
                  <Input {...generalForm.register('tagline')} />
                </div>
                <div className="space-y-1">
                  <Label>Default Timezone</Label>
                  <Input {...generalForm.register('timezone')} />
                </div>
                <div className="space-y-1">
                  <Label>Currency</Label>
                  <Input {...generalForm.register('currency')} />
                </div>
                <div className="space-y-1">
                  <Label>Default Sender Name</Label>
                  <Input {...generalForm.register('defaultSenderName')} />
                </div>
                <div className="space-y-1">
                  <Label>Default Sender Email</Label>
                  <Input type="email" placeholder="marketing@radhix.com" {...generalForm.register('defaultSenderEmail')} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
                  <div>
                    <p className="text-sm font-medium">Require Campaign Approval</p>
                    <p className="text-xs text-muted-foreground">
                      Campaigns require Super Admin approval before queuing or scheduling.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(generalForm.watch('campaignApprovalRequired'))}
                    onCheckedChange={(v) => generalForm.setValue('campaignApprovalRequired', v)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={generalForm.formState.isSubmitting}>
                    Save General Settings
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="limits">
          <Card>
            <CardHeader>
              <CardTitle>Sending Targets & Budget Controls</CardTitle>
              <CardDescription>
                Planning targets and daily safety rate limits (initial target: 20,000 combined sends/month).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={limitsForm.handleSubmit(saveLimits)} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Monthly Combined Sending Target</Label>
                  <Input type="number" {...limitsForm.register('monthlyCombinedTarget')} />
                </div>
                <div className="space-y-1">
                  <Label>Monthly Budget (INR)</Label>
                  <Input type="number" step="0.01" {...limitsForm.register('monthlyBudgetInr')} />
                </div>
                <div className="space-y-1">
                  <Label>WhatsApp Monthly Target</Label>
                  <Input type="number" {...limitsForm.register('whatsappMonthlyTarget')} />
                </div>
                <div className="space-y-1">
                  <Label>Email Monthly Target</Label>
                  <Input type="number" {...limitsForm.register('emailMonthlyTarget')} />
                </div>
                <div className="space-y-1">
                  <Label>WhatsApp Daily Limit</Label>
                  <Input type="number" {...limitsForm.register('whatsappDailyLimit')} />
                </div>
                <div className="space-y-1">
                  <Label>Email Daily Limit</Label>
                  <Input type="number" {...limitsForm.register('emailDailyLimit')} />
                </div>
                <div className="space-y-1">
                  <Label>Admin Warning Threshold (%)</Label>
                  <Input type="number" {...limitsForm.register('warningThresholdPercent')} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <p className="text-sm font-medium">Live Provider Dispatch</p>
                    <p className="text-xs text-muted-foreground">
                      When disabled, outbound workers stay in safe test/sandbox mode.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(limitsForm.watch('enableLiveDispatch'))}
                    onCheckedChange={(v) => limitsForm.setValue('enableLiveDispatch', v)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={limitsForm.formState.isSubmitting}>
                    Save Sending Limits
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <CardTitle>Security & Retention Policies</CardTitle>
              <CardDescription>Configure session TTLs, lockout thresholds, and log retention windows.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={securityForm.handleSubmit(saveSecurity)} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Access Session Timeout (minutes)</Label>
                  <Input type="number" {...securityForm.register('sessionTimeoutMinutes')} />
                </div>
                <div className="space-y-1">
                  <Label>Refresh Session Lifetime (days)</Label>
                  <Input type="number" {...securityForm.register('refreshSessionDays')} />
                </div>
                <div className="space-y-1">
                  <Label>Max Failed Login Attempts</Label>
                  <Input type="number" {...securityForm.register('maxFailedLoginAttempts')} />
                </div>
                <div className="space-y-1">
                  <Label>Account Lockout Duration (minutes)</Label>
                  <Input type="number" {...securityForm.register('lockoutDurationMinutes')} />
                </div>
                <div className="space-y-1">
                  <Label>Webhook Payload Retention (days)</Label>
                  <Input type="number" {...securityForm.register('webhookRetentionDays')} />
                </div>
                <div className="space-y-1">
                  <Label>Audit Log Retention (days)</Label>
                  <Input type="number" {...securityForm.register('auditRetentionDays')} />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
                  <div>
                    <p className="text-sm font-medium">Require 2FA Policy Flag for Admins</p>
                    <p className="text-xs text-muted-foreground">
                      Marks two-factor authentication as mandatory under internal compliance policy.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(securityForm.watch('requireTwoFactorForAdmins'))}
                    onCheckedChange={(v) => securityForm.setValue('requireTwoFactorForAdmins', v)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={securityForm.formState.isSubmitting}>
                    Save Security Policies
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Choose which operational alerts appear in your real-time notification feed.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {notifPrefsQuery.data?.map((pref, index) => (
                <div
                  key={pref.type}
                  className="flex items-center justify-between rounded-md border p-3 text-xs"
                >
                  <span className="font-medium">{pref.type.replace(/_/g, ' ')}</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2">
                      <span>In-App</span>
                      <Switch
                        checked={pref.inApp}
                        onCheckedChange={(checked) => {
                          const next = [...(notifPrefsQuery.data || [])];
                          next[index] = { ...pref, inApp: checked };
                          updateNotifMutation.mutate(next);
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="backup">
          <Card>
            <CardHeader>
              <CardTitle>Database Backup Configuration</CardTitle>
              <CardDescription>Automated PostgreSQL pg_dump schedule and retention configuration.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={backupForm.handleSubmit(saveBackup)} className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
                  <div>
                    <p className="text-sm font-medium">Enable Automated Backups</p>
                    <p className="text-xs text-muted-foreground">Schedule daily encrypted database snapshots via infrastructure cron.</p>
                  </div>
                  <Switch
                    checked={Boolean(backupForm.watch('autoBackupEnabled'))}
                    onCheckedChange={(v) => backupForm.setValue('autoBackupEnabled', v)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Backup Cron Expression</Label>
                  <Input {...backupForm.register('backupFrequencyCron')} />
                </div>
                <div className="space-y-1">
                  <Label>Retain Snapshots Count</Label>
                  <Input type="number" {...backupForm.register('backupRetentionCount')} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Backup Storage Directory</Label>
                  <Input {...backupForm.register('backupStoragePath')} />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={backupForm.formState.isSubmitting}>
                    Save Backup Settings
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
