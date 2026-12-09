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
  RotateCcw,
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
}

interface ActiveBatch {
  id: string;
  billing_month: string;
  scope: string;
  estate_name: string | null;
  street_name: string | null;
  status: string;
  queuedCount: number;
}

interface QueueItem {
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

interface BillEmailQueueManagerProps {
  estates?: Estate[];
  streets?: Street[];
  defaultMonth?: string;
}

const PAGE_SIZE = 5;

export default function BillEmailQueueManager({
  estates: propEstates,
  streets: propStreets,
  defaultMonth,
}: BillEmailQueueManagerProps) {
  const [selectedMonth, setSelectedMonth] = useState(() => {
    if (defaultMonth) return defaultMonth;
    const now = format(new Date(), 'yyyy-MM');
    return now >= '2026-02' ? now : '2026-02';
  });

  const [estates, setEstates] = useState<Estate[]>(propEstates || []);
  const [streets, setStreets] = useState<Street[]>(propStreets || []);
  const [selectedEstate, setSelectedEstate] = useState<string>('all');
  const [selectedStreet, setSelectedStreet] = useState<string>('all');

  const [quota, setQuota] = useState<QuotaState>({ limit: 100, used: 0, remaining: 100 });
  const [loadingQuota, setLoadingQuota] = useState(false);

  const [activeBatch, setActiveBatch] = useState<ActiveBatch | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);

  // Send action state
  const [sending, setSending] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'create' | 'continue' | null>(null);

  // Queue logs and 5-item pagination
  const [logs, setLogs] = useState<QueueItem[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'queued' | 'sent' | 'failed'>('all');
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Summary of last execution
  const [lastResult, setLastResult] = useState<{
    sentCount: number;
    failedCount: number;
    queuedRemaining: number;
    stoppedReason: string | null;
    message?: string;
  } | null>(null);

  // Fetch estates and streets if not supplied via props
  useEffect(() => {
    if (!propEstates || propEstates.length === 0) {
      supabase
        .from('estates')
        .select('id, name')
        .order('name')
        .then(({ data }) => {
          if (data) setEstates(data);
        });
    }
    if (!propStreets || propStreets.length === 0) {
      supabase
        .from('streets')
        .select('id, name, estate_id')
        .order('name')
        .then(({ data }) => {
          if (data) setStreets(data);
        });
    }
  }, [propEstates, propStreets]);

  // Filter streets when estate changes
  const availableStreets = streets.filter(
    s => selectedEstate === 'all' || s.estate_id === selectedEstate
  );

  const handleEstateChange = (value: string) => {
    setSelectedEstate(value);
    setSelectedStreet('all');
  };

  // Fetch daily email quota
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
      const used = data?.emails_sent ?? 0;
      setQuota({
        limit: 100,
        used,
        remaining: Math.max(0, 100 - used),
      });
    } catch (err) {
      console.error('Error fetching email quota:', err);
    } finally {
      setLoadingQuota(false);
    }
  }, []);

  // Fetch active batch with queued items
  const fetchActiveBatch = useCallback(async () => {
    setLoadingBatch(true);
    try {
      const { data: batches, error: batchErr } = await supabase
        .from('bill_email_batches')
        .select('id, billing_month, scope, estate_name, street_name, status')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1);

      if (batchErr) throw batchErr;

      if (batches && batches.length > 0) {
        const batch = batches[0];
        const { count, error: countErr } = await supabase
          .from('bill_email_queue')
          .select('*', { count: 'exact', head: true })
          .eq('batch_id', batch.id)
          .eq('status', 'queued');

        if (countErr) throw countErr;

        if (count && count > 0) {
          setActiveBatch({ ...batch, queuedCount: count });
        } else {
          setActiveBatch(null);
        }
      } else {
        setActiveBatch(null);
      }
    } catch (err) {
      console.error('Error fetching active batch:', err);
      setActiveBatch(null);
    } finally {
      setLoadingBatch(false);
    }
  }, []);

  // Fetch paginated queue log (5 items per page)
  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      let query = supabase
        .from('bill_email_queue')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const { data, count, error } = await query;
      if (error) throw error;

      setLogs((data as QueueItem[]) || []);
      setTotalLogs(count || 0);
    } catch (err) {
      console.error('Error fetching bill email queue logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  }, [page, statusFilter]);

  // Initial load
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

  // Trigger Send New Batch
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
        {/* Daily Quota Counter */}
        <div className="p-4 rounded-xl bg-muted/30 border border-border/50 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Today's Daily Quota
            </span>
            <Badge variant="outline" className="font-mono text-xs">
              {quota.remaining} / {quota.limit} Available Today
            </Badge>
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

        {/* Active Batch Banner (if continuation is waiting) */}
        {activeBatch && activeBatch.queuedCount > 0 && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Clock className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-foreground">
                    Active Send Batch in Queue
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <strong>{activeBatch.queuedCount}</strong> customers are waiting in queue for{' '}
                    {activeBatch.street_name || activeBatch.estate_name || 'All Estates'} (
                    {format(new Date(activeBatch.billing_month), 'MMMM yyyy')}).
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
                {sending && pendingAction === 'continue' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Continue Sending
              </Button>
            </div>
          </div>
        )}

        {/* Batch Filters & Sender Trigger */}
        <div className="p-4 rounded-xl bg-muted/20 border border-border/50 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Filter className="h-4 w-4 text-primary" />
            <span>Select Billing Target</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Billing Month */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Billing Month</Label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            {/* Estate Filter */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Estate</Label>
              <Select value={selectedEstate} onValueChange={handleEstateChange}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="All Estates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Street Filter */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Street</Label>
              <Select
                value={selectedStreet}
                onValueChange={setSelectedStreet}
                disabled={selectedEstate === 'all'}
              >
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder={selectedEstate === 'all' ? 'Select an estate first' : 'All Streets'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Streets</SelectItem>
                  {availableStreets.map((s) => (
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
              disabled={sending || !selectedMonth}
              className="gap-2 w-full sm:w-auto h-9"
            >
              {sending && pendingAction === 'create' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing Queue...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Queue &amp; Send Bill Emails
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Execution Result Feedback Banner */}
        {lastResult && (
          <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              <h4 className="text-sm font-bold text-primary">Batch Operation Summary</h4>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-background/60">
                <span className="text-muted-foreground block">Sent</span>
                <span className="text-base font-bold text-primary">{lastResult.sentCount}</span>
              </div>
              <div className="p-2 rounded-lg bg-background/60">
                <span className="text-muted-foreground block">Failed</span>
                <span className="text-base font-bold text-destructive">{lastResult.failedCount}</span>
              </div>
              <div className="p-2 rounded-lg bg-background/60">
                <span className="text-muted-foreground block">Queued For Later</span>
                <span className="text-base font-bold text-amber-500">{lastResult.queuedRemaining}</span>
              </div>
            </div>
            {lastResult.stoppedReason === 'daily_limit' && (
              <p className="text-xs text-amber-500 pt-1">
                Daily limit reached. Remaining recipients queued for automatic 08:00 AM Lagos continuation.
              </p>
            )}
          </div>
        )}

        {/* 5-Item Paginated Send Log */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-sm font-bold flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-muted-foreground" />
              Bill Email Send Log
            </h4>
            <div className="flex items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v as any);
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-8 text-xs w-[130px] bg-background">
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

          <div className="rounded-xl border border-border/50 overflow-hidden bg-background">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground font-semibold border-b border-border/50">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Address</th>
                    <th className="py-2.5 px-3">Reference / Due</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
                        Loading send log...
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted-foreground">
                        No bill email records found for this filter.
                      </td>
                    </tr>
                  ) : (
                    logs.map((row) => (
                      <tr key={row.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                          {row.sent_at
                            ? format(new Date(row.sent_at), 'dd MMM yyyy, HH:mm')
                            : format(new Date(row.created_at), 'dd MMM yyyy, HH:mm')}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-foreground">
                          {row.customer_name}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-muted-foreground">
                          {row.customer_email || 'No email on file'}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {[row.house_number, row.street_name, row.estate_name]
                            .filter(Boolean)
                            .join(', ') || 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-mono text-muted-foreground block">{row.bill_reference}</span>
                          <span className="font-bold text-foreground">₦{Number(row.amount_due).toLocaleString()}</span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.status === 'sent' && (
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[10px]">
                              Sent
                            </Badge>
                          )}
                          {row.status === 'queued' && (
                            <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20 text-[10px]">
                              Queued
                            </Badge>
                          )}
                          {row.status === 'failed' && (
                            <div className="flex flex-col">
                              <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20 text-[10px] w-fit">
                                Failed
                              </Badge>
                              {row.fail_reason && (
                                <span className="text-[10px] text-muted-foreground mt-0.5 max-w-[150px] truncate" title={row.fail_reason}>
                                  {row.fail_reason}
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

            {/* Standard 5-Item Pagination */}
            {totalPages > 1 && (
              <div className="p-3 border-t border-border/50">
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={totalLogs}
                  startIndex={startIndex}
                  endIndex={endIndex}
                  onPage={setPage}
                  hasNext={page < totalPages - 1}
                  hasPrev={page > 0}
                />
              </div>
            )}
          </div>
        </div>
      </CardContent>

      {/* Admin Password Confirmation Dialog */}
      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
        onConfirm={handleConfirmAction}
        title={pendingAction === 'continue' ? 'Confirm Batch Continuation' : 'Confirm Bill Email Send'}
        description={
          pendingAction === 'continue'
            ? 'Enter your admin password to continue sending queued bill emails under today\'s quota.'
            : `Enter your admin password to process and queue bill statement emails for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}.`
        }
        confirmText={pendingAction === 'continue' ? 'Continue Batch' : 'Send Emails'}
        variant="primary"
      />
    </Card>
  );
}
