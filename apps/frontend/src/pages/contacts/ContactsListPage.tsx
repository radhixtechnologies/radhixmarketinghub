import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  GitMerge,
  Plus,
  Search,
  Tag as TagIcon,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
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

interface ContactListItem {
  id: string;
  firstName: string;
  lastName: string | null;
  companyName: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  email: string | null;
  city: string | null;
  interestedService: string | null;
  leadStatus: string;
  createdAt: string;
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  tags: Array<{ tag: { id: string; name: string; color: string } }>;
  consents: Array<{ channel: 'WHATSAPP' | 'EMAIL'; status: string }>;
  suppressionEntries: Array<{ channel: 'WHATSAPP' | 'EMAIL'; reason: string }>;
}

interface DuplicateCluster {
  matchType: 'PHONE' | 'EMAIL';
  matchValue: string;
  contacts: Array<{
    id: string;
    firstName: string;
    lastName: string | null;
    companyName: string | null;
    phone: string | null;
    email: string | null;
    leadStatus: string;
  }>;
}

export function ContactsListPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [leadStatus, setLeadStatus] = useState('');
  const [tagId, setTagId] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState('');
  const [emailConsent, setEmailConsent] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkTagId, setBulkTagId] = useState('');
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('');
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContactListItem | null>(null);

  const contactsQuery = useQuery({
    queryKey: ['contacts', page, search, leadStatus, tagId, whatsappConsent, emailConsent],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (search) params.set('search', search);
      if (leadStatus) params.set('leadStatus', leadStatus);
      if (tagId) params.set('tagId', tagId);
      if (whatsappConsent) params.set('whatsappConsent', whatsappConsent);
      if (emailConsent) params.set('emailConsent', emailConsent);
      const res = await apiClient.get<{
        data: ContactListItem[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/contacts?${params.toString()}`);
      return res.data;
    },
  });

  const tagsQuery = useQuery({
    queryKey: ['tags'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>('/tags');
      return res.data.data;
    },
  });

  const assigneesQuery = useQuery({
    queryKey: ['contact-assignees'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; firstName: string; lastName: string; email: string }>;
      }>('/contacts/assignees');
      return res.data.data;
    },
  });

  const duplicatesQuery = useQuery({
    queryKey: ['contact-duplicates'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: DuplicateCluster[] }>('/contacts/duplicates');
      return res.data.data;
    },
    enabled: duplicatesOpen,
  });

  const bulkTagMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/contacts/bulk/tag', {
        contactIds: selectedIds,
        tagIds: [bulkTagId],
        mode: 'ADD',
      });
    },
    onSuccess: () => {
      toast.success('Tags applied to selected contacts');
      setBulkTagOpen(false);
      setSelectedIds([]);
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/contacts/bulk/assign', {
        contactIds: selectedIds,
        assignedToId: bulkAssigneeId || null,
      });
    },
    onSuccess: () => {
      toast.success('Selected contacts reassigned');
      setBulkAssignOpen(false);
      setSelectedIds([]);
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const mergeMutation = useMutation({
    mutationFn: async (cluster: DuplicateCluster) => {
      const [primary, ...rest] = cluster.contacts;
      await apiClient.post('/contacts/merge', {
        primaryContactId: primary.id,
        secondaryContactIds: rest.map((c) => c.id),
      });
    },
    onSuccess: () => {
      toast.success('Duplicate contacts merged cleanly');
      void queryClient.invalidateQueries({ queryKey: ['contact-duplicates'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/contacts/${id}`);
    },
    onSuccess: () => {
      toast.success('Contact moved to archive');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      const params = new URLSearchParams({ format });
      if (search) params.set('search', search);
      if (leadStatus) params.set('leadStatus', leadStatus);
      if (tagId) params.set('tagId', tagId);

      const res = await apiClient.get(`/contacts/export?${params.toString()}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `radhix-contacts.${format}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const contacts = contactsQuery.data?.data || [];
  const allSelected = contacts.length > 0 && selectedIds.length === contacts.length;

  const toggleAll = () => {
    if (allSelected) setSelectedIds([]);
    else setSelectedIds(contacts.map((c) => c.id));
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Contact CRM</h1>
          <p className="text-xs text-muted-foreground">
            Manage Radhix Technologies leads, channel-specific consent, tags, and assignments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setDuplicatesOpen(true)}>
            <GitMerge className="h-3.5 w-3.5" />
            Duplicates
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/contacts/import">
              <Upload className="h-3.5 w-3.5" />
              Import
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/contacts/new">
              <Plus className="h-3.5 w-3.5" />
              Add Contact
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search name, company, phone, email, city..."
                className="pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              value={leadStatus}
              onChange={(e) => {
                setLeadStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Lead Statuses</option>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="QUALIFIED">Qualified</option>
              <option value="PROPOSAL_SENT">Proposal Sent</option>
              <option value="FOLLOW_UP">Follow-up</option>
              <option value="CONVERTED">Converted</option>
              <option value="LOST">Lost</option>
            </Select>
            <Select
              value={tagId}
              onChange={(e) => {
                setTagId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Tags</option>
              {tagsQuery.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select
              value={whatsappConsent}
              onChange={(e) => {
                setWhatsappConsent(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Any WhatsApp Consent</option>
              <option value="OPTED_IN">WhatsApp Opted-in</option>
              <option value="OPTED_OUT">WhatsApp Opted-out</option>
              <option value="UNKNOWN">WhatsApp Unknown</option>
            </Select>
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Select
                className="w-full sm:w-52"
                value={emailConsent}
                onChange={(e) => {
                  setEmailConsent(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Any Email Consent</option>
                <option value="OPTED_IN">Email Subscribed</option>
                <option value="OPTED_OUT">Email Unsubscribed</option>
                <option value="UNKNOWN">Email Unknown</option>
              </Select>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium">{selectedIds.length} selected</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setBulkTagOpen(true)}
                >
                  <TagIcon className="h-3.5 w-3.5" />
                  Bulk Tag
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setBulkAssignOpen(true)}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Bulk Assign
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                </TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Phone / Email</TableHead>
                <TableHead>Status & Service</TableHead>
                <TableHead>Channel Consent</TableHead>
                <TableHead>Tags</TableHead>
                <TableHead>Assignee</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contactsQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-xs text-muted-foreground py-8">
                    Loading contacts...
                  </TableCell>
                </TableRow>
              ) : contacts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-10">
                    <Users className="mx-auto h-8 w-8 text-muted-foreground/50" />
                    <p className="mt-2 text-sm font-medium">No contacts found</p>
                    <p className="text-xs text-muted-foreground">
                      Add a contact manually or import a CSV/XLSX list.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                contacts.map((c) => {
                  const wa =
                    c.consents.find((x) => x.channel === 'WHATSAPP')?.status || 'UNKNOWN';
                  const em =
                    c.consents.find((x) => x.channel === 'EMAIL')?.status || 'UNKNOWN';

                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(c.id)}
                          onChange={() => toggleOne(c.id)}
                        />
                      </TableCell>
                      <TableCell>
                        <Link
                          to={`/contacts/${c.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {c.firstName} {c.lastName || ''}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">
                          {c.companyName || c.city || '—'}
                        </p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <p className="font-mono">{c.normalizedPhone || c.phone || '—'}</p>
                        <p className="text-muted-foreground">{c.email || '—'}</p>
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline">{c.leadStatus}</Badge>
                        {c.interestedService && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {c.interestedService}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs space-y-1">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-muted-foreground w-6">WA:</span>
                          <Badge
                            variant={
                              wa === 'OPTED_IN'
                                ? 'success'
                                : wa === 'OPTED_OUT'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {wa}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-muted-foreground w-6">EM:</span>
                          <Badge
                            variant={
                              em === 'OPTED_IN'
                                ? 'success'
                                : em === 'OPTED_OUT'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {em}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-[180px]">
                          {c.tags.slice(0, 3).map((t) => (
                            <Badge key={t.tag.id} variant="secondary" className="text-[10px]">
                              {t.tag.name}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {c.assignedTo
                          ? `${c.assignedTo.firstName} ${c.assignedTo.lastName}`
                          : 'Unassigned'}
                      </TableCell>
                      <TableCell className="text-right space-x-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/contacts/${c.id}`}>View</Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(c)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Total: {contactsQuery.data?.meta.total ?? 0} contacts · Page{' '}
              {contactsQuery.data?.meta.page ?? 1} of{' '}
              {contactsQuery.data?.meta.totalPages ?? 1}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= (contactsQuery.data?.meta.totalPages ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bulk Tag Modal */}
      <Dialog open={bulkTagOpen} onOpenChange={setBulkTagOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk Tag Contacts</DialogTitle>
            <DialogDescription>
              Apply a tag to {selectedIds.length} selected contact(s).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Select Tag</Label>
            <Select value={bulkTagId} onChange={(e) => setBulkTagId(e.target.value)}>
              <option value="">Choose tag...</option>
              {tagsQuery.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Button
              className="w-full"
              disabled={!bulkTagId || bulkTagMutation.isPending}
              onClick={() => bulkTagMutation.mutate()}
            >
              Apply Tag
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Assign Modal */}
      <Dialog open={bulkAssignOpen} onOpenChange={setBulkAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk Assign Employee</DialogTitle>
            <DialogDescription>
              Assign {selectedIds.length} selected contact(s) to an employee.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Assignee</Label>
            <Select value={bulkAssigneeId} onChange={(e) => setBulkAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {assigneesQuery.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.firstName} {u.lastName} ({u.email})
                </option>
              ))}
            </Select>
            <Button
              className="w-full"
              disabled={bulkAssignMutation.isPending}
              onClick={() => bulkAssignMutation.mutate()}
            >
              Update Assignment
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Duplicate Detection & Merge Modal */}
      <Dialog open={duplicatesOpen} onOpenChange={setDuplicatesOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Duplicate Contact Detection</DialogTitle>
            <DialogDescription>
              Contacts sharing identical normalized phone numbers or email addresses.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 space-y-3 overflow-y-auto">
            {duplicatesQuery.isLoading ? (
              <p className="text-xs text-muted-foreground">Scanning contacts...</p>
            ) : duplicatesQuery.data?.length ? (
              duplicatesQuery.data.map((cluster) => (
                <div key={`${cluster.matchType}-${cluster.matchValue}`} className="rounded-md border p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {cluster.matchType}: {cluster.matchValue}
                    </span>
                    <Button
                      size="sm"
                      onClick={() => mergeMutation.mutate(cluster)}
                      disabled={mergeMutation.isPending}
                    >
                      Merge Into First
                    </Button>
                  </div>
                  <div className="space-y-1">
                    {cluster.contacts.map((c, idx) => (
                      <div key={c.id} className="flex justify-between text-muted-foreground">
                        <span>
                          {idx === 0 ? '[Primary] ' : '[Duplicate] '}
                          {c.firstName} {c.lastName || ''} ({c.companyName || 'No company'})
                        </span>
                        <span>{c.leadStatus}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No duplicate phone or email records detected.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={() => setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Contact</DialogTitle>
            <DialogDescription>
              Soft-delete {deleteTarget?.firstName} {deleteTarget?.lastName}? Historical campaign & audit records are preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              Confirm Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
