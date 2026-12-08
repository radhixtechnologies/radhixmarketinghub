import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, MessageSquare, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/utils/format';

interface ConversationSummary {
  id: string;
  customerPhone: string;
  unreadCount: number;
  lastMessageAt: string | null;
  lastInboundAt: string | null;
  lastMessageText: string | null;
  windowOpen: boolean;
  windowExpiresAt: string | null;
  contact: {
    id: string;
    firstName: string;
    lastName: string | null;
    companyName: string | null;
    leadStatus: string;
  };
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
}

interface ConversationDetail extends ConversationSummary {
  internalNotes: string | null;
  messages: Array<{
    id: string;
    direction: 'INBOUND' | 'OUTBOUND';
    messageType: string;
    body: string | null;
    templateName: string | null;
    status: string;
    createdAt: string;
    senderUser?: { firstName: string; lastName: string } | null;
  }>;
}

export function WhatsAppInboxPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [notesDraft, setNotesDraft] = useState('');

  const convListQuery = useQuery({
    queryKey: ['whatsapp-conversations', search],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ConversationSummary[] }>(
        `/whatsapp/conversations?search=${encodeURIComponent(search)}`,
      );
      return res.data.data;
    },
  });

  const detailQuery = useQuery({
    queryKey: ['whatsapp-messages', activeId],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ConversationDetail }>(
        `/whatsapp/conversations/${activeId}`,
      );
      setNotesDraft(res.data.data.internalNotes || '');
      return res.data.data;
    },
    enabled: Boolean(activeId),
  });

  const templatesQuery = useQuery({
    queryKey: ['whatsapp-templates', 'APPROVED'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; name: string; language: string; bodyText: string }>;
      }>('/whatsapp/templates?status=APPROVED');
      return res.data.data;
    },
  });

  const assigneesQuery = useQuery({
    queryKey: ['contact-assignees'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; firstName: string; lastName: string }>;
      }>('/contacts/assignees');
      return res.data.data;
    },
  });

  const replyMutation = useMutation({
    mutationFn: async (mode: 'TEXT' | 'TEMPLATE') => {
      const res = await apiClient.post(`/whatsapp/conversations/${activeId}/reply`, {
        mode,
        text: mode === 'TEXT' ? replyText : undefined,
        templateId: mode === 'TEMPLATE' ? templateId : undefined,
      });
      return res.data;
    },
    onSuccess: () => {
      setReplyText('');
      toast.success('Reply queued / recorded');
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-messages', activeId] });
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-conversations'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const updateMetaMutation = useMutation({
    mutationFn: async (payload: { assignedToId?: string | null; internalNotes?: string }) => {
      await apiClient.patch(`/whatsapp/conversations/${activeId}`, payload);
    },
    onSuccess: () => {
      toast.success('Conversation updated');
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-messages', activeId] });
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-conversations'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const detail = detailQuery.data;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">WhatsApp Inbox</h1>
        <p className="text-xs text-muted-foreground">
          Real-time Socket.IO customer conversations with 24-hour customer service window enforcement.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-12 min-h-[560px]">
        {/* Left: Conversation List */}
        <Card className="lg:col-span-3 flex flex-col max-h-[320px] lg:max-h-[640px]">
          <CardHeader className="p-3 border-b">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search phone or name..."
                className="pl-8 h-8 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent className="p-2 flex-1 overflow-y-auto space-y-1.5">
            {convListQuery.data?.length ? (
              convListQuery.data.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full rounded-lg border p-2.5 text-left text-xs transition-all duration-150 ${
                    activeId === conv.id
                      ? 'border-primary bg-primary/8 shadow-sm'
                      : 'hover:border-primary/30 hover:bg-accent/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold truncate">
                      {conv.contact.firstName} {conv.contact.lastName || ''}
                    </span>
                    {conv.unreadCount > 0 && (
                      <Badge variant="default" className="text-[10px] px-1.5">
                        {conv.unreadCount}
                      </Badge>
                    )}
                  </div>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {conv.customerPhone}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground truncate">
                    {conv.lastMessageText || 'No messages yet'}
                  </p>
                </button>
              ))
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No WhatsApp conversations yet. Incoming Meta webhook messages appear here automatically.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Center: Message Thread */}
        <Card className="lg:col-span-6 flex flex-col">
          {detail ? (
            <>
              <CardHeader className="p-4 border-b flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">
                    {detail.contact.firstName} {detail.contact.lastName || ''}
                  </CardTitle>
                  <p className="text-xs font-mono text-muted-foreground">
                    {detail.customerPhone}
                  </p>
                </div>
                <Badge variant={detail.windowOpen ? 'success' : 'warning'}>
                  <Clock className="mr-1 h-3 w-3" />
                  {detail.windowOpen ? '24h Window Open' : '24h Window Closed (Template Only)'}
                </Badge>
              </CardHeader>

              <CardContent className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px]">
                {detail.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col max-w-[80%] rounded-lg p-3 text-xs ${
                      msg.direction === 'OUTBOUND'
                        ? 'ml-auto bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground'
                    }`}
                  >
                    {msg.templateName && (
                      <span className="mb-1 text-[10px] opacity-80 font-mono">
                        Template: {msg.templateName}
                      </span>
                    )}
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                    <div className="mt-1 flex items-center justify-between gap-3 text-[10px] opacity-75">
                      <span>{formatDateTime(msg.createdAt)}</span>
                      {msg.direction === 'OUTBOUND' && <span>{msg.status}</span>}
                    </div>
                  </div>
                ))}
              </CardContent>

              <div className="border-t p-3 space-y-2">
                {detail.windowOpen ? (
                  <div className="flex gap-2">
                    <Textarea
                      placeholder="Type your free-form reply..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="min-h-[60px]"
                    />
                    <Button
                      disabled={!replyText.trim() || replyMutation.isPending}
                      onClick={() => replyMutation.mutate('TEXT')}
                    >
                      <Send className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Alert variant="warning">
                    <AlertDescription className="space-y-2">
                      <p>
                        24-hour customer service window is closed. Send an approved WhatsApp template to re-engage:
                      </p>
                      <div className="flex gap-2">
                        <Select
                          value={templateId}
                          onChange={(e) => setTemplateId(e.target.value)}
                        >
                          <option value="">Choose approved template...</option>
                          {templatesQuery.data?.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.language})
                            </option>
                          ))}
                        </Select>
                        <Button
                          size="sm"
                          disabled={!templateId || replyMutation.isPending}
                          onClick={() => replyMutation.mutate('TEMPLATE')}
                        >
                          Send Template
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
              <MessageSquare className="h-10 w-10 opacity-40" />
              <p className="mt-2 text-sm font-medium">Select a conversation</p>
              <p className="text-xs">View incoming replies, delivery receipts, and contact history.</p>
            </div>
          )}
        </Card>

        {/* Right: Contact & Internal Notes */}
        <Card className="lg:col-span-3">
          <CardHeader className="p-4 border-b">
            <CardTitle className="text-sm">Conversation Details</CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-4 text-xs">
            {detail ? (
              <>
                <div>
                  <span className="text-muted-foreground">Company</span>
                  <p className="font-medium">{detail.contact.companyName || '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Lead Status</span>
                  <div className="mt-1">
                    <Badge variant="outline">{detail.contact.leadStatus}</Badge>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Assigned Employee</Label>
                  <Select
                    value={detail.assignedTo?.id || ''}
                    onChange={(e) =>
                      updateMetaMutation.mutate({ assignedToId: e.target.value || null })
                    }
                  >
                    <option value="">Unassigned</option>
                    {assigneesQuery.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.firstName} {u.lastName}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Internal Notes</Label>
                  <Textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => updateMetaMutation.mutate({ internalNotes: notesDraft })}
                  >
                    Save Notes
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">Open a conversation to assign or take internal notes.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
