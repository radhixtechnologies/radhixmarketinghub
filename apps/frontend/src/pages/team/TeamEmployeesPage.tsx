import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { CreateEmployeeInput, createEmployeeSchema } from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface EmployeeRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  jobTitle: string | null;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  role: { id: string; code: string; name: string };
  metrics: {
    campaignsCreated: number;
    campaignsApproved: number;
    contactsImportedJobs: number;
    followUpTasks: number;
    leadsAssigned: number;
    leadsConverted: number;
  };
}

export function TeamEmployeesPage() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const teamQuery = useQuery({
    queryKey: ['team-employees'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: EmployeeRow[] }>('/team');
      return res.data.data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>('/roles');
      return res.data.data;
    },
  });

  const form = useForm<CreateEmployeeInput>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      email: '',
      password: '',
      firstName: '',
      lastName: '',
      phone: '',
      jobTitle: '',
      roleId: '',
    },
  });

  const onCreateSubmit = async (values: CreateEmployeeInput) => {
    try {
      await apiClient.post('/team', values);
      toast.success('Employee account created');
      setCreateOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['team-employees'] });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      await apiClient.post(`/team/${id}/${active ? 'activate' : 'deactivate'}`);
    },
    onSuccess: () => {
      toast.success('Employee status updated');
      void queryClient.invalidateQueries({ queryKey: ['team-employees'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const updateRoleMutation = useMutation({
    mutationFn: async ({ id, roleId }: { id: string; roleId: string }) => {
      await apiClient.patch(`/team/${id}`, { roleId });
    },
    onSuccess: () => {
      toast.success('Employee role updated');
      void queryClient.invalidateQueries({ queryKey: ['team-employees'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Team Management</h1>
          <p className="text-xs text-muted-foreground">
            Manage Radhix Technologies employees, roles, access activation, and productivity KPIs.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Add Employee
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Internal Employees</CardTitle>
          <CardDescription>Real campaign, lead, and task metrics per team member</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status / 2FA</TableHead>
                <TableHead>Campaigns</TableHead>
                <TableHead>Leads (Assigned / Conv)</TableHead>
                <TableHead>Last Login</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {teamQuery.data?.map((emp) => (
                <TableRow key={emp.id}>
                  <TableCell>
                    <p className="text-xs font-semibold">
                      {emp.firstName} {emp.lastName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{emp.email}</p>
                  </TableCell>
                  <TableCell>
                    <Select
                      className="h-8 text-xs min-w-[150px] w-full sm:w-44"
                      value={emp.role.id}
                      onChange={(e) =>
                        updateRoleMutation.mutate({ id: emp.id, roleId: e.target.value })
                      }
                    >
                      {rolesQuery.data?.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  </TableCell>
                  <TableCell className="space-x-1">
                    <Badge variant={emp.isActive ? 'success' : 'destructive'}>
                      {emp.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                    {emp.twoFactorEnabled && (
                      <Badge variant="outline">
                        <ShieldCheck className="mr-1 h-3 w-3 text-emerald-600" />
                        2FA
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">
                    {emp.metrics.campaignsCreated} created · {emp.metrics.campaignsApproved} approved
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">
                    {emp.metrics.leadsAssigned} / {emp.metrics.leadsConverted}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatDateTime(emp.lastLoginAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toggleActiveMutation.mutate({ id: emp.id, active: !emp.isActive })
                      }
                    >
                      {emp.isActive ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-destructive" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                          Activate
                        </>
                      )}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Radhix Employee</DialogTitle>
            <DialogDescription>
              Create an internal employee login with assigned role permissions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onCreateSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>First Name *</Label>
                <Input {...form.register('firstName')} />
              </div>
              <div className="space-y-1">
                <Label>Last Name *</Label>
                <Input {...form.register('lastName')} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Work Email *</Label>
              <Input type="email" {...form.register('email')} />
            </div>
            <div className="space-y-1">
              <Label>Temporary Password *</Label>
              <Input type="password" {...form.register('password')} />
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.password.message}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Job Title</Label>
                <Input placeholder="Marketing Manager" {...form.register('jobTitle')} />
              </div>
              <div className="space-y-1">
                <Label>Role *</Label>
                <Select {...form.register('roleId')}>
                  <option value="">Choose role...</option>
                  {rolesQuery.data?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              Create Employee
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
