import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { toast } from 'sonner';
import { PermissionAction, PermissionResource, buildPermissionKey } from '@radhix/shared-types';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuthStore } from '@/stores/authStore';

interface RoleDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  userCount: number;
  permissionKeys: string[];
}

interface PermissionDto {
  id: string;
  resource: string;
  action: string;
  key: string;
}

export function RolesPermissionsPage() {
  const queryClient = useQueryClient();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEdit = hasPermission(
    buildPermissionKey(PermissionResource.TEAM, PermissionAction.MANAGE_USERS),
  );
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftKeys, setDraftKeys] = useState<string[] | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: RoleDto[] }>('/roles');
      return res.data.data;
    },
  });

  const permsQuery = useQuery({
    queryKey: ['permissions'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: PermissionDto[] }>('/permissions');
      return res.data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async ({ roleId, permissionKeys }: { roleId: string; permissionKeys: string[] }) => {
      await apiClient.put(`/roles/${roleId}/permissions`, { permissionKeys });
    },
    onSuccess: () => {
      toast.success('Role permissions updated');
      setDraftKeys(null);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (rolesQuery.isLoading || permsQuery.isLoading) {
    return <Skeleton className="h-96 w-full" />;
  }

  const roles = rolesQuery.data || [];
  const activeRole = roles.find((r) => r.id === selectedRoleId) || roles[0];
  const currentKeys = new Set(draftKeys ?? activeRole?.permissionKeys ?? []);

  const groupedByResource = (permsQuery.data || []).reduce<Record<string, PermissionDto[]>>(
    (acc, perm) => {
      acc[perm.resource] = acc[perm.resource] || [];
      acc[perm.resource].push(perm);
      return acc;
    },
    {},
  );

  const toggleKey = (key: string) => {
    if (!canEdit || !activeRole) return;
    const next = new Set(currentKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setDraftKeys(Array.from(next));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Roles & Granular Permissions</h1>
        <p className="text-xs text-muted-foreground">
          Backend-enforced RBAC matrix across internal Admin, Marketing, and Sales roles.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Internal Roles</CardTitle>
            <CardDescription>Select a role to inspect or adjust permissions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => {
                  setSelectedRoleId(role.id);
                  setDraftKeys(null);
                }}
                className={`w-full rounded-md border p-3 text-left text-xs transition-colors ${
                  activeRole?.id === role.id
                    ? 'border-primary bg-primary/5'
                    : 'hover:bg-accent'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{role.name}</span>
                  <Badge variant="secondary">{role.userCount} users</Badge>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">
                  {role.description}
                </p>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                {activeRole?.name} Permission Matrix
              </CardTitle>
              <CardDescription>
                {currentKeys.size} permissions assigned to this role.
              </CardDescription>
            </div>
            {canEdit && draftKeys && activeRole && (
              <Button
                size="sm"
                disabled={saveMutation.isPending}
                onClick={() =>
                  saveMutation.mutate({
                    roleId: activeRole.id,
                    permissionKeys: draftKeys,
                  })
                }
              >
                Save Changes
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(groupedByResource).map(([resource, perms]) => (
              <div key={resource} className="rounded-md border p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {resource}
                </p>
                <div className="flex flex-wrap gap-2">
                  {perms.map((p) => {
                    const checked = currentKeys.has(p.key);
                    return (
                      <label
                        key={p.key}
                        className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs cursor-pointer ${
                          checked
                            ? 'border-primary/40 bg-primary/10 text-primary font-medium'
                            : 'text-muted-foreground'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEdit}
                          onChange={() => toggleKey(p.key)}
                          className="rounded border-input"
                        />
                        {p.action}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
