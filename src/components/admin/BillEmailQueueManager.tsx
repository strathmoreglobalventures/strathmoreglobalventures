import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { toast } from 'sonner';
import { Mail, Send, RefreshCw, AlertCircle, CheckCircle, Clock, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';
import { sanitizeUserFacingError } from '@/lib/errorSanitizer';

const PAGE_SIZE = 5;

interface QuotaSummary {
  limit: number;
  used: number;
  remaining: number;
  date: string;
}

interface QueueRow {
  id: string;
  customer_name: string;
  customer_email: string | null;
  estate_name: string | null;
  street_name: string | null;
  bill_reference: string;
  amount_due: number;
  status: 'queued' | 'sent' | 'failed' | 'skipped';
  fail_reason: string | null;
  sent_at: string | null;
  scheduled_date: string;
}

interface BatchSummary {
  id: string;
  billing_month: string;
  status: string;
  total_queued: number;
  sent_count: number;
  failed_count: number;
  remaining_count: number;
}

interface BillEmailQueueManagerProps {
  estates?: Array<{ id: string; name: string }>;
  streets?: Array<{ id: string; name: string; estate_id: string }>;
  defaultMonth?: string;
}

export const BillEmailQueueManager: React.FC<BillEmailQueueManagerProps> = ({
  estates = [],
  streets = [],
  defaultMonth,
}) => {
  const currentMonth = defaultMonth || new Date().toISOString().slice(0, 7);
  const [billingMonth, setBillingMonth] = useState(currentMonth);
  const [selectedEstate, setSelectedEstate] = useState<string>('all');
  const [selectedStreet, setSelectedStreet] = useState<string>('all');

  const [quota, setQuota] = useState<QuotaSummary>({ limit: 100, used: 0, remaining: 100, date: '' });
  const [activeBatch, setActiveBatch] = useState<BatchSummary | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Queue log pagination & filter
  const [queueRows, setQueueRows] = useState<QueueRow[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | 'queued' | 'sent' | 'failed'>('all');
  const [refreshing, setRefreshing] = useState(false);

  const availableStreets = selectedEstate === 'all'
    ? streets
    : streets.filter(s => s.estate_id === selectedEstate);

  const loadQuota = useCallback(async () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from('email_daily_usage')
        .select('emails_sent, usage_date')
        .eq('usage_date', today)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') {
        console.error('Error fetching email usage:', error);
      }

      const used = data?.emails_sent ?? 0;
      const limit = 100;
      setQuota({
        limit,
        used,
        remaining: Math.max(0, limit - used),
        date: today,
      });
    } catch (err) {
      console.error('Failed to load quota:', err);
    }
  }, []);

  const loadActiveBatch = useCallback(async () => {
    try {
      const { data: batches } = await supabase
        .from('bill_email_batches')
        .select('id, billing_month, status, created_at')
        .eq('billing_month', `${billingMonth}-01`)
        .order('created_at', { ascending: false })
        .limit(1);

      if (!batches || batches.length === 0) {
        setActiveBatch(null);
        return;
      }

      const batch = batches[0];
      const { data: counts } = await supabase
        .from('bill_email_queue')
        .select('status')
        .eq('batch_id', batch.id);

      const total = counts?.length ?? 0;
      const sent = counts?.filter(r => r.status === 'sent').length ?? 0;
      const failed = counts?.filter(r => r.status === 'failed').length ?? 0;
      const remaining = counts?.filter(r => r.status === 'queued').length ?? 0;

      setActiveBatch({
        id: batch.id,
        billing_month: batch.billing_month,
        status: batch.status,
        total_queued: total,
        sent_count: sent,
        failed_count: failed,
        remaining_count: remaining,
      });
    } catch (err) {
      console.error('Failed to load batch summary:', err);
    }
  }, [billingMonth]);

  const loadQueueRows = useCallback(async () => {
    try {
      let query = supabase
        .from('bill_email_queue')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (billingMonth) {
        query = query.eq('billing_month', `${billingMonth}-01`);
      }
      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      query = query.range(from, to);

      const { data, count, error } = await query;
      if (error) throw error;

      setQueueRows((data as QueueRow[]) || []);
      setQueueTotal(count ?? 0);
    } catch (err) {
      console.error('Failed to load queue rows:', err);
    }
  }, [billingMonth, statusFilter, page]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadQuota(), loadActiveBatch(), loadQueueRows()]);
    setRefreshing(false);
  }, [loadQuota, loadActiveBatch, loadQueueRows]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleStartSending = async () => {
    setIsSending(true);
    try {
      const payload: Record<string, any> = {
        billingMonth,
        scope: selectedStreet !== 'all' ? 'street' : selectedEstate !== 'all' ? 'estate' : 'all',
      };
      if (selectedEstate !== 'all') payload.estateId = selectedEstate;
      if (selectedStreet !== 'all') payload.streetId = selectedStreet;

      const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
        body: payload,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.stoppedReason === 'domain_auth_error') {
        toast.error(sanitizeUserFacingError(data.errors?.[0] || 'Email domain verification required'));
      } else if (data?.stoppedReason === 'daily_quota_reached') {
        toast.warning(`Daily limit reached. ${data.sentCount} sent. ${data.queuedRemaining} remaining queued for tomorrow.`);
      } else {
        const sent = data?.sentCount ?? data?.emailsSent ?? 0;
        const failed = data?.failedCount ?? data?.emailsFailed ?? 0;
        toast.success(`Processed: ${sent} sent, ${failed} failed.`);
      }

      await refreshAll();
    } catch (err) {
      toast.error(sanitizeUserFacingError(err));
    } finally {
      setIsSending(false);
    }
  };

  const handleContinueSending = async () => {
    if (!activeBatch) return;
    setIsSending(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
        body: {
          billingMonth,
          continueBatchId: activeBatch.id,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.stoppedReason === 'domain_auth_error') {
        toast.error(sanitizeUserFacingError(data.errors?.[0] || 'Email domain verification required'));
      } else if (data?.stoppedReason === 'daily_quota_reached') {
        toast.warning(`Daily limit reached. ${data.sentCount} sent today.`);
      } else {
        const sent = data?.sentCount ?? data?.emailsSent ?? 0;
        toast.success(`Continuation batch complete: ${sent} sent.`);
      }

      await refreshAll();
    } catch (err) {
      toast.error(sanitizeUserFacingError(err));
    } finally {
      setIsSending(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(queueTotal / PAGE_SIZE));
  const quotaPercent = Math.min(100, Math.round((quota.used / quota.limit) * 100));

  return (
    <div className="space-y-4">
      {/* Daily Quota Card */}
      <Card className="border-border/60 bg-card">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              <CardTitle className="text-base font-bold">Email Sending Quota</CardTitle>
            </div>
            <Badge variant={quota.remaining > 0 ? 'secondary' : 'destructive'} className="font-mono text-xs">
              {quota.remaining} / {quota.limit} Available Today
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Resend free plan daily limit of 100 emails. Resets automatically at 00:00 UTC.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Progress value={quotaPercent} className="h-2" />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{quota.used} emails sent today</span>
            <span>{quota.remaining} remaining</span>
          </div>
        </CardContent>
      </Card>

      {/* Continuation Banner */}
      {activeBatch && activeBatch.remaining_count > 0 && (
        <Alert className="border-amber-500/40 bg-amber-500/10">
          <AlertCircle className="h-4 w-4 text-amber-500" />
          <AlertTitle className="text-sm font-semibold text-amber-600 dark:text-amber-400">
            Unsent Emails from Active Batch
          </AlertTitle>
          <AlertDescription className="text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-1">
            <span>
              {activeBatch.remaining_count} customer(s) queued for {activeBatch.billing_month.slice(0, 7)}.
              {quota.remaining > 0 ? ` You can send up to ${Math.min(quota.remaining, activeBatch.remaining_count)} right now.` : ' Quota exhausted today; will continue automatically tomorrow at 08:00.'}
            </span>
            <Button
              size="sm"
              onClick={handleContinueSending}
              disabled={isSending || quota.remaining === 0}
              className="gap-1.5 h-8 shrink-0"
            >
              <Play className="h-3.5 w-3.5" />
              Continue Sending
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Filters & Queue Dispatch */}
      <Card className="border-border/60 bg-muted/20">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Send className="h-4 w-4 text-primary" />
            Send Bill Notification Statements
          </CardTitle>
          <CardDescription className="text-xs">
            Queue and deliver bill emails. Recipients beyond today's quota are queued for automatic continuation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Filter by Estate (Optional)</Label>
              <Select value={selectedEstate} onValueChange={(val) => { setSelectedEstate(val); setSelectedStreet('all'); }}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="All Estates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map(e => (
                    <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Filter by Street (Optional)</Label>
              <Select value={selectedStreet} onValueChange={setSelectedStreet} disabled={availableStreets.length === 0}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="All Streets" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Streets</SelectItem>
                  {availableStreets.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            onClick={() => setConfirmOpen(true)}
            disabled={isSending || quota.remaining === 0}
            className="w-full gap-2 h-10"
          >
            <Send className="h-4 w-4" />
            {isSending ? 'Sending Emails...' : `Queue & Send Bill Emails (${billingMonth})`}
          </Button>

          {quota.remaining === 0 && (
            <p className="text-xs text-center text-muted-foreground">
              Daily quota reached. Any queued emails will continue tomorrow morning automatically.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Queue & Delivery History Table (5-item paginated) */}
      <Card className="border-border/60 bg-card">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold">Delivery Log</CardTitle>
            <CardDescription className="text-xs">
              Recent queued and delivered statements for {billingMonth}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select value={statusFilter} onValueChange={(v: any) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="h-8 w-28 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="queued">Queued</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={refreshAll} disabled={refreshing}>
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {queueRows.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">No email delivery records found.</p>
          ) : (
            queueRows.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between p-2.5 rounded-lg border border-border/40 bg-muted/10 text-xs"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold truncate">{row.customer_name}</span>
                    <Badge
                      variant={
                        row.status === 'sent'
                          ? 'default'
                          : row.status === 'failed'
                          ? 'destructive'
                          : 'secondary'
                      }
                      className="text-[10px] uppercase font-mono px-1.5 py-0"
                    >
                      {row.status}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground truncate">{row.customer_email || 'No email on file'}</p>
                  {row.fail_reason && (
                    <p className="text-destructive text-[11px] mt-0.5 truncate">{row.fail_reason}</p>
                  )}
                </div>
                <div className="text-right shrink-0 text-muted-foreground font-mono text-[11px]">
                  {row.sent_at ? new Date(row.sent_at).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }) : 'Pending'}
                </div>
              </div>
            ))
          )}

          {/* 5-item Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>Page {page} of {totalPages} ({queueTotal} total)</span>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  disabled={page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="h-7 w-7"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Password Confirmation Dialog */}
      <PasswordConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={handleStartSending}
        title="Confirm Bill Statement Email Dispatch"
        description={`This will queue and deliver bill statements for ${billingMonth}. Unsent bills beyond today's quota (${quota.remaining} remaining) will be queued for continuation.`}
        confirmText="Confirm & Send"
      />
    </div>
  );
};

export default BillEmailQueueManager;
