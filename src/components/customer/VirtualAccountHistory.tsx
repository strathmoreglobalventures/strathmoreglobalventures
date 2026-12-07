import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, History } from 'lucide-react';
import { format } from 'date-fns';

interface DvaHistoryRow {
  id: string;
  account_number: string;
  account_name: string;
  bank_name: string;
  paystack_customer_code: string | null;
  deactivated_at: string;
  deactivation_reason: string | null;
}

interface PaymentRow {
  id: string;
  amount: number;
  paid_at: string | null;
  paystack_reference: string | null;
  status: string;
}

interface VirtualAccountHistoryProps {
  customerId: string;
  customerName: string;
  activeAccount: {
    account_number: string | null;
    account_name: string | null;
    bank_name: string | null;
  };
}

const VirtualAccountHistory = ({
  customerId,
  customerName,
  activeAccount,
}: VirtualAccountHistoryProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<DvaHistoryRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  useEffect(() => {
    if (!open || !customerId) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const [historyRes, paymentsRes] = await Promise.all([
        supabase
          .from('customer_dva_history')
          .select('*')
          .eq('customer_id', customerId)
          .order('deactivated_at', { ascending: false }),
        supabase
          .from('payment_requests')
          .select('id, amount, paid_at, paystack_reference, status')
          .eq('customer_id', customerId)
          .eq('status', 'paid')
          .order('paid_at', { ascending: false }),
      ]);
      if (cancelled) return;
      setHistory((historyRes.data as DvaHistoryRow[]) || []);
      setPayments((paymentsRes.data as PaymentRow[]) || []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, customerId]);

  // Build period boundaries: each historical DVA was active from
  // the previous deactivation (or beginning of time) up until its own
  // deactivated_at. The active DVA covers everything after the most
  // recent deactivated_at.
  const periods = useMemo(() => {
    // Sorted oldest -> newest
    const sorted = [...history].sort(
      (a, b) => new Date(a.deactivated_at).getTime() - new Date(b.deactivated_at).getTime(),
    );
    const result: Array<{
      key: string;
      label: string;
      account_number: string;
      account_name: string;
      bank_name: string;
      from: Date | null;
      to: Date | null;
      isActive: boolean;
      reason: string | null;
    }> = [];
    let cursor: Date | null = null;
    sorted.forEach((row) => {
      const to = new Date(row.deactivated_at);
      result.push({
        key: row.id,
        label: 'Deactivated',
        account_number: row.account_number,
        account_name: row.account_name,
        bank_name: row.bank_name,
        from: cursor,
        to,
        isActive: false,
        reason: row.deactivation_reason,
      });
      cursor = to;
    });
    if (activeAccount.account_number) {
      result.push({
        key: 'active',
        label: 'Active',
        account_number: activeAccount.account_number,
        account_name: activeAccount.account_name || customerName,
        bank_name: activeAccount.bank_name || 'Wema Bank',
        from: cursor,
        to: null,
        isActive: true,
        reason: null,
      });
    }
    // Newest first
    return result.reverse();
  }, [history, activeAccount, customerName]);

  const paymentsForPeriod = (from: Date | null, to: Date | null) => {
    return payments.filter((p) => {
      if (!p.paid_at) return false;
      const t = new Date(p.paid_at).getTime();
      if (from && t < from.getTime()) return false;
      if (to && t > to.getTime()) return false;
      return true;
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <History className="h-3.5 w-3.5" />
          Account History
        </Button>
      </DialogTrigger>
      <DialogContent className="glass-strong border-border/50 sm:max-w-2xl max-h-[85vh]">
        <DialogHeader>
          <DialogTitle className="font-display">Virtual Account History</DialogTitle>
          <DialogDescription>
            All current and previous virtual accounts assigned to your record, with payments
            received on each account.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[65vh] pr-3">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : periods.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No virtual account on file yet.
            </div>
          ) : (
            <div className="space-y-4">
              {periods.map((period) => {
                const periodPayments = paymentsForPeriod(period.from, period.to);
                const totalPaid = periodPayments.reduce(
                  (sum, p) => sum + Number(p.amount || 0),
                  0,
                );
                return (
                  <div
                    key={period.key}
                    className={`p-4 rounded-lg border ${
                      period.isActive
                        ? 'border-accent/40 bg-accent/5'
                        : 'border-border/50 bg-muted/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                      <Badge
                        variant={period.isActive ? 'outline' : 'secondary'}
                        className={
                          period.isActive
                            ? 'border-accent text-accent text-[10px]'
                            : 'text-[10px]'
                        }
                      >
                        {period.label}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {period.from
                          ? format(period.from, 'd MMM yyyy')
                          : 'Initial'}{' '}
                        →{' '}
                        {period.to ? format(period.to, 'd MMM yyyy, p') : 'Present'}
                      </span>
                    </div>
                    <p className="font-mono font-bold text-base tracking-wide">
                      {period.account_number}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {period.account_name} · {period.bank_name}
                    </p>
                    {period.reason && (
                      <p className="text-[11px] italic text-muted-foreground mt-1">
                        Reason: {period.reason.replace(/_/g, ' ')}
                      </p>
                    )}

                    <div className="mt-3 pt-3 border-t border-border/40">
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground mb-2">
                        Payments received{' '}
                        {periodPayments.length > 0 && (
                          <span className="text-foreground">
                            · {periodPayments.length} · ₦{totalPaid.toLocaleString()}
                          </span>
                        )}
                      </p>
                      {periodPayments.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">
                          No payments recorded for this account.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {periodPayments.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between text-xs gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-medium truncate">
                                  ₦{Number(p.amount).toLocaleString()}
                                </p>
                                {p.paystack_reference && (
                                  <p className="font-mono text-[10px] text-muted-foreground truncate">
                                    {p.paystack_reference}
                                  </p>
                                )}
                              </div>
                              <span className="text-[11px] text-muted-foreground shrink-0">
                                {p.paid_at ? format(new Date(p.paid_at), 'd MMM, p') : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};

export default VirtualAccountHistory;
