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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrencyInr } from '@/utils/format';

interface EmailAudienceEstimate {
  totalContacts: number;
  eligibleCount: number;
  missingConsentCount: number;
  invalidIdentifierCount: number;
  suppressedCount: number;
  estimatedCostInr: number;
}

export function EmailCreateCampaignPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [accountId, setAccountId] = useState('');
  const [senderName, setSenderName] = useState('Radhix Technologies');
  const [senderEmail, setSenderEmail] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [htmlContent, setHtmlContent] = useState('<p>Hello {{first_name|there}},</p><p>Explore Radhix Technologies solutions.</p>');
  const [segmentId, setSegmentId] = useState('');
  const [tagId, setTagId] = useState('');
  const [trackOpens, setTrackOpens] = useState(true);
  const [trackClicks, setTrackClicks] = useState(true);
  const [utmCampaign, setUtmCampaign] = useState('');
  const [estimate, setEstimate] = useState<EmailAudienceEstimate | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['email-accounts'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{ id: string; name: string; senderEmail: string; senderName: string }>;
      }>('/email/accounts');
      return res.data.data;
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['email-templates'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: Array<{
          id: string;
          name: string;
          subject: string;
          previewText: string | null;
          htmlContent: string;
        }>;
      }>('/email/templates');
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
    const first = accountsQuery.data?.[0];
    if (first && !accountId) {
      setAccountId(first.id);
      setSenderEmail(first.senderEmail);
      setSenderName(first.senderName);
    }
  }, [accountsQuery.data, accountId]);

  const handleTemplateSelect = (id: string) => {
    setTemplateId(id);
    const tpl = templatesQuery.data?.find((t) => t.id === id);
    if (tpl) {
      setSubject(tpl.subject);
      setPreviewText(tpl.previewText || '');
      setHtmlContent(tpl.htmlContent);
    }
  };

  const estimateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ data: EmailAudienceEstimate }>(
        '/email/campaigns/estimate',
        { segmentId: segmentId || null, tagIds: tagId ? [tagId] : [] },
      );
      return res.data.data;
    },
    onSuccess: (data) => setEstimate(data),
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/email/campaigns', {
        name,
        emailAccountId: accountId,
        emailTemplateId: templateId || null,
        subject,
        previewText,
        senderName,
        senderEmail,
        htmlContent,
        segmentId: segmentId || null,
        tagIds: tagId ? [tagId] : [],
        trackOpens,
        trackClicks,
        utmCampaign,
      });
    },
    onSuccess: () => {
      toast.success('Email campaign saved as DRAFT');
      void queryClient.invalidateQueries({ queryKey: ['email-campaigns'] });
      navigate('/email/campaigns');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Create Email Campaign</h1>
        <p className="text-xs text-muted-foreground">
          Each subscriber receives an individual personalized email with a signed unsubscribe link.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Email Campaign Details</CardTitle>
            <CardDescription>Configure sender, template, dynamic HTML, and audience targeting.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Campaign Name *</Label>
                <Input placeholder="Q1 CRM Product Launch" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Amazon SES Account *</Label>
                <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">Choose SES account...</option>
                  {accountsQuery.data?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.senderEmail})
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Sender Name *</Label>
                <Input value={senderName} onChange={(e) => setSenderName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Sender Email *</Label>
                <Input type="email" value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Load From Template</Label>
              <Select value={templateId} onChange={(e) => handleTemplateSelect(e.target.value)}>
                <option value="">Custom HTML / Write from scratch</option>
                {templatesQuery.data?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Subject Line *</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Preview Text</Label>
                <Input value={previewText} onChange={(e) => setPreviewText(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Email HTML Content (supports {'{{first_name}}'}, {'{{company_name}}'}, {'{{service}}'})</Label>
              <Textarea
                className="min-h-[180px] font-mono text-xs"
                value={htmlContent}
                onChange={(e) => setHtmlContent(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Target Segment</Label>
                <Select value={segmentId} onChange={(e) => setSegmentId(e.target.value)}>
                  <option value="">All Subscribed Contacts</option>
                  {segmentsQuery.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Contact Tag</Label>
                <Select value={tagId} onChange={(e) => setTagId(e.target.value)}>
                  <option value="">Any Tag</option>
                  {tagsQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label>UTM Campaign Slug</Label>
                <Input placeholder="q1-crm-launch" value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-md border p-2.5 text-xs">
                <span>Track Opens (SES Configuration Set)</span>
                <Switch checked={trackOpens} onCheckedChange={setTrackOpens} />
              </div>
              <div className="flex items-center justify-between rounded-md border p-2.5 text-xs">
                <span>Track Clicks & UTM Attribution</span>
                <Switch checked={trackClicks} onCheckedChange={setTrackClicks} />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => estimateMutation.mutate()}>
                <Calculator className="h-3.5 w-3.5" />
                Calculate Eligible Subscribers
              </Button>
              <Button
                disabled={!name.trim() || !subject.trim() || !accountId || !senderEmail || createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                <Send className="h-3.5 w-3.5" />
                Save Email Campaign
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Eligibility Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {estimate ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Matching</span>
                    <span className="font-semibold">{estimate.totalContacts}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-600">Eligible Subscribers</span>
                    <Badge variant="success">{estimate.eligibleCount}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Missing Email Consent</span>
                    <span>{estimate.missingConsentCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Invalid Emails</span>
                    <span>{estimate.invalidIdentifierCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-destructive">Suppressed (Bounce/Unsub)</span>
                    <span>{estimate.suppressedCount}</span>
                  </div>
                  <div className="flex justify-between border-t pt-2 font-semibold">
                    <span>Estimated SES Cost</span>
                    <span>{formatCurrencyInr(estimate.estimatedCostInr)}</span>
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground py-4">
                  Click "Calculate Eligible Subscribers" to audit consent & suppression exclusions.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Live HTML Preview</CardTitle>
            </CardHeader>
            <CardContent>
              <iframe
                title="Campaign HTML Preview"
                srcDoc={htmlContent}
                sandbox=""
                className="h-64 w-full rounded border bg-white"
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
