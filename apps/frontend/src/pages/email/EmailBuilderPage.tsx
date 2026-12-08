import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Code,
  Columns,
  Image as ImageIcon,
  Monitor,
  Save,
  Smartphone,
  Trash2,
  Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

type BlockType =
  | 'heading'
  | 'text'
  | 'image'
  | 'button'
  | 'divider'
  | 'spacer'
  | 'social'
  | 'footer'
  | 'unsubscribe';

interface BuilderBlock {
  id: string;
  type: BlockType;
  content?: string;
  url?: string;
  alt?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  align?: 'left' | 'center' | 'right';
  padding?: number;
  height?: number;
}

const PALETTE: Array<{ type: BlockType; label: string; defaultBlock: Omit<BuilderBlock, 'id'> }> = [
  {
    type: 'heading',
    label: 'Heading',
    defaultBlock: {
      type: 'heading',
      content: 'Hello {{first_name|Partner}}, Welcome to Radhix!',
      fontSize: 22,
      color: '#111827',
      backgroundColor: '#ffffff',
      align: 'left',
      padding: 18,
    },
  },
  {
    type: 'text',
    label: 'Text Block',
    defaultBlock: {
      type: 'text',
      content: 'Share tailored value propositions for {{company_name|your organization}} regarding {{service|our solutions}}.',
      fontSize: 15,
      color: '#374151',
      backgroundColor: '#ffffff',
      align: 'left',
      padding: 14,
    },
  },
  {
    type: 'image',
    label: 'Image',
    defaultBlock: {
      type: 'image',
      url: 'https://placehold.co/560x200/4f46e5/ffffff?text=Radhix+Technologies',
      alt: 'Radhix Technologies Banner',
      backgroundColor: '#ffffff',
      align: 'center',
      padding: 12,
    },
  },
  {
    type: 'button',
    label: 'CTA Button',
    defaultBlock: {
      type: 'button',
      content: 'Schedule a Demo',
      url: 'https://radhix.com/contact',
      color: '#4f46e5',
      backgroundColor: '#ffffff',
      align: 'left',
      padding: 16,
    },
  },
  {
    type: 'divider',
    label: 'Divider',
    defaultBlock: { type: 'divider', backgroundColor: '#ffffff', padding: 12 },
  },
  {
    type: 'spacer',
    label: 'Spacer',
    defaultBlock: { type: 'spacer', backgroundColor: '#ffffff', height: 24 },
  },
  {
    type: 'social',
    label: 'Social Links',
    defaultBlock: { type: 'social', backgroundColor: '#f9fafb', align: 'center', padding: 14 },
  },
  {
    type: 'footer',
    label: 'Footer',
    defaultBlock: {
      type: 'footer',
      content: 'Radhix Technologies (Pvt Ltd) · The Next Technology Frontier · Delhi NCR, India',
      backgroundColor: '#f9fafb',
      align: 'center',
      padding: 14,
    },
  },
  {
    type: 'unsubscribe',
    label: 'Unsubscribe Link',
    defaultBlock: { type: 'unsubscribe', backgroundColor: '#f9fafb', align: 'center', padding: 10 },
  },
];

function compileBlocksToHtml(blocks: BuilderBlock[]): string {
  const rows = blocks
    .map((block) => {
      const bg = block.backgroundColor || '#ffffff';
      const pad = block.padding ?? 16;
      const align = block.align || 'left';
      const color = block.color || '#1f2937';

      switch (block.type) {
        case 'heading':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:${block.fontSize || 22}px;font-weight:700;color:${color};line-height:1.3;">${block.content || ''}</td></tr>`;
        case 'text':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:${block.fontSize || 15}px;color:${color};line-height:1.6;">${(block.content || '').replace(/\n/g, '<br/>')}</td></tr>`;
        case 'image':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;"><img src="${block.url || ''}" alt="${block.alt || 'Image'}" style="max-width:100%;height:auto;border-radius:6px;display:block;" /></td></tr>`;
        case 'button':
          return `<tr><td align="${align}" style="background:${bg};padding:${pad}px 24px;"><a href="${block.url || 'https://radhix.com'}" style="display:inline-block;padding:12px 24px;background:${block.color || '#4f46e5'};color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:600;text-decoration:none;border-radius:6px;">${block.content || 'Learn More'}</a></td></tr>`;
        case 'divider':
          return `<tr><td style="background:${bg};padding:${pad}px 24px;"><hr style="border:none;border-top:1px solid #e5e7eb;margin:0;" /></td></tr>`;
        case 'spacer':
          return `<tr><td style="height:${block.height || 24}px;line-height:${block.height || 24}px;background:${bg};">&nbsp;</td></tr>`;
        case 'social':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:13px;color:#4f46e5;"><a href="https://radhix.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">Website</a> · <a href="https://linkedin.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">LinkedIn</a> · <a href="https://instagram.com" style="color:#4f46e5;text-decoration:none;margin:0 8px;">Instagram</a></td></tr>`;
        case 'footer':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;line-height:1.5;">${block.content || 'Radhix Technologies (Pvt Ltd)'}</td></tr>`;
        case 'unsubscribe':
          return `<tr><td align="center" style="background:${bg};padding:${pad}px 24px;font-family:Arial,sans-serif;font-size:12px;color:#6b7280;">No longer wish to receive updates? <a href="{{unsubscribe_url}}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe</a></td></tr>`;
      }
    })
    .join('');

  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f3f4f6;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;">${rows}</table></td></tr></table></body></html>`;
}

export function EmailBuilderPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState('Custom Radhix Campaign Template');
  const [category, setCategory] = useState('MARKETING');
  const [subject, setSubject] = useState('Technology Solutions for {{company_name|Your Business}}');
  const [previewText, setPreviewText] = useState('Radhix Technologies — The Next Technology Frontier');
  const [blocks, setBlocks] = useState<BuilderBlock[]>([
    { ...PALETTE[0].defaultBlock, id: 'init-1' },
    { ...PALETTE[1].defaultBlock, id: 'init-2' },
    { ...PALETTE[3].defaultBlock, id: 'init-3' },
    { ...PALETTE[7].defaultBlock, id: 'init-4' },
    { ...PALETTE[8].defaultBlock, id: 'init-5' },
  ]);
  const [selectedId, setSelectedId] = useState<string>('init-1');
  const [viewMode, setViewMode] = useState<'visual' | 'desktop' | 'mobile' | 'html'>('visual');
  const [htmlOverride, setHtmlOverride] = useState<string>('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const existingQuery = useQuery({
    queryKey: ['email-template', templateId],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: {
          name: string;
          category: string;
          subject: string;
          previewText: string | null;
          builderJson?: BuilderBlock[] | null;
          htmlContent: string;
        };
      }>(`/email/templates/${templateId}`);
      return res.data.data;
    },
    enabled: Boolean(templateId),
  });

  useEffect(() => {
    const t = existingQuery.data;
    if (!t) return;
    setName(t.name);
    setCategory(t.category);
    setSubject(t.subject);
    setPreviewText(t.previewText || '');
    if (Array.isArray(t.builderJson) && t.builderJson.length > 0) {
      setBlocks(t.builderJson);
      setSelectedId(t.builderJson[0].id);
    } else {
      setHtmlOverride(t.htmlContent);
      setViewMode('html');
    }
  }, [existingQuery.data]);

  const compiledHtml = htmlOverride || compileBlocksToHtml(blocks);

  const addBlock = (type: BlockType) => {
    const def = PALETTE.find((p) => p.type === type)!;
    const next: BuilderBlock = {
      ...def.defaultBlock,
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setBlocks((prev) => [...prev, next]);
    setSelectedId(next.id);
    setHtmlOverride('');
  };

  const updateSelected = (patch: Partial<BuilderBlock>) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === selectedId ? { ...b, ...patch } : b)),
    );
    setHtmlOverride('');
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    setBlocks(copy);
    setHtmlOverride('');
  };

  const uploadImageMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<{ data: { publicUrl: string } }>(
        '/email/templates/media',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      return res.data.data.publicUrl;
    },
    onSuccess: (url) => {
      updateSelected({ url });
      toast.success('Image uploaded');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name,
        category,
        subject,
        previewText,
        builderJson: blocks,
        htmlContent: compiledHtml,
      };
      if (templateId) {
        await apiClient.patch(`/email/templates/${templateId}`, payload);
      } else {
        await apiClient.post('/email/templates', payload);
      }
    },
    onSuccess: () => {
      toast.success('Email template saved');
      void queryClient.invalidateQueries({ queryKey: ['email-templates'] });
      navigate('/email/templates');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const selectedBlock = blocks.find((b) => b.id === selectedId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Visual Email Builder</h1>
          <p className="text-xs text-muted-foreground">
            Drag blocks, customize styling, preview Desktop/Mobile, or edit responsive HTML source.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={viewMode === 'visual' ? 'default' : 'outline'}
            onClick={() => setViewMode('visual')}
          >
            <Columns className="h-3.5 w-3.5" />
            Builder
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'desktop' ? 'default' : 'outline'}
            onClick={() => setViewMode('desktop')}
          >
            <Monitor className="h-3.5 w-3.5" />
            Desktop
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'mobile' ? 'default' : 'outline'}
            onClick={() => setViewMode('mobile')}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Mobile
          </Button>
          <Button
            size="sm"
            variant={viewMode === 'html' ? 'default' : 'outline'}
            onClick={() => {
              if (!htmlOverride) setHtmlOverride(compiledHtml);
              setViewMode('html');
            }}
          >
            <Code className="h-3.5 w-3.5" />
            HTML Source
          </Button>
          <Button size="sm" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            <Save className="h-3.5 w-3.5" />
            Save Template
          </Button>
        </div>
      </div>

      {/* Template Meta */}
      <Card>
        <CardContent className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label>Template Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="MARKETING">Marketing</option>
              <option value="PRODUCT">Product</option>
              <option value="FOLLOW_UP">Follow-up</option>
              <option value="NEWSLETTER">Newsletter</option>
              <option value="ONBOARDING">Onboarding</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Default Subject Line</Label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Preview Text</Label>
            <Input value={previewText} onChange={(e) => setPreviewText(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Block Palette */}
        <Card className="lg:col-span-3">
          <CardHeader className="p-4 border-b">
            <CardTitle className="text-sm">Email Components</CardTitle>
          </CardHeader>
          <CardContent className="p-3 space-y-2">
            {PALETTE.map((item) => (
              <button
                key={item.type}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('paletteType', item.type);
                }}
                onClick={() => addBlock(item.type)}
                className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-xs font-medium hover:bg-accent transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Type className="h-3.5 w-3.5 text-primary" />
                  {item.label}
                </span>
                <span className="text-[10px] text-muted-foreground">+ Add</span>
              </button>
            ))}

            <div className="pt-3 border-t text-[11px] text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Dynamic Variables</p>
              <p className="font-mono">
                {'{{first_name}}'}, {'{{last_name}}'}, {'{{company_name}}'}, {'{{email}}'}, {'{{phone}}'}, {'{{city}}'}, {'{{service}}'}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Center: Visual Canvas / Previews / HTML */}
        <Card className="lg:col-span-6">
          <CardContent
            className="p-4 min-h-[500px]"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const paletteType = e.dataTransfer.getData('paletteType') as BlockType;
              if (paletteType) {
                addBlock(paletteType);
              }
            }}
          >
            {viewMode === 'visual' && (
              <div className="space-y-2">
                {blocks.map((block, idx) => (
                  <div
                    key={block.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      if (dragIndex === null || dragIndex === idx) return;
                      const copy = [...blocks];
                      const [moved] = copy.splice(dragIndex, 1);
                      copy.splice(idx, 0, moved);
                      setBlocks(copy);
                      setDragIndex(null);
                      setHtmlOverride('');
                    }}
                    onClick={() => setSelectedId(block.id)}
                    className={`rounded-md border p-3 cursor-pointer transition-colors ${
                      selectedId === block.id
                        ? 'border-primary ring-1 ring-primary'
                        : 'hover:border-primary/40'
                    }`}
                    style={{ backgroundColor: block.backgroundColor || undefined }}
                  >
                    <div className="flex items-center justify-between mb-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <span>{block.type}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(idx, -1);
                          }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(idx, 1);
                          }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBlocks((prev) => prev.filter((b) => b.id !== block.id));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </button>
                      </div>
                    </div>
                    <div className="text-xs">
                      {block.type === 'image' ? (
                        <img
                          src={block.url}
                          alt={block.alt}
                          className="max-h-36 rounded mx-auto"
                        />
                      ) : block.type === 'button' ? (
                        <span
                          className="inline-block rounded px-4 py-1.5 text-white font-medium"
                          style={{ backgroundColor: block.color || '#4f46e5' }}
                        >
                          {block.content}
                        </span>
                      ) : block.type === 'divider' ? (
                        <hr />
                      ) : block.type === 'spacer' ? (
                        <div className="text-center text-muted-foreground">
                          Spacer ({block.height || 24}px)
                        </div>
                      ) : block.type === 'unsubscribe' ? (
                        <span className="underline text-primary">Unsubscribe Link</span>
                      ) : block.type === 'social' ? (
                        <span className="text-primary">Website · LinkedIn · Instagram</span>
                      ) : (
                        <p className="whitespace-pre-wrap" style={{ color: block.color }}>
                          {block.content}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(viewMode === 'desktop' || viewMode === 'mobile') && (
              <div className="flex justify-center bg-muted/40 p-4 rounded-md">
                <iframe
                  title="Email Live Preview"
                  srcDoc={compiledHtml}
                  sandbox=""
                  style={{ width: viewMode === 'mobile' ? '375px' : '600px', height: '500px' }}
                  className="rounded border bg-white shadow-sm"
                />
              </div>
            )}

            {viewMode === 'html' && (
              <Textarea
                className="min-h-[480px] font-mono text-xs"
                value={htmlOverride || compiledHtml}
                onChange={(e) => setHtmlOverride(e.target.value)}
              />
            )}
          </CardContent>
        </Card>

        {/* Right: Block Inspector */}
        <Card className="lg:col-span-3">
          <CardHeader className="p-4 border-b">
            <CardTitle className="text-sm">Block Styling & Content</CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            {selectedBlock ? (
              <>
                {(selectedBlock.type === 'heading' ||
                  selectedBlock.type === 'text' ||
                  selectedBlock.type === 'button' ||
                  selectedBlock.type === 'footer') && (
                  <div className="space-y-1">
                    <Label>Text / Label</Label>
                    <Textarea
                      value={selectedBlock.content || ''}
                      onChange={(e) => updateSelected({ content: e.target.value })}
                    />
                  </div>
                )}

                {(selectedBlock.type === 'button' || selectedBlock.type === 'image') && (
                  <div className="space-y-1">
                    <Label>{selectedBlock.type === 'image' ? 'Image URL' : 'Target Link URL'}</Label>
                    <Input
                      value={selectedBlock.url || ''}
                      onChange={(e) => updateSelected({ url: e.target.value })}
                    />
                  </div>
                )}

                {selectedBlock.type === 'image' && (
                  <div className="space-y-1">
                    <Label className="flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Upload Image
                    </Label>
                    <Input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadImageMutation.mutate(file);
                      }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Accent / Text Color</Label>
                    <Input
                      type="color"
                      value={selectedBlock.color || '#1f2937'}
                      onChange={(e) => updateSelected({ color: e.target.value })}
                      className="h-8 p-1"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Background Color</Label>
                    <Input
                      type="color"
                      value={selectedBlock.backgroundColor || '#ffffff'}
                      onChange={(e) => updateSelected({ backgroundColor: e.target.value })}
                      className="h-8 p-1"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Alignment</Label>
                    <Select
                      value={selectedBlock.align || 'left'}
                      onChange={(e) =>
                        updateSelected({ align: e.target.value as 'left' | 'center' | 'right' })
                      }
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Padding (px)</Label>
                    <Input
                      type="number"
                      value={selectedBlock.padding ?? 16}
                      onChange={(e) => updateSelected({ padding: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">Select a block on the canvas to customize it.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
