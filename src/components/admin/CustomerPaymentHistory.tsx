import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { History, Loader2, Receipt as ReceiptIcon } from 'lucide-react';
import PaymentReceipt from '@/components/PaymentReceipt';
import TablePagination from '@/components/TablePagination';
import { usePagination } from '@/hooks/usePagination';

interface PaymentRow {
  id: string;
  customer_id: string;
  amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  paystack_reference: string | null;
  verify_token?: string | null;
  allocation_months?: any;
  remaining_months?: any;
}

interface Props {
  customerId: string;
  customerName: string;
  customerUniqueId: number;
  customerEmail?: string | null;
  customerAddress?: string;
}

export default function CustomerPaymentHistory({
  customerId,
  customerName,
  customerUniqueId,
  customerEmail,
  customerAddress,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [bills, setBills] = useState<any[]>([]);
  const [creditBalance, setCreditBalance] = useState(0);
  const [selected, setSelected] = useState<PaymentRow | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [paymentsRes, billsRes, custRes] = await Promise.all([
        supabase.from('payment_requests').select('*').eq('customer_id', customerId).order('created_at', { ascending: false }),
        supabase.from('customer_bills').select('*').eq('customer_id', customerId),
        supabase.from('customers').select('credit_balance').eq('id', customerId).maybeSingle(),
      ]);
      setPayments(((paymentsRes.data as unknown as PaymentRow[]) || []).filter((p) => p.status === 'paid' || p.status === 'refunded'));
      setBills(billsRes.data || []);
      setCreditBalance(Number((custRes.data as any)?.credit_balance || 0));
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);
Chronologicalge, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(payments);

              
                // Chronological ledger replay using the customer's complete bill/payment history
                type LedgerEvent = { date: Date; type: 'bill' | 'payment'; amount: number; paymentId?: string };
                const events: LedgerEvent[] = [];
                for (const bill of receiptLedger.bills) {
                  if (bill.billing_month) {
                    events.push({ date: new Date(bill.billing_month), type: 'bill', amount: Number(bill.amount) });
                  }
                }
                const custPayments = receiptLedger.payments.filter((p: any) => p.status === 'paid' && p.paid_at);
                for (const p of custPayments) {
                  events.push({ date: new Date(p.paid_at!), type: 'payment', amount: p.amount, paymentId: p.id });
                }
                events.sort((a, b) => a.date.getTime() - b.date.getTime());

                let runningDebt = 0;
                let runningCredit = 0;
                const snapshots = new Map<string, { before: number; after: number; credit: number }>();

                for (const event of events) {
                  if (event.type === 'bill') {
                    if (runningCredit >= event.amount) {
                      runningCredit -= event.amount;
                    } else {
                      const remainingBill = event.amount - runningCredit;
                      runningCredit = 0;
                      runningDebt += remainingBill;
                    }
                  } else {
                    const beforeDebt = runningDebt;
                    if (event.amount >= runningDebt) {
                      const overflow = event.amount - runningDebt;
                      runningDebt = 0;
                      runningCredit += overflow;
                    } else {
                      runningDebt -= event.amount;
                    }
                    snapshots.set(event.paymentId!, { before: beforeDebt, after: runningDebt, credit: runningCredit });
                  }
                }

                const snapshot = snapshots.get(selectedReceipt.id);
                const prev = custPayments
                  .filter((p: any) => selectedReceipt.paid_at && new Date(p.paid_at!) < new Date(selectedReceipt.paid_at!) && p.id !== selectedReceipt.id)
                  .sort((a: any, b: any) => new Date(b.paid_at!).getTime() - new Date(a.paid_at!).getTime());

                return {
                  balanceBefore: snapshot?.before ?? 0,
                  balanceAfter: snapshot?.after ?? 0,
                  creditBalance: snapshot?.credit ?? Number((customer as any)?.credit_balance || 0),
                  lastPaymentDate: prev[0]?.paid_at || null,
                };
            


  const totalPaid = payments.filter((p) => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0);

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-blue-600 hover:bg-blue-500/10"
            onClick={() => setOpen(true)}
          >
            <History className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>Payment history and receipts</p>
        </TooltipContent>
      </Tooltip>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ReceiptIcon className="h-4 w-4 text-primary" />
              Payment history — {customerName}
            </DialogTitle>
            <DialogDescription>
              Customer {customerUniqueId}
              {payments.length > 0 && ` • ${payments.length} payment${payments.length !== 1 ? 's' : ''} • Total paid ₦${totalPaid.toLocaleString()}`}
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : payments.length === 0 ? (
            <p className="text-center py-10 text-sm text-muted-foreground">No payments recorded for this customer yet.</p>
          ) : (
            <>
              <div className="space-y-2">
                {pageItems.map((p) => {
                  const months = Array.isArray(p.allocation_months) ? p.allocation_months : [];
                  return (
                    <div key={p.id} className="rounded-lg border border-border/50 p-3 bg-muted/20">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm">₦{Number(p.amount).toLocaleString()}</span>
                            {p.status === 'refunded' ? (
                              <Badge className="text-[10px] px-1.5 py-0 bg-orange-500/20 text-orange-600 border border-orange-500/30">Refunded</Badge>
                            ) : (
                              <Badge className="text-[10px] px-1.5 py-0 bg-emerald-500/20 text-emerald-600 border border-emerald-500/30">Paid</Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {p.paid_at ? format(new Date(p.paid_at), 'd MMM yyyy, h:mm a') : format(new Date(p.created_at), 'd MMM yyyy')}
                            {p.paystack_reference ? ` • Ref ${p.paystack_reference}` : ''}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">Transaction fee: ₦200</p>
                          {months.length > 0 && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Covers: {months.map((m: any) => m.label || m.month).join(', ')}
                            </p>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => { setSelected(p); setReceiptOpen(true); }}
                        >
                          <ReceiptIcon className="h-3.5 w-3.5" />
                          Receipt
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {totalPages > 1 && (
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  startIndex={startIndex}
                  endIndex={endIndex}
                  onPage={setPage}
                  hasNext={hasNext}
                  hasPrev={hasPrev}
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {selected && (
        <PaymentReceipt
          open={receiptOpen}
          onOpenChange={(o) => { setReceiptOpen(o); if (!o) setSelected(null); }}
          payment={selected as any}
          customerName={customerName}
          customerEmail={customerEmail || undefined}
          customerId={customerUniqueId}
          customerAddress={customerAddress}
          creditBalance={creditBalance}
          {...ledgerFor(selected)}
        />
      )}
    </>
  );
}
