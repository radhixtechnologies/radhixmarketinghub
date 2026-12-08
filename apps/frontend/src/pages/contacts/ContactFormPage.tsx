import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CreateContactInput, createContactSchema } from '@radhix/validation';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export function ContactFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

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
        data: Array<{ id: string; firstName: string; lastName: string }>;
      }>('/contacts/assignees');
      return res.data.data;
    },
  });

  const existingQuery = useQuery({
    queryKey: ['contact', id],
    queryFn: async () => {
      const res = await apiClient.get<{ data: Record<string, unknown> }>(`/contacts/${id}`);
      return res.data.data;
    },
    enabled: isEdit,
  });

  const form = useForm<CreateContactInput>({
    resolver: zodResolver(createContactSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      companyName: '',
      phone: '',
      email: '',
      website: '',
      city: '',
      state: '',
      country: 'India',
      leadSource: '',
      interestedService: '',
      leadStatus: 'NEW',
      assignedToId: '',
      notes: '',
      tagIds: [],
      customFields: [],
      whatsappConsentStatus: 'UNKNOWN',
      emailConsentStatus: 'UNKNOWN',
      consentSource: '',
      consentEvidence: '',
      allowDuplicate: false,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'customFields',
  });

  useEffect(() => {
    const c = existingQuery.data as {
      firstName?: string;
      lastName?: string;
      companyName?: string;
      phone?: string;
      email?: string;
      website?: string;
      city?: string;
      state?: string;
      country?: string;
      leadSource?: string;
      interestedService?: string;
      leadStatus?: CreateContactInput['leadStatus'];
      assignedToId?: string;
      notes?: string;
      tags?: Array<{ tag: { id: string } }>;
      customFields?: Array<{
        fieldKey: string;
        fieldName: string;
        fieldType: 'text' | 'number' | 'date' | 'url' | 'boolean';
        value: string;
      }>;
      consents?: Array<{ channel: string; status: 'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN'; source?: string; evidence?: string }>;
    } | undefined;
    if (!c) return;
    const wa = c.consents?.find((x) => x.channel === 'WHATSAPP');
    const em = c.consents?.find((x) => x.channel === 'EMAIL');
    form.reset({
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      companyName: c.companyName || '',
      phone: c.phone || '',
      email: c.email || '',
      website: c.website || '',
      city: c.city || '',
      state: c.state || '',
      country: c.country || 'India',
      leadSource: c.leadSource || '',
      interestedService: c.interestedService || '',
      leadStatus: c.leadStatus || 'NEW',
      assignedToId: c.assignedToId || '',
      notes: c.notes || '',
      tagIds: c.tags?.map((t) => t.tag.id) || [],
      customFields: c.customFields || [],
      whatsappConsentStatus: wa?.status || 'UNKNOWN',
      emailConsentStatus: em?.status || 'UNKNOWN',
      consentSource: wa?.source || em?.source || '',
      consentEvidence: wa?.evidence || em?.evidence || '',
      allowDuplicate: false,
    });
  }, [existingQuery.data, form]);

  const onSubmit = async (values: CreateContactInput) => {
    setDuplicateError(null);
    try {
      if (isEdit) {
        await apiClient.patch(`/contacts/${id}`, values);
        toast.success('Contact updated');
        void queryClient.invalidateQueries({ queryKey: ['contact', id] });
        navigate(`/contacts/${id}`);
      } else {
        const res = await apiClient.post<{ data: { id: string } }>('/contacts', values);
        toast.success('Contact created');
        void queryClient.invalidateQueries({ queryKey: ['contacts'] });
        navigate(`/contacts/${res.data.data.id}`);
      }
    } catch (err) {
      const msg = getApiErrorMessage(err);
      if (msg.toLowerCase().includes('duplicate')) {
        setDuplicateError(msg);
      } else {
        toast.error(msg);
      }
    }
  };

  const selectedTags = new Set(form.watch('tagIds') || []);

  const toggleTag = (tagId: string) => {
    const next = new Set(selectedTags);
    if (next.has(tagId)) next.delete(tagId);
    else next.add(tagId);
    form.setValue('tagIds', Array.from(next));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          {isEdit ? 'Edit Contact' : 'Add Contact'}
        </h1>
        <p className="text-xs text-muted-foreground">
          Store lead details, custom fields, and channel-isolated WhatsApp & Email consent.
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {duplicateError && (
          <Alert variant="warning">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{duplicateError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  form.setValue('allowDuplicate', true);
                  void form.handleSubmit(onSubmit)();
                }}
              >
                Create Anyway
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Contact Details</CardTitle>
            <CardDescription>Primary identity and lead qualification attributes</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>First Name *</Label>
              <Input {...form.register('firstName')} />
              {form.formState.errors.firstName && (
                <p className="text-xs text-destructive">{form.formState.errors.firstName.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Last Name</Label>
              <Input {...form.register('lastName')} />
            </div>
            <div className="space-y-1">
              <Label>Company Name</Label>
              <Input {...form.register('companyName')} />
            </div>
            <div className="space-y-1">
              <Label>Website</Label>
              <Input placeholder="https://example.com" {...form.register('website')} />
            </div>
            <div className="space-y-1">
              <Label>Phone Number (E.164 / IN)</Label>
              <Input placeholder="+919876543210" {...form.register('phone')} />
            </div>
            <div className="space-y-1">
              <Label>Email Address</Label>
              <Input type="email" placeholder="lead@company.com" {...form.register('email')} />
            </div>
            <div className="space-y-1">
              <Label>City</Label>
              <Input {...form.register('city')} />
            </div>
            <div className="space-y-1">
              <Label>State</Label>
              <Input {...form.register('state')} />
            </div>
            <div className="space-y-1">
              <Label>Country</Label>
              <Input {...form.register('country')} />
            </div>
            <div className="space-y-1">
              <Label>Lead Source</Label>
              <Input placeholder="Website, LinkedIn, Referral..." {...form.register('leadSource')} />
            </div>
            <div className="space-y-1">
              <Label>Interested Service</Label>
              <Input placeholder="Website Development, CRM Software..." {...form.register('interestedService')} />
            </div>
            <div className="space-y-1">
              <Label>Lead Status</Label>
              <Select {...form.register('leadStatus')}>
                <option value="NEW">New</option>
                <option value="CONTACTED">Contacted</option>
                <option value="QUALIFIED">Qualified</option>
                <option value="PROPOSAL_SENT">Proposal Sent</option>
                <option value="FOLLOW_UP">Follow-up</option>
                <option value="CONVERTED">Converted</option>
                <option value="LOST">Lost</option>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Assigned Employee</Label>
              <Select {...form.register('assignedToId')}>
                <option value="">Unassigned</option>
                {assigneesQuery.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Notes</Label>
              <Textarea {...form.register('notes')} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Channel Consent Management</CardTitle>
            <CardDescription>
              WhatsApp and Email consents are strictly isolated per channel.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>WhatsApp Marketing Consent</Label>
              <Select {...form.register('whatsappConsentStatus')}>
                <option value="UNKNOWN">Unknown (Do Not Send Promotional)</option>
                <option value="OPTED_IN">Opted In</option>
                <option value="OPTED_OUT">Opted Out</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Email Marketing Consent</Label>
              <Select {...form.register('emailConsentStatus')}>
                <option value="UNKNOWN">Unknown (Do Not Send Promotional)</option>
                <option value="OPTED_IN">Opted In / Subscribed</option>
                <option value="OPTED_OUT">Opted Out / Unsubscribed</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Consent Source</Label>
              <Input placeholder="Website Inquiry Form, Written Consent..." {...form.register('consentSource')} />
            </div>
            <div className="space-y-1">
              <Label>Consent Evidence / Reference</Label>
              <Input placeholder="Form ID or timestamp reference" {...form.register('consentEvidence')} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tags & Custom Fields</CardTitle>
            <CardDescription>Categorize contact interests and custom metadata</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {tagsQuery.data?.map((tag) => {
                const active = selectedTags.has(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 font-medium text-primary'
                        : 'text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-2 border-t">
              <div className="flex items-center justify-between">
                <Label>Custom Fields</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    append({ fieldKey: '', fieldName: '', fieldType: 'text', value: '' })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Field
                </Button>
              </div>
              {fields.map((field, idx) => (
                <div key={field.id} className="grid gap-2 sm:grid-cols-4 items-center">
                  <Input
                    placeholder="Key (e.g. gst_no)"
                    {...form.register(`customFields.${idx}.fieldKey`)}
                  />
                  <Input
                    placeholder="Display Name"
                    {...form.register(`customFields.${idx}.fieldName`)}
                  />
                  <Input
                    placeholder="Value"
                    {...form.register(`customFields.${idx}.value`)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => remove(idx)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate('/contacts')}>
            Cancel
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Saving...' : isEdit ? 'Save Contact' : 'Create Contact'}
          </Button>
        </div>
      </form>
    </div>
  );
}
