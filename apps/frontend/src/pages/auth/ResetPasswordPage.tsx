import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { ResetPasswordInput, resetPasswordSchema } from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: params.get('token') || '', newPassword: '' },
  });

  const onSubmit = async (values: ResetPasswordInput) => {
    setErrorMsg(null);
    try {
      await apiClient.post('/auth/reset-password', values);
      toast.success('Password updated successfully');
      navigate('/login');
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center enterprise-grid-bg px-4 py-10">
      <Card className="w-full max-w-md border-border/80 bg-card/95 shadow-xl backdrop-blur-md animate-fade-up">
        <CardHeader>
          <CardTitle className="text-base">Set New Password</CardTitle>
          <CardDescription>
            Choose a strong password with uppercase, lowercase, number, and special character.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {errorMsg && (
              <Alert variant="destructive">
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="token">Reset Token</Label>
              <Input id="token" {...register('token')} />
              {errors.token && (
                <p className="text-xs text-destructive">{errors.token.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input id="newPassword" type="password" {...register('newPassword')} />
              {errors.newPassword && (
                <p className="text-xs text-destructive">{errors.newPassword.message}</p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Resetting...' : 'Reset Password'}
            </Button>
            <div className="text-center">
              <Link to="/login" className="text-xs text-muted-foreground hover:underline">
                Return to login
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
