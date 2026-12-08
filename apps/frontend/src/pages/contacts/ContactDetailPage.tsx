import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Edit, Mail, MessageSquare, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/utils/format';

interface ContactDetail {
  id: string;
  firstName: string;
  lastName: string | null;
  companyName: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  email: string | null;
  website: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  leadSource: string | null;
  interestedService: string | null;
  leadStatus: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  assignedTo?: { firstName: string; lastName: string; email: string } | null;
  tags: Array<{ tag: { id: string; name: string } }>;
  customFields: Array<{ id: string; fieldName: string; value: string }>;
  consents: Array<{ channel: string; status: string; source: string | null; consentedAt: string | null; revokedAt: string | null }>;
  suppressionEntries: Array<{ id: string; channel: string; reason: string; source: string }>;
  activities: Array<{
    id: string;
    type: string;
    title: string;
    description: string | null;
    createdAt: string;
    actor?: { firstName: string; lastName: string } | null;
  }>;
  followUpTasks: Array<{
    id: string;
    title: string;
    description: string | null;
    dueAt: string;
    status: string;
    priority: string;
  }>;
  campaignRecipients: Array<{
    id: string;
    channel: string;
    status: string;
    createdAt: string;
    campaign: { id: string; name: string; channel: string };
  }>;
}

export function ContactDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [noteText, setNoteText] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');

  const { data: contact, isLoading } = useQuery({
    queryKey: ['contact', id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ContactDetail }>(`/contacts/${id}`);
      return res.data.data;
    },
    enabled: Boolean(id),
  });

  const addNoteMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/contacts/${id}/notes`, { note: noteText });
    },
    onSuccess: () => {
      setNoteText('');
      toast.success('Note recorded');
      void queryClient.invalidateQueries({ queryKey: ['contact', id] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const addTaskMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/contacts/${id}/follow-ups`, {
        title: taskTitle,
        dueAt: taskDue || new Date().toISOString(),
        priority: 'MEDIUM',
      });
    },
    onSuccess: () => {
      setTaskTitle('');
      setTaskDue('');
      toast.success('Follow-up scheduled');
      void queryClient.invalidateQueries({ queryKey: ['contact', id] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const completeTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      await apiClient.patch(`/contacts/follow-ups/${taskId}`, { status: 'COMPLETED' });
    },
    onSuccess: () => {
      toast.success('Follow-up marked complete');
      void queryClient.invalidateQueries({ queryKey: ['contact', id] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  if (isLoading || !contact) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            {contact.firstName} {contact.lastName || ''}
          </h1>
          <p className="text-xs text-muted-foreground">
            {contact.companyName || 'Individual'} · Added {formatDateTime(contact.createdAt)}
          </p>
        </div>
        <Button size="sm" asChild>
          <Link to={`/contacts/${contact.id}/edit`}>
            <Edit className="h-3.5 w-3.5" />
            Edit Contact
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Profile & Consent</CardTitle>
            <CardDescription>Contact fields and channel permissions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Lead Status</span>
              <Badge variant="outline">{contact.leadStatus}</Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Phone</span>
              <span className="font-mono">{contact.normalizedPhone || contact.phone || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email</span>
              <span>{contact.email || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Location</span>
              <span>{[contact.city, contact.state, contact.country].filter(Boolean).join(', ') || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Service Interest</span>
              <span>{contact.interestedService || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Assignee</span>
              <span>
                {contact.assignedTo
                  ? `${contact.assignedTo.firstName} ${contact.assignedTo.lastName}`
                  : 'Unassigned'}
              </span>
            </div>

            <div className="border-t pt-3 space-y-2">
              <p className="font-semibold">Channel Consent</p>
              {contact.consents.map((con) => (
                <div key={con.channel} className="flex items-center justify-between rounded border p-2">
                  <span className="flex items-center gap-1.5">
                    {con.channel === 'WHATSAPP' ? (
                      <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Mail className="h-3.5 w-3.5 text-indigo-600" />
                    )}
                    {con.channel}
                  </span>
                  <Badge variant={con.status === 'OPTED_IN' ? 'success' : 'secondary'}>
                    {con.status}
                  </Badge>
                </div>
              ))}
              {contact.suppressionEntries.map((sup) => (
                <div key={sup.id} className="rounded border border-destructive/30 bg-destructive/10 p-2 text-destructive">
                  Suppressed ({sup.channel}): {sup.reason}
                </div>
              ))}
            </div>

            {contact.tags.length > 0 && (
              <div className="border-t pt-3">
                <p className="mb-1.5 font-semibold">Tags</p>
                <div className="flex flex-wrap gap-1">
                  {contact.tags.map((t) => (
                    <Badge key={t.tag.id} variant="secondary">
                      {t.tag.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {contact.customFields.length > 0 && (
              <div className="border-t pt-3 space-y-1">
                <p className="font-semibold">Custom Fields</p>
                {contact.customFields.map((cf) => (
                  <div key={cf.id} className="flex justify-between">
                    <span className="text-muted-foreground">{cf.fieldName}</span>
                    <span>{cf.value}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardContent className="pt-5">
            <Tabs defaultValue="timeline">
              <TabsList>
                <TabsTrigger value="timeline">Activity Timeline</TabsTrigger>
                <TabsTrigger value="followups">Follow-ups ({contact.followUpTasks.length})</TabsTrigger>
                <TabsTrigger value="history">Communication History</TabsTrigger>
              </TabsList>

              <TabsContent value="timeline" className="space-y-4">
                <div className="flex gap-2">
                  <Textarea
                    placeholder="Add an internal note about this contact..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    className="min-h-[60px]"
                  />
                  <Button
                    disabled={!noteText.trim() || addNoteMutation.isPending}
                    onClick={() => addNoteMutation.mutate()}
                  >
                    Add Note
                  </Button>
                </div>
                <div className="space-y-2">
                  {contact.activities.map((act) => (
                    <div key={act.id} className="rounded-md border p-3 text-xs">
                      <div className="flex justify-between font-medium">
                        <span>{act.title}</span>
                        <span className="text-muted-foreground">{formatDateTime(act.createdAt)}</span>
                      </div>
                      {act.description && (
                        <p className="mt-1 text-muted-foreground">{act.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="followups" className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-3 items-end">
                  <div className="space-y-1">
                    <Label>Task Title</Label>
                    <Input
                      placeholder="Call for proposal follow-up"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Due Date & Time</Label>
                    <Input
                      type="datetime-local"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                    />
                  </div>
                  <Button
                    disabled={!taskTitle.trim() || addTaskMutation.isPending}
                    onClick={() => addTaskMutation.mutate()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Schedule Follow-up
                  </Button>
                </div>
                <div className="space-y-2">
                  {contact.followUpTasks.map((task) => (
                    <div key={task.id} className="flex items-center justify-between rounded-md border p-3 text-xs">
                      <div>
                        <p className="font-medium">{task.title}</p>
                        <p className="text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(task.dueAt)} · {task.status}
                        </p>
                      </div>
                      {task.status !== 'COMPLETED' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => completeTaskMutation.mutate(task.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="history" className="space-y-2">
                {contact.campaignRecipients.length ? (
                  contact.campaignRecipients.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between rounded-md border p-3 text-xs">
                      <div>
                        <p className="font-medium">{rec.campaign.name}</p>
                        <p className="text-muted-foreground">
                          {rec.channel} · {formatDateTime(rec.createdAt)}
                        </p>
                      </div>
                      <Badge variant="outline">{rec.status}</Badge>
                    </div>
                  ))
                ) : (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No campaign messages sent to this contact yet.
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
