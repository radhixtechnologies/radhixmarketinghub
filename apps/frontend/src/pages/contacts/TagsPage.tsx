import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag as TagIcon, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface TagItem {
  id: string;
  name: string;
  color: string;
  description: string | null;
  isSystem: boolean;
  contactCount: number;
}

export function TagsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [color, setColor] = useState('#4f46e5');
  const [description, setDescription] = useState('');

  const tagsQuery = useQuery({
    queryKey: ['tags'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: TagItem[] }>('/tags');
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/tags', { name, color, description });
    },
    onSuccess: () => {
      setName('');
      setDescription('');
      toast.success('Tag created');
      void queryClient.invalidateQueries({ queryKey: ['tags'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/tags/${id}`);
    },
    onSuccess: () => {
      toast.success('Tag removed');
      void queryClient.invalidateQueries({ queryKey: ['tags'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Contact Tags</h1>
        <p className="text-xs text-muted-foreground">
          Organize prospects by service line, region, and funnel stage.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Create Custom Tag</CardTitle>
          <CardDescription>Add custom tags in addition to Radhix default tags.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label>Tag Name</Label>
            <Input
              placeholder="SaaS Enterprise"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Color</Label>
            <Input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-9 p-1"
            />
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Input
              placeholder="Optional description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <Button
            disabled={!name.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            <Plus className="h-3.5 w-3.5" />
            Create Tag
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tagsQuery.data?.map((tag) => (
          <Card key={tag.id}>
            <CardContent className="p-4 flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: tag.color }}
                  />
                  <span className="text-sm font-semibold">{tag.name}</span>
                  {tag.isSystem && <Badge variant="secondary">Default</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{tag.description || '—'}</p>
                <p className="text-[11px] font-medium text-primary flex items-center gap-1">
                  <TagIcon className="h-3 w-3" />
                  {tag.contactCount} contact(s)
                </p>
              </div>
              {!tag.isSystem && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteMutation.mutate(tag.id)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
