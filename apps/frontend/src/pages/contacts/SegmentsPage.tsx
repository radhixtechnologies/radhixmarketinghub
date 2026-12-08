import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Filter, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

interface SegmentItem {
  id: string;
  name: string;
  description: string | null;
  liveCount: number;
  filters: Record<string, unknown>;
}

export function SegmentsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [leadStatus, setLeadStatus] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState('');
  const [emailConsent, setEmailConsent] = useState('');
  const [tagId, setTagId] = useState('');
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const segmentsQuery = useQuery({
    queryKey: ['segments'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: SegmentItem[] }>('/segments');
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

  const buildFilters = () => ({
    ...(leadStatus ? { leadStatuses: [leadStatus] } : {}),
    ...(tagId ? { tagIds: [tagId] } : {}),
    ...(whatsappConsent ? { whatsappConsent } : {}),
    ...(emailConsent ? { emailConsent } : {}),
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ data: { count: number } }>(
        '/segments/preview',
        buildFilters(),
      );
      return res.data.data;
    },
    onSuccess: (data) => setPreviewCount(data.count),
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/segments', {
        name,
        description,
        filters: buildFilters(),
        isDynamic: true,
      });
    },
    onSuccess: () => {
      setName('');
      setDescription('');
      setPreviewCount(null);
      toast.success('Segment created');
      void queryClient.invalidateQueries({ queryKey: ['segments'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/segments/${id}`);
    },
    onSuccess: () => {
      toast.success('Segment deleted');
      void queryClient.invalidateQueries({ queryKey: ['segments'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Contact Segments</h1>
        <p className="text-xs text-muted-foreground">
          Build dynamic audience filters for WhatsApp and Email campaigns.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-primary" />
            New Dynamic Segment
          </CardTitle>
          <CardDescription>Filter by lead status, tag, and channel consent status.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Segment Name *</Label>
              <Input
                placeholder="Delhi NCR WhatsApp Opt-ins"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input
                placeholder="Target audience criteria"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Select value={leadStatus} onChange={(e) => setLeadStatus(e.target.value)}>
              <option value="">Any Lead Status</option>
              <option value="NEW">New</option>
              <option value="QUALIFIED">Qualified</option>
              <option value="FOLLOW_UP">Follow-up</option>
              <option value="CONVERTED">Converted</option>
            </Select>
            <Select value={tagId} onChange={(e) => setTagId(e.target.value)}>
              <option value="">Any Tag</option>
              {tagsQuery.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select value={whatsappConsent} onChange={(e) => setWhatsappConsent(e.target.value)}>
              <option value="">Any WhatsApp Consent</option>
              <option value="OPTED_IN">WhatsApp Opted-in</option>
            </Select>
            <Select value={emailConsent} onChange={(e) => setEmailConsent(e.target.value)}>
              <option value="">Any Email Consent</option>
              <option value="OPTED_IN">Email Subscribed</option>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => previewMutation.mutate()}>
              Preview Audience Count
            </Button>
            {previewCount !== null && (
              <Badge variant="success">{previewCount} matching contact(s)</Badge>
            )}
            <Button
              disabled={!name.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              <Plus className="h-3.5 w-3.5" />
              Save Segment
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {segmentsQuery.data?.map((seg) => (
          <Card key={seg.id}>
            <CardContent className="p-4 flex items-start justify-between gap-2">
              <div className="space-y-1">
                <p className="text-sm font-semibold">{seg.name}</p>
                <p className="text-xs text-muted-foreground">{seg.description || '—'}</p>
                <Badge variant="outline">{seg.liveCount} matching contacts</Badge>
              </div>
              <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(seg.id)}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
