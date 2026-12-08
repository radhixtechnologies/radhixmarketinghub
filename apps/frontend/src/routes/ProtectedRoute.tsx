import { Navigate, Outlet } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/stores/authStore';

interface ProtectedRouteProps {
  requiredPermission?: string;
}

export function ProtectedRoute({ requiredPermission }: ProtectedRouteProps) {
  const { user, initialized, isLoading, hasPermission } = useAuthStore();

  if (!initialized || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <h2 className="text-lg font-semibold">Access Restricted</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your role ({user.role.name}) does not have permission ({requiredPermission}) to view this section.
        </p>
      </div>
    );
  }

  return <Outlet />;
}
