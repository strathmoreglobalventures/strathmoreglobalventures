import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Mail,
  Send,
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Filter,
  Play,
} from 'lucide-react';
import { format } from 'date-fns';
import TablePagination from '@/components/TablePagination';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

interface Estate {
  id: string;
  name: string;
}

interface Street {
  id: string;
  name: string;
  estate_id: string;
}

interface QuotaState {
  limit: number;
  used: number;
  remaining: number;
  date: string;
}

interface ActiveBatch {
  id: string;
  billing_month: string;
  scope: string;
  estate_name: string | null;
  street_name: string | null;
  status: string;
  created_at: string;
  queuedCount: number;
}

interface QueueLogItem {
  id: string;
  customer_name: string;
  customer_email: string | null;
  estate_name: string | null;
  street_name: string | null;
  house_number: string | null;
  bill_reference: string;
  amount_due: number;
  status: 'queued' | 'sent' | 'failed';
  fail_reason: string | null;
  scheduled_date: string;
  sent_at: string | null;
  created_at: string;
}

interface Props {
  estates: Estate[];
  streets: Street[];
  defaultMonth: string;
}

const PAGE_SIZE = 5;

export default function BillEmailQueueManager({ estates, streets, defaultMonth }: Props) {
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth || format(new Date(), 'yyyy-MM'));
  const [selectedEstate, setSelectedEstate] = useState<string>('all');
  const [selectedStreet, setSelectedStreet] = useState<string>('all');

  const [quota, setQuota] = useState<QuotaState>({ limit: 100, used: 0, remaining: 100, date: '' });
  const [loadingQuota, setLoadingQuota] = useState(false);

  const [activeBatch, setActiveBatch] = useState<ActiveBatch | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);

  const [logs, setLogs] = useState<QueueLogItem[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [page, setPage] = useState(0);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'queued' | 'sent' | 'failed'>('all');

  const [sending, setSending] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'create' | 'continue' | null>(null);
  const [lastResult, setLastResult] = useState<any>(null);

  const availableStreets = selectedEstate === 'all'
    ? streets
    : streets.filter(s => s.estate_id === selectedEstate);

  const fetchQuota = useCallback(async () => {
    setLoadingQuota(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from('email_daily_usage')
        .select('emails_sent')
        .eq('usage_date', today)
        .maybeSingle();

      if (error) throw error;
      const used = Number(data?.emails_sent ?? 0);
      setQuota({
        limit: 100,
        used,
        remaining: Math.max(0, 100 - used),
        date: today,
      });
    } catch (err) {
      console.error('Error fetching email quota:', err);
    } finally {
      setLoadingQuota(false);
    }
  }, []);

  const fetchActiveBatch = useCallback(async () => {
    setLoadingBatch(true);
    try {
      const { data: batches, error } = await supabase
        .from('bill_email_batches')
        .select('id, billing_month, scope, estate_name, street_name, status, created_at')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) throw error;

      if (batches && batches.length > 0) {
        const batch = batches[0];
        const { count } = await supabase
          .from('bill_email_queue')
          .select('id', { count: 'exact', head: true })
          .eq('batch_id', batch.id)
          .eq('status', 'queued');

        setActiveBatch({
          ...batch,
          queuedCount: count ?? 0,
        });
      } else {
        setActiveBatch(null);
      }
    } catch (err) {
      console.error('Error fetching active bill email batch:', err);
    } finally {
      setLoadingBatch(false);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      let query = supabase
        .from('bill_email_queue')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, count, error } = await query;
      if (error) throw error;

      setLogs((data as QueueLogItem[]) || []);
      setTotalLogs(count || 0);
    } catch (err) {
      console.error('Error fetching bill email queue logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    fetchQuota();
    fetchActiveBatch();
  }, [fetchQuota, fetchActiveBatch]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleRefreshAll = () => {
    fetchQuota();
    fetchActiveBatch();
    fetchLogs();
  };

  const handleConfirmAction = async () => {
    setSending(true);
    setLastResult(null);

    try {
      if (pendingAction === 'create') {
        const payload: { billingMonth: string; estateId?: string; streetId?: string } = {
          billingMonth: selectedMonth,
        };
        if (selectedEstate !== 'all') payload.estateId = selectedEstate;
        if (selectedStreet !== 'all') payload.streetId = selectedStreet;

        const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
          body: payload,
        });

        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        setLastResult(data);
        if (data.sentCount > 0) {
          toast.success(`Sent ${data.sentCount} bill email(s).`);
        } else if (data.queuedRemaining > 0) {
          toast.info(`Queued ${data.queuedRemaining} customer(s). Daily limit reached.`);
        } else {
          toast.info(data.message || 'No new bill emails to send for this selection.');
        }
      } else if (pendingAction === 'continue' && activeBatch) {
        const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
          body: { batchId: activeBatch.id },
        });

        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        setLastResult(data);
        toast.success(`Continuation processed: ${data.sentCount} sent, ${data.queuedRemaining} remaining.`);
      }

      setPage(0);
      handleRefreshAll();
    } catch (err) {
      console.error('Error executing bill email operation:', err);
      toast.error(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setSending(false);
      setPendingAction(null);
    }
  };

  const totalPages = Math.ceil(totalLogs / PAGE_SIZE);
  const startIndex = page * PAGE_SIZE;
  const endIndex = Math.min((page + 1) * PAGE_SIZE, totalLogs);

  return (
    <Card className="border border-border/50 shadow-sm bg-card/60 backdrop-blur-sm">
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              Bill Email Quota & Send Manager
            </CardTitle>
            <CardDescription className="text-xs">
              Daily Resend quota management (100 emails/day), geographic batching, and automated queue continuation.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={loadingQuota || loadingBatch || loadingLogs}
            className="gap-1.5 h-8 text-xs self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingQuota || loadingBatch ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Daily Quota Card */}
        <div className="rounded-xl border border-border/60 bg-muted/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Daily Resend Quota
              </span>
              <Badge variant={quota.remaining > 20 ? 'secondary' : quota.remaining > 0 ? 'outline' : 'destructive'} className="text-xs">
                {quota.remaining} / {quota.limit} Available Today
              </Badge>
            </div>
            <span className="text-xs text-muted-foreground">
              {quota.remaining === 0 ? 'Limit Reached' : `${quota.remaining} remaining`}
            </span>
          </div>

          <Progress
            value={(quota.used / quota.limit) * 100}
            className="h-2.5 bg-muted"
          />

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{quota.used} emails sent today across all channels</span>
            <span>Resets at 00:00 UTC (01:00 AM Lagos)</span>
          </div>
        </div>

        {/* Active Paused Batch Continuation Banner */}
        {activeBatch && activeBatch.queuedCount > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Clock className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Active Batch Paused: {activeBatch.queuedCount} recipient(s) remaining
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Scope: {activeBatch.scope === 'all' ? 'All Estates' : activeBatch.street_name || activeBatch.estate_name} (Billing Month: {activeBatch.billing_month.slice(0, 7)}).
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Scheduled for automatic 08:00 AM Lagos continuation, or send now if daily quota permits.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="default"
              disabled={sending || quota.remaining === 0}
              onClick={() => {
                setPendingAction('continue');
                setPasswordDialogOpen(true);
              }}
              className="gap-1.5 shrink-0"
            >
              <Play className="h-3.5 w-3.5" />
              Continue Sending Now
            </Button>
          </div>
        )}

        {/* Batch Builder & Filters */}
        <div className="space-y-4 pt-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Filter className="h-4 w-4 text-primary" />
            <span>Queue New Bill Email Batch</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Billing Month</Label>
              <input
                type="month"
                value={selectedMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Estate</Label>
              <Select
                value={selectedEstate}
                onValueChange={val => {
                  setSelectedEstate(val);
                  setSelectedStreet('all');
                }}
              >
                <SelectTrigger className="text-sm">
                  <SelectValue placeholder="All Estates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map(e => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Street</Label>
              <Select
                value={selectedStreet}
                onValueChange={setSelectedStreet}
                disabled={selectedEstate === 'all' && availableStreets.length > 50}
              >
                <SelectTrigger className="text-sm">
                  <SelectValue placeholder="All Streets" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Streets</SelectItem>
                  {availableStreets.map(s => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Deduplication active: customers who already received this month's bill email are skipped automatically.
            </p>
            <Button
              onClick={() => {
                setPendingAction('create');
                setPasswordDialogOpen(true);
              }}
              disabled={sending}
              className="gap-2 w-full sm:w-auto"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Queue & Send Bill Emails
            </Button>
          </div>
        </div>

        {/* Execution Summary Banner */}
        {lastResult && (
          <div className="rounded-xl border border-border/80 bg-muted/40 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span>Batch Execution Summary</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2 rounded bg-background/50 border border-border/50">
                <span className="text-muted-foreground">Sent:</span>{' '}
                <span className="font-bold text-foreground">{lastResult.sentCount}</span>
              </div>
              <div className="p-2 rounded bg-background/50 border border-border/50">
                <span className="text-muted-foreground">Queued for Tomorrow:</span>{' '}
                <span className="font-bold text-foreground">{lastResult.queuedRemaining}</span>
              </div>
              <div className="p-2 rounded bg-background/50 border border-border/50">
                <span className="text-muted-foreground">Failed:</span>{' '}
                <span className="font-bold text-foreground">{lastResult.failedCount}</span>
              </div>
              <div className="p-2 rounded bg-background/50 border border-border/50">
                <span className="text-muted-foreground">Remaining Quota:</span>{' '}
                <span className="font-bold text-foreground">{lastResult.quota?.remaining}</span>
              </div>
            </div>
            {lastResult.stoppedReason === 'daily_limit' && (
              <p className="text-xs text-amber-500 mt-1 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5" />
                Daily limit reached. Remaining recipients queued for automatic continuation tomorrow at 08:00 AM Lagos.
              </p>
            )}
          </div>
        )}

        {/* 5-Item Paginated Send Log */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold text-foreground">Bill Email Send Audit Log</h4>
              <p className="text-xs text-muted-foreground">Track delivery status, scheduled queue, and bounce reasons</p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={(val: any) => { setStatusFilter(val); setPage(0); }}>
                <SelectTrigger className="h-8 text-xs w-[110px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="queued">Queued</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-lg border border-border/60 overflow-hidden bg-background">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b border-border/60">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Date</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Customer</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Email</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Address</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Bill Ref / Due</th>
                    <th className="py-2.5 px-3 text-left font-semibold text-muted-foreground">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin mx-auto mb-1" />
                        Loading send records...
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted-foreground">
                        No bill email records found for this filter.
                      </td>
                    </tr>
                  ) : (
                    logs.map(log => (
                      <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                          {log.sent_at
                            ? format(new Date(log.sent_at), 'dd MMM yyyy HH:mm')
                            : format(new Date(log.created_at), 'dd MMM yyyy')}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-foreground">
                          {log.customer_name}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {log.customer_email || <span className="text-amber-500 italic">No email</span>}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {[log.house_number ? `#${log.house_number}` : null, log.street_name, log.estate_name]
                            .filter(Boolean)
                            .join(', ') || 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-mono text-[11px] block">{log.bill_reference}</span>
                          <span className="text-muted-foreground">₦{Number(log.amount_due).toLocaleString()}</span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {log.status === 'sent' && (
                            <Badge variant="outline" className="border-emerald-500/30 text-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/20 text-[10px]">
                              Sent
                            </Badge>
                          )}
                          {log.status === 'queued' && (
                            <Badge variant="outline" className="border-amber-500/30 text-amber-600 bg-amber-50/50 dark:bg-amber-950/20 text-[10px]">
                              Queued ({log.scheduled_date})
                            </Badge>
                          )}
                          {log.status === 'failed' && (
                            <div>
                              <Badge variant="destructive" className="text-[10px]">
                                Failed
                              </Badge>
                              {log.fail_reason && (
                                <span className="block text-[10px] text-destructive/80 mt-0.5 max-w-[140px] truncate" title={log.fail_reason}>
                                  {log.fail_reason}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={totalLogs}
              startIndex={startIndex}
              endIndex={endIndex}
            />
          </div>
        </div>
      </CardContent>

      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
        onConfirm={handleConfirmAction}
        title={pendingAction === 'continue' ? 'Confirm Batch Continuation' : 'Confirm Bill Email Send'}
        description={
          pendingAction === 'continue'
            ? 'Enter your admin password to continue sending queued bill emails under today\'s quota.'
            : `Enter your admin password to process and queue bill statement emails for ${selectedMonth}.`
        }
        confirmText={pendingAction === 'continue' ? 'Continue Batch' : 'Send Emails'}
      />
    </Card>
  );
}
