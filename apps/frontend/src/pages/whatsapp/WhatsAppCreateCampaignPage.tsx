import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, Send } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrencyInr } from '@/utils/format';

interface AudienceEstimate {
  totalContacts: number;
  eligibleCount: number;
  missingConsentCount: number;
  invalidIdentifierCount: number;
  suppressedCount: number;
  estimatedCostInr: number;
}

export function WhatsAppCreateCampaignPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [objective, setObjective] = useState('Lead Generation');
  const [accountId, setAccountId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [tagId, setTagId] = useState('');
  const [dailyLimit, setDailyLimit] = useState('');
  const [ratePerSec, setRatePerSec] = useState('20');
  const [varMap, setVarMap] = useState<Record<string, string>>({ '1': '{{first_name}}' });
  const [estimate, setEstimate] = useState<AudienceEstimate | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['whatsapp-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>(
        '/whatsapp/accounts',
      );
      return res.data.data;
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['whatsapp-templates', accountId, 'APPROVED'],
    queryFn: async () => {
      const params = new URLSearchParams({ status: 'APPROVED' });
      if (accountId) params.set('accountId', accountId);
      const res = await apiClient.get<{
        data: Array<{ id: string; name: string; language: string; bodyText: string; variablesCount: number }>;
      }>(`/whatsapp/templates?${params.toString()}`);
      return res.data.data;
    },
  });

  const segmentsQuery = useQuery({
    queryKey: ['segments'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Array<{ id: string; name: string }> }>('/segments');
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

  useEffect(() => {
    if (!accountId && accountsQuery.data?.[0]?.id) {
      setAccountId(accountsQuery.data[0].id);
    }
  }, [accountsQuery.data, accountId]);

  const estimateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ data: AudienceEstimate }>(
        '/whatsapp/campaigns/estimate',
        {
          segmentId: segmentId || null,
          tagIds: tagId ? [tagId] : [],
        },
      );
      return res.data.data;
    },
    onSuccess: (data) => setEstimate(data),
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post('/whatsapp/campaigns', {
        name,
        description,
        objective,
        whatsappAccountId: accountId,
        whatsappTemplateId: templateId,
        segmentId: segmentId || null,
        tagIds: tagId ? [tagId] : [],
        templateVariables: varMap,
        dailyLimit: dailyLimit ? Number(dailyLimit) : null,
        sendingRatePerSec: Number(ratePerSec) || 20,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('WhatsApp campaign saved as DRAFT');
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-campaigns'] });
      navigate('/whatsapp/campaigns');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const selectedTemplate = templatesQuery.data?.find((t) => t.id === templateId);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Create WhatsApp Campaign</h1>
        <p className="text-xs text-muted-foreground">
          Target opted-in WhatsApp contacts using Meta-approved templates and rate-limited BullMQ queues.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Campaign Configuration</CardTitle>
            <CardDescription>Select WhatsApp Business account, approved template, and target audience.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Campaign Name *</Label>
                <Input
                  placeholder="Delhi NCR Web Development Offer"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Objective</Label>
                <Input value={objective} onChange={(e) => setObjective(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>WhatsApp Account *</Label>
                <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">Choose account...</option>
                  {accountsQuery.data?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Approved Template *</Label>
                <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="">Choose approved template...</option>
                  {templatesQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.language})
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {selectedTemplate && selectedTemplate.variablesCount > 0 && (
              <div className="space-y-2 rounded-md border p-3">
                <Label className="text-xs">Dynamic Template Variables</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Array.from({ length: selectedTemplate.variablesCount }).map((_, idx) => {
                    const key = String(idx + 1);
                    return (
                      <div key={key} className="space-y-1">
                        <Label className="text-[11px] font-mono">{`Variable {{${key}}}`}</Label>
                        <Input
                          value={varMap[key] || '{{first_name}}'}
                          onChange={(e) =>
                            setVarMap((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Target Segment</Label>
                <Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
                  <option value="">All Opted-in Contacts</option>
                  {segmentsQuery.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Filter by Contact Tag</Label>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Sending Cap / Limit (optional)</Label>
                <Input
                  type="number"
                  placeholder="Unlimited"
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Rate Limit (messages / sec)</Label>
                <Input
                  type="number"
                  value={ratePerSec}
                  onChange={(e) => setRatePerSec(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => estimateMutation.mutate()}
                disabled={estimateMutation.isPending}
              >
                <Calculator className="h-3.5 w-3.5" />
                Calculate Eligible Recipients
              </Button>
              <Button
                type="button"
                disabled={!name.trim() || !accountId || !templateId || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                <Send className="h-3.5 w-3.5" />
                {createMutation.isPending ? 'Creating...' : 'Save Draft Campaign'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Pre-Send Eligibility Breakdown</CardTitle>
              <CardDescription>Computed from consent & suppression tables</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {estimate ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Matching Contacts</span>
                    <span className="font-semibold">{estimate.totalContacts}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-600">Eligible Opted-in Recipients</span>
                    <Badge variant="success">{estimate.eligibleCount}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Missing WhatsApp Consent</span>
                    <span>{estimate.missingConsentCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Invalid Phone Numbers</span>
                    <span>{estimate.invalidIdentifierCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-destructive">Suppressed Contacts</span>
                    <span>{estimate.suppressedCount}</span>
                  </div>
                  <div className="flex justify-between border-t pt-2 font-semibold">
                    <span>Estimated Cost</span>
                    <span>{formatCurrencyInr(estimate.estimatedCostInr)}</span>
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground py-4">
                  Click "Calculate Eligible Recipients" to preview exclusions and estimated charges.
                </p>
              )}
            </CardContent>
          </Card>

          {selectedTemplate && (
            <Card>
              <CardHeader>
                <CardTitle>Selected Template Preview</CardTitle>
              </CardHeader>
              <CardContent className="text-xs whitespace-pre-wrap rounded border bg-emerald-500/5 p-3 m-5 mt-0">
                {selectedTemplate.bodyText}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
