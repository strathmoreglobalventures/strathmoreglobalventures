import { useState, useEffect } from 'react';
import { format, startOfMonth } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ExternalLink,
  Calendar,
  TrendingDown,
  Wallet,
  Clock,
  Banknote,
  ArrowRight,
} from 'lucide-react';
import { usePaystackInline } from '@/hooks/usePaystackInline';
import { redirectToDashboardSuccess } from '@/lib/paymentRedirect';

interface CustomerBill {
  id: string;
  customer_id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
  is_pre_digital: boolean;
}

interface SpacePricingItem {
  category: string;
  property_type: string;
  units_occupied: number;
  price_per_unit: number | null;
  monthly_total: number;
}

interface BillingSummaryProps {
  customerId: string;
  customerEmail: string | null;
  onPaymentInitiated: () => void;
  prefetchedBills?: CustomerBill[];
  prefetchedPayments?: { id: string; paid_at: string | null; paystack_reference: string | null; status: string }[];
  onSummaryComputed?: (summary: PaymentSummary) => void;
  spacePricing?: SpacePricingItem[];
  monthlyChargeTotal?: number;
}

interface PaymentSummary {
  currentMonthCharge: number;
  netArrears: number;
  preDigitalArrears: number;
  digitalBillingArrears: number;
  totalCharge: number;
  lastPaymentDate: string | null;
  lastPaymentChannel: string | null;
  currentBill: CustomerBill | null;
  arrearsBills: CustomerBill[];
  hasUnpaidBills: boolean;
  currentMonthPaid: boolean;
}

const BillingSummary = ({ customerId, customerEmail, onPaymentInitiated, prefetchedBills, prefetchedPayments, onSummaryComputed, spacePricing, monthlyChargeTotal }: BillingSummaryProps) => {
  const [loading, setLoading] = useState(!prefetchedBills);
  const [paying, setPaying] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<'full' | 'current'>('full');
  const { openPaystack } = usePaystackInline();
  const [summary, setSummary] = useState<PaymentSummary>({
    currentMonthCharge: 0,
    netArrears: 0,
    preDigitalArrears: 0,
    digitalBillingArrears: 0,
    totalCharge: 0,
    lastPaymentDate: null,
    lastPaymentChannel: null,
    currentBill: null,
    arrearsBills: [],
    hasUnpaidBills: false,
    currentMonthPaid: false,
  });

  useEffect(() => {
    if (prefetchedBills) {
      computeSummary(prefetchedBills, prefetchedPayments);
    } else {
      fetchBillingSummary();
    }
  }, [customerId, prefetchedBills, prefetchedPayments]);

  // Realtime subscription: separate effect so it only runs once per customerId
  // and always tears down cleanly (prevents "cannot add postgres_changes
  // callbacks after subscribe()" on remount).
  useEffect(() => {
    if (!customerId) return;
    const cleanup = setupRealtimeSubscription();
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const computeSummary = (bills: CustomerBill[], payments?: { id: string; paid_at: string | null; paystack_reference: string | null; status: string }[]) => {
    const typedBills = bills;
    const currentMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');

    const currentBill = typedBills.find(b => b.billing_month === currentMonth) || null;
    const currentMonthCharge = currentBill 
      ? Number(currentBill.amount) - Number(currentBill.paid_amount)
      : 0;

    const arrearsBills = typedBills.filter(
      b => b.billing_month < currentMonth && b.status !== 'paid'
    );
    
    const preDigitalArrears = arrearsBills
      .filter(b => b.is_pre_digital)
      .reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);
    
    const digitalBillingArrears = arrearsBills
      .filter(b => !b.is_pre_digital)
      .reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);

    const netArrears = preDigitalArrears + digitalBillingArrears;
    const totalCharge = currentMonthCharge + netArrears;

    // Derive last payment from prefetched payments if available
    let lastPaymentDate: string | null = null;
    let lastPaymentChannel: string | null = null;

    if (payments) {
      const lastPaid = payments.find(p => p.status === 'paid' && p.paid_at);
      if (lastPaid) {
        lastPaymentDate = lastPaid.paid_at;
        if (lastPaid.paystack_reference) {
          lastPaymentChannel = lastPaid.paystack_reference.startsWith('DVA_') ? 'Virtual Account' : 'Paystack';
        }
      }
    }

    setSummary({
      currentMonthCharge,
      netArrears,
      preDigitalArrears,
      digitalBillingArrears,
      totalCharge,
      lastPaymentDate,
      lastPaymentChannel,
      currentBill,
      arrearsBills,
      hasUnpaidBills: typedBills.some(b => b.status !== 'paid'),
      currentMonthPaid: currentBill ? currentBill.status === 'paid' : true,
    });
    setLoading(false);
    onSummaryComputed?.({
      currentMonthCharge,
      netArrears,
      preDigitalArrears,
      digitalBillingArrears,
      totalCharge,
      lastPaymentDate,
      lastPaymentChannel,
      currentBill,
      arrearsBills,
      hasUnpaidBills: typedBills.some(b => b.status !== 'paid'),
      currentMonthPaid: currentBill ? currentBill.status === 'paid' : true,
    });
  };

  const fetchBillingSummary = async () => {
    try {
      const { data: bills, error: billsError } = await supabase
        .from('customer_bills')
        .select('*')
        .eq('customer_id', customerId)
        .order('billing_month', { ascending: false });

      if (billsError) throw billsError;

      const typedBills = (bills || []) as CustomerBill[];

      // Fetch last payment
      const { data: lastPayment } = await supabase
        .from('payment_requests')
        .select('paid_at, paystack_reference, status, id')
        .eq('customer_id', customerId)
        .eq('status', 'paid')
        .order('paid_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      computeSummary(typedBills, lastPayment ? [lastPayment] : []);
    } catch (error) {
      console.error('Error fetching billing summary:', error);
      toast.error('Failed to load billing information');
      setLoading(false);
    }
  };

  const setupRealtimeSubscription = () => {
    // Unique channel name per customer + instance prevents collisions when the
    // component remounts (React StrictMode, refresh, tab restore) while an
    // old channel is still tearing down.
    const channelName = `billing-updates-${customerId}-${Math.random().toString(36).slice(2, 8)}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'customer_bills',
            filter: `customer_id=eq.${customerId}`,
          },
          () => {
            fetchBillingSummary();
            toast.success('Billing information updated!');
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('[Realtime] billing-updates subscription failed:', err);
    }

    return () => {
      try { if (channel) supabase.removeChannel(channel); } catch { /* noop */ }
    };
  };

  const handlePayment = async () => {
    if (!customerEmail) {
      toast.error('Email is required for payment');
      return;
    }

    const amountToPay = paymentAmount === 'full' 
      ? summary.totalCharge 
      : summary.currentMonthCharge;

    if (amountToPay <= 0) {
      toast.info('No outstanding balance to pay');
      return;
    }

    setPaying(true);
    onPaymentInitiated();

    try {
      const { data, error } = await supabase.functions.invoke('generate-payment-link', {
        body: {
          customerId,
          amount: amountToPay,
          email: customerEmail,
          paymentType: paymentAmount,
        },
      });

      if (error) {
        console.error('Edge function error:', error);
        throw new Error(typeof error === 'object' && error.message ? error.message : 'Payment service unavailable');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      // Prefer inline popup with access_code, fallback to redirect
      if (data?.access_code && data?.reference) {
        try {
          await openPaystack({
            email: customerEmail,
            amount: (data.total_to_pay || (amountToPay + 200)) * 100,
            reference: data.reference,
            accessCode: data.access_code,
            onSuccess: (ref) => {
              toast.success('Payment successful!');
              redirectToDashboardSuccess(ref);
            },
            onClose: () => {
              toast.info('Payment cancelled');
              setPaying(false);
            },
          });
        } catch (popupError) {
          console.warn('Inline checkout failed, falling back to redirect:', popupError);
          if (data?.authorization_url) {
            window.location.href = data.authorization_url;
          }
        }
      } else if (data?.authorization_url) {
        window.location.href = data.authorization_url;
      } else {
        throw new Error('No payment link received');
      }
    } catch (error: any) {
      console.error('Payment error:', error);
      toast.error(error?.message || 'Failed to initialize payment. Please try again.');
      setPaying(false);
    }
  };

  if (loading) {
    return (
      <Card className="glass border-border/50">
        <CardContent className="py-12 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
    >
      <Card className="glass border-border/50 overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-primary/10 to-accent/10 border-b border-border/50">
          <CardTitle className="flex items-center gap-2 font-display">
            <Wallet className="h-5 w-5 text-primary" />
            Billing Summary
          </CardTitle>
          <CardDescription>Your current charges and payment options</CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          {!summary.hasUnpaidBills ? (
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className="text-center py-8"
            >
              <div className="w-16 h-16 rounded-full bg-accent/20 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="h-8 w-8 text-accent" />
              </div>
              <h3 className="text-xl font-bold text-accent mb-2">All Paid Up!</h3>
              <p className="text-muted-foreground">You have no outstanding bills</p>
            </motion.div>
          ) : (
            <div className="space-y-6">
              {/* Monthly Charge Breakdown */}
              {spacePricing && spacePricing.length > 0 && (
                <div className="p-4 rounded-xl bg-muted/30 border border-border/50 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Monthly Charge Breakdown</p>
                  {spacePricing.map((sp, i) => (
                    <div key={i} className="flex items-center justify-between py-1.5 border-b border-border/20 last:border-0">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-[10px]">{sp.category}</Badge>
                        <span className="text-xs font-medium">{sp.property_type}</span>
                        <span className="text-xs text-muted-foreground">× {sp.units_occupied}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-muted-foreground">
                          {sp.price_per_unit != null ? `₦${Number(sp.price_per_unit).toLocaleString()} each` : ''}
                        </span>
                        <span className="text-xs font-bold text-foreground">₦{Number(sp.monthly_total).toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
                  {(monthlyChargeTotal ?? 0) > 0 && (
                    <div className="flex items-center justify-between pt-2 border-t border-border/30">
                      <span className="text-xs font-semibold">Total Monthly Charge</span>
                      <span className="text-sm font-bold text-primary">₦{(monthlyChargeTotal ?? 0).toLocaleString()}/mo</span>
                    </div>
                  )}
                </div>
              )}

              {/* Billing Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Current Month Charge */}
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  className="p-4 rounded-xl bg-primary/10 border border-primary/20"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <Calendar className="h-5 w-5 text-primary" />
                    <span className="text-sm font-medium text-primary">Current Month Charge</span>
                  </div>
                  <p className="text-2xl font-bold">
                    ₦{summary.currentMonthCharge.toLocaleString()}
                  </p>
                  {summary.currentBill && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {format(new Date(summary.currentBill.billing_month), 'MMMM yyyy')}
                    </p>
                  )}
                </motion.div>

                {/* Pre-Digital Arrears */}
                {summary.preDigitalArrears > 0 && (
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20"
                  >
                    <div className="flex items-center gap-3 mb-2">
                      <TrendingDown className="h-5 w-5 text-amber-500" />
                      <span className="text-sm font-medium text-amber-500">Pre-Digital Arrears</span>
                    </div>
                    <p className="text-2xl font-bold text-amber-500">
                      ₦{summary.preDigitalArrears.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Before digital billing era
                    </p>
                  </motion.div>
                )}

                {/* Digital Billing Arrears */}
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  className={`p-4 rounded-xl ${
                    summary.digitalBillingArrears > 0 
                      ? 'bg-destructive/10 border border-destructive/20' 
                      : 'bg-muted/30 border border-border/50'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <TrendingDown className={`h-5 w-5 ${summary.digitalBillingArrears > 0 ? 'text-destructive' : 'text-muted-foreground'}`} />
                    <span className={`text-sm font-medium ${summary.digitalBillingArrears > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                      Digital Billing Arrears
                    </span>
                  </div>
                  <p className={`text-2xl font-bold ${summary.digitalBillingArrears > 0 ? 'text-destructive' : ''}`}>
                    ₦{summary.digitalBillingArrears.toLocaleString()}
                  </p>
                  {summary.arrearsBills.filter(b => !b.is_pre_digital).length > 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {summary.arrearsBills.filter(b => !b.is_pre_digital).length} overdue bill{summary.arrearsBills.filter(b => !b.is_pre_digital).length > 1 ? 's' : ''}
                    </p>
                  )}
                </motion.div>

                {/* Total Charge */}
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  className="p-4 rounded-xl bg-accent/10 border border-accent/20"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <Banknote className="h-5 w-5 text-accent" />
                    <span className="text-sm font-medium text-accent">Total Charge</span>
                  </div>
                  <p className="text-2xl font-bold text-accent">
                    ₦{summary.totalCharge.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Amount due
                  </p>
                </motion.div>
              </div>

              {/* Arrears Warning */}
              <AnimatePresence>
                {summary.netArrears > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="p-4 rounded-xl bg-destructive/10 border border-destructive/30"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-destructive">Overdue Bills</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          You have ₦{summary.netArrears.toLocaleString()} in arrears from previous months. 
                          Please settle to avoid service disruption.
                        </p>
                        <div className="flex flex-wrap gap-2 mt-3">
                          {summary.arrearsBills.map(bill => (
                            <Badge 
                              key={bill.id}
                              variant="outline" 
                              className="border-destructive/30 text-destructive"
                            >
                              {format(new Date(bill.billing_month), 'MMM yyyy')}: ₦{(bill.amount - bill.paid_amount).toLocaleString()}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <Separator className="bg-border/50" />

              {/* Payment Options */}
              <div className="space-y-4">
                <h4 className="font-medium flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-primary" />
                  Payment Options
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Pay Current Only (only if arrears exist) */}
                  {summary.netArrears > 0 && summary.currentMonthCharge > 0 && (
                    <button
                      onClick={() => setPaymentAmount('current')}
                      className={`p-4 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
                        paymentAmount === 'current'
                          ? 'border-primary bg-primary/10'
                          : 'border-border/50 bg-muted/20 hover:border-primary/50'
                      }`}
                      style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium">Current Month Charge Only</span>
                        {paymentAmount === 'current' && (
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                        )}
                      </div>
                      <p className="text-xl font-bold">₦{summary.currentMonthCharge.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Minimum payment</p>
                    </button>
                  )}

                  {/* Pay Full */}
                  <button
                    onClick={() => setPaymentAmount('full')}
                    className={`p-4 rounded-xl border-2 text-left transition-all active:scale-[0.98] ${
                      paymentAmount === 'full'
                        ? 'border-accent bg-accent/10'
                        : 'border-border/50 bg-muted/20 hover:border-accent/50'
                    } ${!summary.netArrears ? 'sm:col-span-2' : ''}`}
                    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium">
                        {summary.netArrears > 0 ? 'Pay All Outstanding' : 'Pay Current Bill'}
                      </span>
                      {paymentAmount === 'full' && (
                        <CheckCircle2 className="h-4 w-4 text-accent" />
                      )}
                    </div>
                    <p className="text-xl font-bold">₦{summary.totalCharge.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">
                      {summary.netArrears > 0 ? 'Clear all bills' : 'Full payment'}
                    </p>
                  </button>
                </div>

                {/* Fee Breakdown */}
                {summary.totalCharge > 0 && (
                  <div className="bg-muted/30 rounded-lg p-3 text-sm space-y-1 border border-border/50">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Payment Amount:</span>
                      <span className="font-medium">₦{(paymentAmount === 'full' ? summary.totalCharge : summary.currentMonthCharge).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Processing Fee:</span>
                      <span className="font-medium">₦200.00</span>
                    </div>
                    <Separator className="my-1" />
                    <div className="flex justify-between font-bold">
                      <span>Total to Pay:</span>
                      <span>₦{((paymentAmount === 'full' ? summary.totalCharge : summary.currentMonthCharge) + 200).toLocaleString()}</span>
                    </div>
                  </div>
                )}

                {/* Pay Button */}
                <button
                  onClick={handlePayment}
                  disabled={paying || summary.totalCharge <= 0}
                  className="w-full flex items-center justify-center gap-2 h-14 text-lg font-semibold rounded-lg gradient-primary text-primary-foreground hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none transition-opacity"
                  style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                >
                {paying ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-5 w-5" />
                      Pay ₦{((paymentAmount === 'full' ? summary.totalCharge : summary.currentMonthCharge) + 200).toLocaleString()}
                      <ArrowRight className="h-5 w-5 ml-2" />
                    </>
                  )}
                </button>
              </div>

              <Separator className="bg-border/50" />

              {/* Last Payment Info */}
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  <span>Last Payment:</span>
                </div>
                <div className="text-right">
                  {summary.lastPaymentDate ? (
                    <div>
                      <span className="font-medium">
                        {format(new Date(summary.lastPaymentDate), 'MMM d, yyyy')}
                      </span>
                      {summary.lastPaymentChannel && (
                        <Badge variant="outline" className="ml-2 text-xs">
                          {summary.lastPaymentChannel}
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">No previous payments</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default BillingSummary;
