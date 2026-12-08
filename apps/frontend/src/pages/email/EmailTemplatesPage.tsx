import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Palette, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

interface EmailTemplateRow {
  id: string;
  name: string;
  category: string;
  subject: string;
  previewText: string | null;
  htmlContent: string;
  isSystem: boolean;
}

export function EmailTemplatesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [previewTpl, setPreviewTpl] = useState<EmailTemplateRow | null>(null);

  const templatesQuery = useQuery({
    queryKey: ['email-templates', search],
    queryFn: async () => {
      const res = await apiClient.get<{ data: EmailTemplateRow[] }>(
        `/email/templates?search=${encodeURIComponent(search)}`,
      );
      return res.data.data;
    },
  });

  const seedMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post<{ data: { seededCount: number } }>(
        '/email/templates/seed-defaults',
      );
      return res.data.data;
    },
    onSuccess: (d) => {
      toast.success(`Loaded ${d.seededCount} ready-made Radhix templates`);
      void queryClient.invalidateQueries({ queryKey: ['email-templates'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/email/templates/${id}`);
    },
    onSuccess: () => {
      toast.success('Template archived');
      void queryClient.invalidateQueries({ queryKey: ['email-templates'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Email Templates</h1>
          <p className="text-xs text-muted-foreground">
            Ready-made Radhix service templates and custom templates crafted in the visual builder.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => seedMutation.mutate()}
            disabled={seedMutation.isPending}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load 10 Ready Templates
          </Button>
          <Button size="sm" asChild>
            <Link to="/email/builder">
              <Plus className="h-3.5 w-3.5" />
              Open Email Builder
            </Link>
          </Button>
        </div>
      </div>

      <div className="relative w-full sm:w-72">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search templates..."
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {templatesQuery.data?.length ? (
          templatesQuery.data.map((tpl) => (
            <Card key={tpl.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-sm">{tpl.name}</CardTitle>
                  <Badge variant={tpl.isSystem ? 'secondary' : 'outline'}>
                    {tpl.category}
                  </Badge>
                </div>
                <CardDescription className="line-clamp-1">{tpl.subject}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPreviewTpl(tpl)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/email/builder/${tpl.id}`}>
                    <Palette className="h-3.5 w-3.5" />
                    Edit in Builder
                  </Link>
                </Button>
                {!tpl.isSystem && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteMutation.mutate(tpl.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </CardContent>
            </Card>
          ))
        ) : (
          <Card className="sm:col-span-2 lg:col-span-3">
            <CardContent className="py-10 text-center text-xs text-muted-foreground">
              No email templates loaded yet. Click "Load 10 Ready Templates" or create one in the Email Builder.
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={Boolean(previewTpl)} onOpenChange={() => setPreviewTpl(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{previewTpl?.name}</DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground mb-2">
            Subject: <strong>{previewTpl?.subject}</strong>
          </div>
          <iframe
            title="Email Preview"
            srcDoc={previewTpl?.htmlContent || ''}
            sandbox=""
            className="h-[440px] w-full rounded border bg-white"
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
