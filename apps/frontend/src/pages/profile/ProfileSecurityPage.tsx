import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Laptop, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ChangePasswordInput,
  TwoFactorCodeInput,
  changePasswordSchema,
  twoFactorCodeSchema,
} from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuthStore } from '@/stores/authStore';
import { formatDateTime } from '@/utils/format';

interface SessionRow {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastUsedAt: string;
  expiresAt: string;
}

interface LoginHistoryRow {
  id: string;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export function ProfileSecurityPage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logoutLocal = useAuthStore((s) => s.logoutLocal);
  const queryClient = useQueryClient();

  const [qrSetup, setQrSetup] = useState<{
    qrCodeDataUrl: string;
    manualKey: string;
  } | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: SessionRow[] }>('/auth/sessions');
      return res.data.data;
    },
  });

  const loginHistoryQuery = useQuery({
    queryKey: ['auth-login-history'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: LoginHistoryRow[] }>('/auth/login-history');
      return res.data.data;
    },
  });

  const passwordForm = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
  });

  const twoFactorForm = useForm<TwoFactorCodeInput>({
    resolver: zodResolver(twoFactorCodeSchema),
  });

  const changePasswordSubmit = async (values: ChangePasswordInput) => {
    try {
      await apiClient.post('/auth/change-password', values);
      toast.success('Password changed. Please sign in again.');
      logoutLocal();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const setupTwoFactorMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{
        data: { qrCodeDataUrl: string; manualKey: string };
      }>('/auth/2fa/setup');
      return res.data.data;
    },
    onSuccess: (data) => setQrSetup(data),
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const toggleTwoFactorSubmit = async (values: TwoFactorCodeInput) => {
    try {
      if (user?.twoFactorEnabled) {
        await apiClient.post('/auth/2fa/disable', values);
        if (user) setUser({ ...user, twoFactorEnabled: false });
        toast.success('Two-factor authentication disabled');
      } else {
        await apiClient.post('/auth/2fa/enable', values);
        if (user) setUser({ ...user, twoFactorEnabled: true });
        setQrSetup(null);
        toast.success('Two-factor authentication enabled');
      }
      twoFactorForm.reset();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const revokeSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await apiClient.delete(`/auth/sessions/${sessionId}`);
    },
    onSuccess: () => {
      toast.success('Session revoked');
      void queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Profile & Security</h1>
        <p className="text-xs text-muted-foreground">
          Manage your Radhix Technologies account credentials, 2FA, and active sessions.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Change Password
            </CardTitle>
            <CardDescription>
              Changing your password revokes all active sessions across devices.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={passwordForm.handleSubmit(changePasswordSubmit)}
              className="space-y-3"
            >
              <div className="space-y-1">
                <Label htmlFor="currentPassword">Current Password</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  {...passwordForm.register('currentPassword')}
                />
                {passwordForm.formState.errors.currentPassword && (
                  <p className="text-xs text-destructive">
                    {passwordForm.formState.errors.currentPassword.message}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="newPassword">New Password</Label>
                <Input
                  id="newPassword"
                  type="password"
                  {...passwordForm.register('newPassword')}
                />
                {passwordForm.formState.errors.newPassword && (
                  <p className="text-xs text-destructive">
                    {passwordForm.formState.errors.newPassword.message}
                  </p>
                )}
              </div>
              <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
                {passwordForm.formState.isSubmitting ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                {user?.twoFactorEnabled ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ShieldOff className="h-4 w-4 text-muted-foreground" />
                )}
                Two-Factor Authentication (TOTP)
              </CardTitle>
              <Badge variant={user?.twoFactorEnabled ? 'success' : 'secondary'}>
                {user?.twoFactorEnabled ? 'ENABLED' : 'DISABLED'}
              </Badge>
            </div>
            <CardDescription>
              Protect your account with Google Authenticator, Authy, or 1Password.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!user?.twoFactorEnabled && !qrSetup && (
              <Button
                variant="outline"
                onClick={() => setupTwoFactorMutation.mutate()}
                disabled={setupTwoFactorMutation.isPending}
              >
                Generate Authenticator QR Code
              </Button>
            )}

            {qrSetup && !user?.twoFactorEnabled && (
              <div className="space-y-3 rounded-md border p-3">
                <img
                  src={qrSetup.qrCodeDataUrl}
                  alt="2FA QR Code"
                  className="h-40 w-40 rounded border bg-white p-1"
                />
                <p className="text-xs text-muted-foreground">
                  Manual setup key: <code className="font-mono">{qrSetup.manualKey}</code>
                </p>
              </div>
            )}

            {(qrSetup || user?.twoFactorEnabled) && (
              <form
                onSubmit={twoFactorForm.handleSubmit(toggleTwoFactorSubmit)}
                className="flex items-end gap-2"
              >
                <div className="flex-1 space-y-1">
                  <Label htmlFor="code">6-Digit Verification Code</Label>
                  <Input
                    id="code"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    {...twoFactorForm.register('code')}
                  />
                </div>
                <Button
                  type="submit"
                  variant={user?.twoFactorEnabled ? 'destructive' : 'default'}
                >
                  {user?.twoFactorEnabled ? 'Disable 2FA' : 'Verify & Enable'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-primary" />
            Active Sessions
          </CardTitle>
          <CardDescription>
            HTTP-only refresh sessions currently active for your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>IP Address</TableHead>
                <TableHead>Client / User Agent</TableHead>
                <TableHead>Last Used</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessionsQuery.data?.length ? (
                sessionsQuery.data.map((session) => (
                  <TableRow key={session.id}>
                    <TableCell className="font-mono text-xs">
                      {session.ipAddress || 'unknown'}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {session.userAgent || 'Browser session'}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(session.lastUsedAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(session.expiresAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => revokeSessionMutation.mutate(session.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-xs text-muted-foreground">
                    No active sessions found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Login History</CardTitle>
          <CardDescription>Audit of recent sign-in attempts for your account.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Timestamp</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loginHistoryQuery.data?.length ? (
                loginHistoryQuery.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Badge variant={row.success ? 'success' : 'destructive'}>
                        {row.success ? 'SUCCESS' : 'FAILED'}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {row.ipAddress || 'unknown'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.failureReason || 'Authenticated'}
                    </TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(row.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-xs text-muted-foreground">
                    No login records available yet.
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
