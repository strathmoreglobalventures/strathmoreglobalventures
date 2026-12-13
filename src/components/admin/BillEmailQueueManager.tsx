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
  XCircle,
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
  const [sendError, setSendError] = useState<string | null>(null);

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

  const handleInitiateCreate = () => {
    setSendError(null);
    setPendingAction('create');
    setPasswordDialogOpen(true);
  };

  const handleInitiateContinue = () => {
    setSendError(null);
    setPendingAction('continue');
    setPasswordDialogOpen(true);
  };

  const handleConfirmAction = async () => {
    setSending(true);
    setLastResult(null);
    setSendError(null);

    try {
      let data: any;
      let error: any;

      if (pendingAction === 'create') {
        const payload: { billingMonth: string; estateId?: string; streetId?: string } = {
          billingMonth: selectedMonth,
        };
        if (selectedEstate !== 'all') payload.estateId = selectedEstate;
        if (selectedStreet !== 'all') payload.streetId = selectedStreet;

        const res = await supabase.functions.invoke('send-bulk-bill-emails', {
          body: payload,
        });
        data = res.data;
        error = res.error;
      } else if (pendingAction === 'continue' && activeBatch) {
        const res = await supabase.functions.invoke('send-bulk-bill-emails', {
          body: { batchId: activeBatch.id },
        });
        data = res.data;
        error = res.error;
      }

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setLastResult(data);

      const sent = Number(data?.sentCount ?? data?.emailsSent ?? 0);
      const failed = Number(data?.failedCount ?? data?.emailsFailed ?? 0);
      const remaining = Number(data?.queuedRemaining ?? 0);

      if (data?.stoppedReason === 'domain_auth_error' || (failed > 0 && sent === 0)) {
        const firstErr = data?.errors?.[0] || 'Domain or API key not verified in Resend.';
        setSendError(firstErr);
        toast.error(`Email send stopped: ${firstErr}`);
      } else if (sent > 0) {
        toast.success(`Successfully sent ${sent} bill email(s).`);
      } else if (remaining > 0) {
        toast.info(`Queued ${remaining} customer(s). Daily limit reached.`);
      } else {
        toast.info(data?.message || 'No new bill emails to send.');
      }

      setPage(0);
      handleRefreshAll();
    } catch (err) {
      console.error('Error executing bill email operation:', err);
      const msg = err instanceof Error ? err.message : 'Operation failed';
      setSendError(msg);
      toast.error(msg);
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
              Daily Resend quota management (100 emails/day), geographic filtering, and queued delivery continuation.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={loadingQuota || loadingBatch || loadingLogs || sending}
            className="self-start sm:self-auto h-8 px-2.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${(loadingQuota || loadingBatch || loadingLogs || sending) ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Sending In-Progress Banner */}
        {sending && (
          <div className="p-4 rounded-lg bg-primary/10 border border-primary/30 flex items-center gap-3 animate-pulse">
            <Loader2 className="h-5 w-5 text-primary animate-spin shrink-0" />
            <div>
              <p className="text-sm font-semibold text-foreground">Processing and Sending Emails...</p>
              <p className="text-xs text-muted-foreground">Connecting to email service, verifying recipient quotas, and recording send logs. Please keep this tab open.</p>
            </div>
          </div>
        )}

        {/* Resend / Domain Error Banner */}
        {sendError && (
          <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/30 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-destructive">Email Service Notice</p>
              <p className="text-xs text-destructive/90">{sendError}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Tip: If your Resend API key is restricted or unverified, create a new key with <strong>Full Access</strong> in Resend, then update <code>RESEND_API_KEY</code> in Project Settings -&gt; Secrets.
              </p>
            </div>
          </div>
        )}

        {/* Quota Banner */}
        <div className="p-4 rounded-lg border border-border/60 bg-muted/30 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              Daily Provider Quota ({quota.date || 'Today'})
            </span>
            <span className={`font-bold ${quota.remaining > 20 ? 'text-primary' : quota.remaining > 0 ? 'text-amber-500' : 'text-destructive'}`}>
              {quota.remaining} / {quota.limit} Available Today
            </span>
          </div>
          <Progress
            value={(quota.used / quota.limit) * 100}
            className="h-2"
          />
          <div className="flex justify-between text-[11px] text-muted-foreground pt-0.5">
            <span>{quota.used} sent today</span>
            <span>Resend free tier limit: 100/day</span>
          </div>
        </div>

        {/* Active Continuation Batch Alert */}
        {activeBatch && activeBatch.queuedCount > 0 && (
          <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-semibold text-xs">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Active Queue: {activeBatch.queuedCount} recipient(s) pending
              </div>
              <p className="text-xs text-muted-foreground">
                Batch for {format(new Date(activeBatch.billing_month), 'MMMM yyyy')} ({activeBatch.scope === 'all' ? 'All locations' : activeBatch.street_name || activeBatch.estate_name}) has remaining bills waiting for quota.
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleInitiateContinue}
              disabled={quota.remaining <= 0 || sending}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8 whitespace-nowrap"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Play className="h-3.5 w-3.5 mr-1.5" />}
              Continue Sending ({Math.min(quota.remaining, activeBatch.queuedCount)})
            </Button>
          </div>
        )}

        {/* Filter & Trigger Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="billing-month" className="text-xs">Billing Month</Label>
            <input
              id="billing-month"
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Estate Filter</Label>
            <Select
              value={selectedEstate}
              onValueChange={(val) => {
                setSelectedEstate(val);
                setSelectedStreet('all');
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="All Estates" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Estates</SelectItem>
                {estates.map((e) => (
                  <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Street Filter</Label>
            <Select
              value={selectedStreet}
              onValueChange={setSelectedStreet}
              disabled={selectedEstate === 'all'}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder={selectedEstate === 'all' ? 'Select an estate first' : 'All Streets'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Streets</SelectItem>
                {availableStreets.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Action Button */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border/40">
          <p className="text-xs text-muted-foreground">
            Recipients with missing emails or previously settled bills will be recorded automatically without consuming quota.
          </p>
          <Button
            onClick={handleInitiateCreate}
            disabled={sending || quota.remaining <= 0}
            className="w-full sm:w-auto h-9 text-xs"
          >
            {sending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5 mr-2" />
                Queue &amp; Send Bill Emails
              </>
            )}
          </Button>
        </div>

        {/* Send Logs Section */}
        <div className="space-y-3 pt-3 border-t border-border/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold">Delivery Log</span>
              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                {totalLogs} records
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <Select
                value={statusFilter}
                onValueChange={(val: any) => {
                  setStatusFilter(val);
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-7 w-28 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="queued">Queued</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border border-border/50 overflow-hidden bg-background/50">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border/50 text-muted-foreground font-medium">
                  <tr>
                    <th className="py-2 px-3 text-left">Date</th>
                    <th className="py-2 px-3 text-left">Customer</th>
                    <th className="py-2 px-3 text-left">Address</th>
                    <th className="py-2 px-3 text-left">Reference / Due</th>
                    <th className="py-2 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin mx-auto mb-1" />
                        Loading queue logs...
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-muted-foreground">
                        No email queue logs found.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/20">
                        <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">
                          {format(new Date(log.created_at), 'dd MMM, HH:mm')}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-foreground">{log.customer_name}</div>
                          <div className="text-[11px] text-muted-foreground">{log.customer_email || 'No email on file'}</div>
                        </td>
                        <td className="py-2 px-3 text-muted-foreground">
                          {log.house_number ? `#${log.house_number}, ` : ''}
                          {log.street_name || ''}
                          {log.estate_name ? ` (${log.estate_name})` : ''}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-mono text-[11px]">{log.bill_reference}</div>
                          <div className="font-semibold text-foreground">₦{log.amount_due?.toLocaleString()}</div>
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          {log.status === 'sent' && (
                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px]">
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Sent
                            </Badge>
                          )}
                          {log.status === 'queued' && (
                            <Badge variant="outline" className="text-amber-600 border-amber-500/40 bg-amber-500/10 text-[10px]">
                              <Clock className="h-3 w-3 mr-1" />
                              Queued
                            </Badge>
                          )}
                          {log.status === 'failed' && (
                            <div className="flex flex-col items-center gap-0.5">
                              <Badge variant="destructive" className="text-[10px] py-0">
                                <XCircle className="h-3 w-3 mr-1" />
                                Failed
                              </Badge>
                              {log.fail_reason && (
                                <span className="text-[10px] text-destructive max-w-[140px] truncate" title={log.fail_reason}>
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
