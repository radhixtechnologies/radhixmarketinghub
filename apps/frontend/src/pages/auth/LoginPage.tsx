import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { LoginInput, loginSchema } from '@radhix/validation';
import { AuthenticatedUserProfile } from '@radhix/shared-types';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export function LoginPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const { theme, toggleTheme } = useUiStore();
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', totpCode: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const res = await apiClient.post<{
        data: {
          requiresTwoFactor: boolean;
          user?: AuthenticatedUserProfile;
        };
      }>('/auth/login', values);

      if (res.data.data.requiresTwoFactor) {
        setRequiresTwoFactor(true);
        toast.info('Two-factor authentication required', {
          description: 'Enter the 6-digit code from your authenticator app.',
        });
        return;
      }

      if (res.data.data.user) {
        setUser(res.data.data.user);
        toast.success('Signed in to Radhix Marketing Hub');
        navigate('/');
      }
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Unable to sign in'));
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center enterprise-grid-bg px-4 py-10 sm:py-12">
      <div className="fixed right-4 top-4 z-20">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="bg-card/80 backdrop-blur-md"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>

      <div className="w-full max-w-md space-y-6 animate-fade-up">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-md shadow-primary/20 transition-transform duration-200 hover:scale-105">
            RM
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Radhix Marketing Hub
          </h1>
          <p className="text-xs text-muted-foreground">
            The Next Technology Frontier — Internal Team Portal
          </p>
        </div>

        <Card className="border-border/80 bg-card/95 shadow-xl backdrop-blur-md">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Employee Sign In</CardTitle>
            <CardDescription>
              Authorized Radhix Technologies (Pvt Ltd) personnel only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {serverError && (
                <Alert variant="destructive">
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Work Email</Label>
                <div className="group relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-primary" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="name@radhix.com"
                    className="pl-9"
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <p className="text-xs text-destructive">{errors.email.message}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    to="/forgot-password"
                    className="text-xs text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="group relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground transition-colors group-focus-within:text-primary" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter your password"
                    className="pl-9 pr-9"
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="text-xs text-destructive">{errors.password.message}</p>
                )}
              </div>

              {requiresTwoFactor && (
                <div className="space-y-1.5 rounded-lg border border-primary/25 bg-primary/5 p-3 animate-scale-in">
                  <Label htmlFor="totpCode" className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Authenticator Code (2FA)
                  </Label>
                  <Input
                    id="totpCode"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    {...register('totpCode')}
                  />
                  {errors.totpCode && (
                    <p className="text-xs text-destructive">{errors.totpCode.message}</p>
                  )}
                </div>
              )}

              <Button type="submit" className="group w-full" disabled={isSubmitting}>
                <span>
                  {isSubmitting
                    ? 'Signing in...'
                    : requiresTwoFactor
                      ? 'Verify & Sign In'
                      : 'Sign In'}
                </span>
                {!isSubmitting && (
                  <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-muted-foreground">
          Radhix Technologies (Pvt Ltd) · Internal Marketing Operations
        </p>
      </div>
    </div>
  );
}
