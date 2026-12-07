import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, DatabaseBackup, Download, FileSpreadsheet, FileText, ShieldCheck, BookOpen } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';

interface BackupRun {
  id: string;
  created_at: string;
  mode: string;
  formats: string[];
  csv_path: string | null;
  pdf_path: string | null;
  total_rows: number;
  total_bytes: number;
  status: string;
  error: string | null;
}

const formatBytes = (bytes: number) => {
  if (!bytes) return '—';
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
};

const BackupCenter = () => {
  const [runs, setRuns] = useState<BackupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [wantCsv, setWantCsv] = useState(true);
  const [wantPdf, setWantPdf] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    const { data } = await supabase
      .from('backup_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60);
    setRuns((data as unknown as BackupRun[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadRuns(); }, [loadRuns]);

  const openPath = async (path: string, key: string) => {
    setDownloading(key);
    try {
      const { data, error } = await supabase.storage.from('data-backups').createSignedUrl(path, 315360000);
      if (error || !data?.signedUrl) throw error || new Error('Could not create download link');
      window.open(data.signedUrl, '_blank', 'noopener');
    } catch (err) {
      toast.error('Could not prepare that download. Please try again.');
    } finally {
      setDownloading(null);
    }
  };

  const runBackup = async () => {
    if (!wantCsv && !wantPdf) {
      toast.error('Choose at least one backup format.');
      return;
    }
    setRunning(true);
    const toastId = toast.loading('Creating backup. This can take a minute...');
    try {
      const formats = [wantCsv ? 'csv' : null, wantPdf ? 'pdf' : null].filter(Boolean);
      const { data, error } = await supabase.functions.invoke('create-data-backup', { body: { formats } });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      toast.success(`Backup complete — ${Number((data as any)?.totalRows || 0).toLocaleString()} records saved.`, { id: toastId });
      const urls = (data as any)?.urls || {};
      if (urls.csv) window.open(urls.csv, '_blank', 'noopener');
      if (urls.pdf) window.open(urls.pdf, '_blank', 'noopener');
      await loadRuns();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backup failed. Please try again.', { id: toastId });
    } finally {
      setRunning(false);
    }
  };

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(runs);

  return (
    <div className="space-y-4">
      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-display text-base">
            <DatabaseBackup className="h-5 w-5 text-primary" />
            Backup Centre
          </CardTitle>
          <CardDescription className="text-xs">
            Create a complete copy of every record in the system. A backup also runs automatically every night and is kept for 30 days.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox checked={wantCsv} onCheckedChange={(v) => setWantCsv(Boolean(v))} />
              <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
              CSV (Excel, one file per table)
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox checked={wantPdf} onCheckedChange={(v) => setWantPdf(Boolean(v))} />
              <FileText className="h-4 w-4 text-red-500" />
              PDF report
            </label>
            <Button onClick={runBackup} disabled={running} className="ml-auto gap-2">
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />}
              {running ? 'Creating backup...' : 'Create backup now'}
            </Button>
          </div>
          <div className="flex items-start gap-2 text-xs text-muted-foreground rounded-md bg-muted/30 border border-border/40 p-2.5">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <span>Backups are stored privately and only admins can open them. Download links do not expire. Every record is grouped and ordered by estate, street and house number.</span>
          </div>
        </CardContent>
      </Card>



      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-display flex items-center gap-2">
            Backup history
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{runs.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : runs.length === 0 ? (
            <p className="text-center py-8 text-sm text-muted-foreground">No backups yet. Create your first one above.</p>
          ) : (
            <>
              <div className="space-y-2">
                {pageItems.map((run) => (
                  <div key={run.id} className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-muted/25 border border-border/40">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium">{format(new Date(run.created_at), 'd MMM yyyy, h:mm a')}</span>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 capitalize">{run.mode}</Badge>
                        {run.status !== 'success' && (
                          <Badge className="text-[10px] px-1.5 py-0 bg-destructive/20 text-destructive border border-destructive/30">Failed</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {run.total_rows.toLocaleString()} records • {formatBytes(run.total_bytes)}
                        {run.error ? ` • ${run.error}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {run.csv_path && (
                        <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs"
                          disabled={downloading === `${run.id}-csv`}
                          onClick={() => openPath(run.csv_path!, `${run.id}-csv`)}>
                          {downloading === `${run.id}-csv` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                          CSV
                        </Button>
                      )}
                      {run.pdf_path && (
                        <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs"
                          disabled={downloading === `${run.id}-pdf`}
                          onClick={() => openPath(run.pdf_path!, `${run.id}-pdf`)}>
                          {downloading === `${run.id}-pdf` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                          PDF
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {totalPages > 1 && (
                <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default BackupCenter;
