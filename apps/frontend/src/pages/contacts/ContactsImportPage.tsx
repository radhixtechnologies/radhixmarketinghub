import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, getApiErrorMessage } from '@/api/client';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/format';

interface UploadResponse {
  id: string;
  fileName: string;
  totalRows: number;
  headers: string[];
  suggestedMapping: Record<string, string>;
  previewRows: Array<{ rowNumber: number; raw: Record<string, string> }>;
}

interface ValidationPreviewResponse {
  jobId: string;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  invalidRecords: Array<{ rowNumber: number; reasons: string[]; raw: Record<string, string> }>;
  duplicateRecords: Array<{ rowNumber: number; reason: string; raw: Record<string, string> }>;
}

interface ImportJobHistoryItem {
  id: string;
  fileName: string;
  status: string;
  totalRows: number;
  importedRows: number;
  invalidRows: number;
  duplicateRows: number;
  skippedRows: number;
  createdAt: string;
}

const TARGET_FIELDS = [
  { value: 'IGNORE', label: '— Ignore Column —' },
  { value: 'firstName', label: 'First Name *' },
  { value: 'lastName', label: 'Last Name' },
  { value: 'companyName', label: 'Company Name' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'email', label: 'Email Address' },
  { value: 'website', label: 'Website' },
  { value: 'city', label: 'City' },
  { value: 'state', label: 'State' },
  { value: 'country', label: 'Country' },
  { value: 'leadSource', label: 'Lead Source' },
  { value: 'interestedService', label: 'Interested Service' },
  { value: 'notes', label: 'Notes' },
];

export function ContactsImportPage() {
  const queryClient = useQueryClient();
  const [uploadData, setUploadData] = useState<UploadResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validationData, setValidationData] = useState<ValidationPreviewResponse | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<'SKIP' | 'CREATE_NEW'>('SKIP');
  const [whatsappConsent, setWhatsappConsent] = useState<'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN'>('UNKNOWN');
  const [emailConsent, setEmailConsent] = useState<'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN'>('UNKNOWN');
  const [selectedTagId, setSelectedTagId] = useState('');
  const [completedJob, setCompletedJob] = useState<ImportJobHistoryItem | null>(null);

  const historyQuery = useQuery({
    queryKey: ['import-jobs'],
    queryFn: async () => {
      const res = await apiClient.get<{ data: ImportJobHistoryItem[] }>('/imports');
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

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<{ data: UploadResponse }>('/imports/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data;
    },
    onSuccess: (data) => {
      setUploadData(data);
      setMapping(data.suggestedMapping);
      setValidationData(null);
      setCompletedJob(null);
      toast.success(`Parsed ${data.totalRows} rows from ${data.fileName}`);
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData) throw new Error('Upload a file first');
      const res = await apiClient.post<{ data: ValidationPreviewResponse }>(
        `/imports/${uploadData.id}/preview`,
        { columnMapping: mapping },
      );
      return res.data.data;
    },
    onSuccess: (data) => {
      setValidationData(data);
      toast.success('Validation complete. Review invalid and duplicate records before importing.');
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData) throw new Error('No active import job');
      const res = await apiClient.post<{ data: ImportJobHistoryItem }>(
        `/imports/${uploadData.id}/confirm`,
        {
          columnMapping: mapping,
          duplicateStrategy,
          defaultTagIds: selectedTagId ? [selectedTagId] : [],
          whatsappConsent,
          emailConsent,
          consentSource: `Import: ${uploadData.fileName}`,
        },
      );
      return res.data.data;
    },
    onSuccess: (job) => {
      setCompletedJob(job);
      toast.success(`Imported ${job.importedRows} valid contacts`);
      void queryClient.invalidateQueries({ queryKey: ['import-jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (err) => toast.error(getApiErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Import Contacts (CSV / XLSX)</h1>
        <p className="text-xs text-muted-foreground">
          Guided 9-step import workflow with validation, duplicate detection, and explicit confirmation.
        </p>
      </div>

      {/* Step 1: Upload */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-primary" />
            Step 1 — Upload CSV or Excel File
          </CardTitle>
          <CardDescription>
            Supports `.csv` and `.xlsx` up to 10MB. Existing contacts are never silently overwritten.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Input
            type="file"
            accept=".csv,.xlsx"
            disabled={uploadMutation.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadMutation.mutate(file);
            }}
          />
        </CardContent>
      </Card>

      {/* Step 2-3: Column Mapping & Raw Preview */}
      {uploadData && !completedJob && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2 & 3 — Preview Data & Map Columns</CardTitle>
            <CardDescription>
              File: {uploadData.fileName} ({uploadData.totalRows} rows detected)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {uploadData.headers.map((header) => (
                <div key={header} className="space-y-1 rounded-md border p-2.5">
                  <Label className="text-xs font-mono">{header}</Label>
                  <Select
                    value={mapping[header] || 'IGNORE'}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [header]: e.target.value }))
                    }
                  >
                    {TARGET_FIELDS.map((tf) => (
                      <option key={tf.value} value={tf.value}>
                        {tf.label}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {uploadData.headers.map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploadData.previewRows.slice(0, 5).map((row) => (
                    <TableRow key={row.rowNumber}>
                      {uploadData.headers.map((h) => (
                        <TableCell key={h} className="text-xs">
                          {row.raw[h] || '—'}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Button onClick={() => previewMutation.mutate()} disabled={previewMutation.isPending}>
              {previewMutation.isPending ? 'Validating...' : 'Validate & Detect Duplicates'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Step 4-8: Validation Report & Confirmation */}
      {validationData && !completedJob && (
        <Card>
          <CardHeader>
            <CardTitle>Step 4 — Validation & Duplicate Summary</CardTitle>
            <CardDescription>Review invalid or duplicate records before confirming import.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-md border p-3 text-center">
                <p className="text-xs text-muted-foreground">Total Rows</p>
                <p className="text-lg font-semibold">{validationData.totalRows}</p>
              </div>
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-center">
                <p className="text-xs text-emerald-700 dark:text-emerald-400">Valid New</p>
                <p className="text-lg font-semibold text-emerald-600">{validationData.validCount}</p>
              </div>
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-center">
                <p className="text-xs text-amber-700 dark:text-amber-400">Duplicates</p>
                <p className="text-lg font-semibold text-amber-600">{validationData.duplicateCount}</p>
              </div>
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-center">
                <p className="text-xs text-destructive">Invalid Records</p>
                <p className="text-lg font-semibold text-destructive">{validationData.invalidCount}</p>
              </div>
            </div>

            {validationData.invalidRecords.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-destructive">
                  Invalid Records (Excluded)
                </p>
                <div className="max-h-40 overflow-y-auto rounded border p-2 text-xs space-y-1">
                  {validationData.invalidRecords.map((inv) => (
                    <div key={inv.rowNumber} className="flex justify-between gap-2 border-b pb-1 last:border-0">
                      <span>Row #{inv.rowNumber}</span>
                      <span className="text-destructive">{inv.reasons.join(', ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {validationData.duplicateRecords.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-amber-600">
                  Duplicate Contacts Detected
                </p>
                <div className="max-h-40 overflow-y-auto rounded border p-2 text-xs space-y-1">
                  {validationData.duplicateRecords.map((dup) => (
                    <div key={dup.rowNumber} className="flex justify-between gap-2 border-b pb-1 last:border-0">
                      <span>Row #{dup.rowNumber}</span>
                      <span className="text-amber-600">{dup.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 border-t pt-4">
              <div className="space-y-1">
                <Label>Duplicate Handling</Label>
                <Select
                  value={duplicateStrategy}
                  onChange={(e) => setDuplicateStrategy(e.target.value as 'SKIP' | 'CREATE_NEW')}
                >
                  <option value="SKIP">Skip Duplicates (Recommended)</option>
                  <option value="CREATE_NEW">Import Duplicates as New</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>WhatsApp Consent</Label>
                <Select
                  value={whatsappConsent}
                  onChange={(e) =>
                    setWhatsappConsent(e.target.value as 'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN')
                  }
                >
                  <option value="UNKNOWN">Unknown</option>
                  <option value="OPTED_IN">Opted In (Verified)</option>
                  <option value="OPTED_OUT">Opted Out</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Email Consent</Label>
                <Select
                  value={emailConsent}
                  onChange={(e) =>
                    setEmailConsent(e.target.value as 'OPTED_IN' | 'OPTED_OUT' | 'UNKNOWN')
                  }
                >
                  <option value="UNKNOWN">Unknown</option>
                  <option value="OPTED_IN">Opted In (Verified)</option>
                  <option value="OPTED_OUT">Opted Out</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Attach Default Tag</Label>
                <Select value={selectedTagId} onChange={(e) => setSelectedTagId(e.target.value)}>
                  <option value="">None</option>
                  {tagsQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <Button
              disabled={confirmMutation.isPending || validationData.validCount === 0}
              onClick={() => confirmMutation.mutate()}
            >
              {confirmMutation.isPending
                ? 'Importing Contacts...'
                : `Confirm & Import ${validationData.validCount} Valid Contact(s)`}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Step 9: Report */}
      {completedJob && (
        <Alert variant="success">
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>Import Completed: {completedJob.fileName}</AlertTitle>
          <AlertDescription>
            Imported: {completedJob.importedRows} · Duplicates detected: {completedJob.duplicateRows} · Invalid: {completedJob.invalidRows} · Total skipped: {completedJob.skippedRows}.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            Import History
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Imported / Total</TableHead>
                <TableHead>Invalid / Duplicates</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {historyQuery.data?.length ? (
                historyQuery.data.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="text-xs font-medium">{j.fileName}</TableCell>
                    <TableCell>
                      <Badge variant={j.status === 'COMPLETED' ? 'success' : 'secondary'}>
                        {j.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {j.importedRows} / {j.totalRows}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {j.invalidRows} invalid · {j.duplicateRows} dup
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(j.createdAt)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-xs text-muted-foreground">
                    No import runs yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
