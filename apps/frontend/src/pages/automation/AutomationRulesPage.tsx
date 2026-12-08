import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Workflow } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

interface RuleRow {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  isEnabled: boolean;
  conditions: Record<string, string>;
  actions: Array<{ type: string; title?: string }>;
  _count: { executions: number };
}

export function AutomationRulesPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [trigger, setTrigger] = useState('NEW_CONTACT');
  const [tagId, setTagId] = useState('');
  const [actionType, setActionType] = useState('CREATE_FOLLOW_UP_TASK');
  const [actionTitle, setActionTitle] = useState('Initial Discovery Call');
  const [dueOffsetHours, setDueOffsetHours] = useState('24');
  const [whatsappTemplateId, setWhatsappTemplateId] = useState('');
  const [emailTemplateId, setEmailTemplateId] = useState('');

  const rulesQuery = useQuery({
    queryKey: ['automation-rules'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: RuleRow[] }>('/automation/rules');
      return res.data.data;
    },
  });

  const tagsQuery = useQuery({
    queryKey: ['tags'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>('/tags');
      return res.data.data;
    },
  });

  const waTemplatesQuery = useQuery({
    queryKey: ['whatsapp-templates', 'APPROVED'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>(
        '/whatsapp/templates?status=APPROVED',
      );
      return res.data.data;
    },
  });

  const emailTemplatesQuery = useQuery({
    queryKey: ['email-templates'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>(
        '/email/templates',
      );
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/automation/rules', {
        name,
        description,
        trigger,
        conditions: {
          ...(tagId ? { tagId } : {}),
        },
        actions: [
          {
            type: actionType,
            title: actionTitle,
            dueOffsetHours: Number(dueOffsetHours) || 24,
            ...(actionType === 'SEND_APPROVED_WHATSAPP_TEMPLATE'
              ? { whatsappTemplateId }
              : {}),
            ...(actionType === 'SEND_ELIGIBLE_EMAIL' ? { emailTemplateId } : {}),
          },
        ],
        isEnabled: true,
      });
    },
    onSuccess: () => {
      setName('');
      setDescription('');
      toast.success('Automation rule created');
      void queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isEnabled }: { id: string; isEnabled: boolean }) => {
      await apiClient.post(`/automation/rules/${id}/toggle`, { isEnabled });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/automation/rules/${id}`);
    },
    onSuccess: () => {
      toast.success('Rule deleted');
      void queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Automation Rules</h1>
        <p className="text-xs text-muted-foreground">
          Event-driven workflow rules with duplicate-execution protection, loop guards, and strict consent enforcement.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-primary" />
            Create Automation Rule
          </CardTitle>
          <CardDescription>Trigger follow-up tasks, internal alerts, or consent-verified outreach.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Rule Name *</Label>
              <Input
                placeholder="New Lead Follow-up Alert"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Trigger Event</Label>
              <Select value={trigger} onChange={(e) => setTrigger(e.target.value)}>
                <option value="NEW_CONTACT">New Contact Created</option>
                <option value="CONTACT_TAG_ADDED">Contact Tag Added</option>
                <option value="LEAD_STATUS_CHANGED">Lead Status Changed</option>
                <option value="CAMPAIGN_REPLY_RECEIVED">WhatsApp Reply Received</option>
                <option value="FOLLOW_UP_DATE_REACHED">Follow-up Date Reached</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Condition: Contact Tag</Label>
              <Select value={tagId} onChange={(e) => setTagId(e.target.value)}>
                <option value="">Any Tag</option>
                {tagsQuery.data?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Action</Label>
              <Select value={actionType} onChange={(e) => setActionType(e.target.value)}>
                <option value="CREATE_FOLLOW_UP_TASK">Create Follow-up Task</option>
                <option value="SEND_INTERNAL_NOTIFICATION">Send Internal Notification</option>
                <option value="SEND_ELIGIBLE_EMAIL">Send Eligible Email</option>
                <option value="SEND_APPROVED_WHATSAPP_TEMPLATE">Send Approved WhatsApp Template</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Task / Alert Title</Label>
              <Input value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} />
            </div>
            {actionType === 'CREATE_FOLLOW_UP_TASK' && (
              <div className="space-y-1">
                <Label>Due Offset (Hours)</Label>
                <Input
                  type="number"
                  value={dueOffsetHours}
                  onChange={(e) => setDueOffsetHours(e.target.value)}
                />
              </div>
            )}
            {actionType === 'SEND_ELIGIBLE_EMAIL' && (
              <div className="space-y-1">
                <Label>Email Template</Label>
                <Select
                  value={emailTemplateId}
                  onChange={(e) => setEmailTemplateId(e.target.value)}
                >
                  <option value="">Select template...</option>
                  {emailTemplatesQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {actionType === 'SEND_APPROVED_WHATSAPP_TEMPLATE' && (
              <div className="space-y-1">
                <Label>Approved WhatsApp Template</Label>
                <Select
                  value={whatsappTemplateId}
                  onChange={(e) => setWhatsappTemplateId(e.target.value)}
                >
                  <option value="">Select approved template...</option>
                  {waTemplatesQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <Button
            disabled={!name.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            <Plus className="h-3.5 w-3.5" />
            Save Automation Rule
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {rulesQuery.data?.length ? (
          rulesQuery.data.map((rule) => (
            <Card key={rule.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{rule.name}</CardTitle>
                    <CardDescription>Trigger: {rule.trigger}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={rule.isEnabled}
                      onCheckedChange={(checked) =>
                        toggleMutation.mutate({ id: rule.id, isEnabled: checked })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(rule.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="text-xs flex items-center justify-between">
                <div className="flex flex-wrap gap-1">
                  {rule.actions.map((a, idx) => (
                    <Badge key={idx} variant="outline">
                      {a.type}
                    </Badge>
                  ))}
                </div>
                <span className="text-muted-foreground">
                  {rule._count.executions} run(s)
                </span>
              </CardContent>
            </Card>
          ))
        ) : (
          <Card className="md:col-span-2">
            <CardContent className="py-8 text-center text-xs text-muted-foreground">
              No automation rules configured yet.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
