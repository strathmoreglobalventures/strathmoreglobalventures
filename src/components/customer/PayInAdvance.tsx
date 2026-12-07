import { useEffect, useMemo, useState } from 'react';
import { format, addMonths, startOfMonth } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Calendar,
  Wallet,
  ArrowRight,
  TrendingUp,
  Info,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { usePaystackInline } from '@/hooks/usePaystackInline';
import { redirectToDashboardSuccess } from '@/lib/paymentRedirect';

interface PayInAdvanceProps {
  customerId: string;
  customerEmail: string | null;
  currentMonthCharge: number;
  currentMonthPaid: boolean;
  totalArrears: number;
  advanceBalance: number;
  advanceMonthsCovered: string[];
  onPaymentInitiated: () => void;
  onAdvanceUpdated: () => void;
}

const PayInAdvance = ({
  customerId,
  customerEmail,
  currentMonthCharge,
  currentMonthPaid,
  totalArrears,
  advanceBalance,
  advanceMonthsCovered,
  onPaymentInitiated,
}: PayInAdvanceProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [paying, setPaying] = useState(false);
  const [resolvedMonthlyCharge, setResolvedMonthlyCharge] = useState<number>(currentMonthCharge);
  const [pricingResolved, setPricingResolved] = useState(false);
  const { openPaystack } = usePaystackInline();

  const isEligible = currentMonthPaid && totalArrears === 0;

  useEffect(() => {
    let active = true;

    const fetchAuthoritativeMonthlyCharge = async () => {
      try {
        const { data, error } = await supabase.functions.invoke('get-customer-monthly-charge', {
          body: { customerId },
        });

        if (error) throw error;
        if (!active) return;

        const serverMonthlyCharge = Number(data?.monthlyCharge || 0);
        const fallbackCharge = currentMonthCharge > 0 ? currentMonthCharge : 0;
        const effectiveCharge = serverMonthlyCharge > 0 ? serverMonthlyCharge : fallbackCharge;
        setResolvedMonthlyCharge(effectiveCharge);
        setPricingResolved(true);
      } catch (error) {
        if (!active) return;
        console.error('Failed to resolve monthly charge for advance payment:', error);
        setResolvedMonthlyCharge(currentMonthCharge);
        setPricingResolved(true);
      }
    };

    void fetchAuthoritativeMonthlyCharge();

    return () => {
      active = false;
    };
  }, [customerId, currentMonthCharge]);

  const effectiveMonthlyCharge = useMemo(
    () => (resolvedMonthlyCharge > 0 ? resolvedMonthlyCharge : currentMonthCharge),
    [resolvedMonthlyCharge, currentMonthCharge],
  );

  // Generate the next 12 future months
  const futureMonths = Array.from({ length: 12 }, (_, i) => {
    const d = addMonths(startOfMonth(new Date()), i + 1);
    return format(d, 'yyyy-MM');
  });

  const totalAmount = selectedMonths.length * effectiveMonthlyCharge;

  const toggleMonth = (month: string) => {
    setSelectedMonths(prev =>
      prev.includes(month) ? prev.filter(m => m !== month) : [...prev, month]
    );
  };

  const handlePayAdvance = async () => {
    if (!customerEmail) {
      toast.error('Email is required for payment');
      return;
    }
    if (selectedMonths.length === 0) {
      toast.error('Please select at least one month');
      return;
    }
    if (effectiveMonthlyCharge <= 0) {
      toast.error('Monthly charge not available');
      return;
    }

    setPaying(true);
    onPaymentInitiated();

    try {
      const { data, error } = await supabase.functions.invoke('process-advance-payment', {
        body: {
          customerId,
          selectedMonths,
          email: customerEmail,
        },
      });

      if (error) {
        console.error('Edge function error:', error);
        throw new Error(typeof error === 'object' && error.message ? error.message : 'Payment service unavailable');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      if (data?.access_code && data?.reference) {
        try {
          await openPaystack({
            email: customerEmail,
            amount: (data.total_to_pay || (totalAmount + 200)) * 100,
            reference: data.reference,
            accessCode: data.access_code,
            onSuccess: (ref) => {
              toast.success('Advance payment successful!');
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
      } else if (data?.success && data?.message) {
        toast.success(data.message);
      } else if (data?.message) {
        toast.error(data.message);
      } else {
        throw new Error('No payment link received');
      }
    } catch (error: any) {
      console.error('Advance payment error:', error);
      toast.error(error?.message || 'Failed to initialize advance payment');
    } finally {
      setPaying(false);
    }
  };

  // Months covered remaining
  const monthsRemaining = advanceMonthsCovered.filter(m => {
    const currentYM = format(new Date(), 'yyyy-MM');
    return m >= currentYM;
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
    >
      <Card className="glass border-border/50 overflow-hidden">
        <CardHeader
          className="bg-gradient-to-r from-primary/10 to-accent/10 border-b border-border/50 cursor-pointer hover:from-primary/15 hover:to-accent/15 transition-colors"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/20 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div>
                <CardTitle className="font-display text-base">Pay in Advance</CardTitle>
                <CardDescription className="text-xs">Pre-pay future months for uninterrupted service</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {advanceBalance > 0 && (
                <Badge variant="secondary" className="bg-accent/20 text-accent border-accent/30">
                  ₦{advanceBalance.toLocaleString()} balance
                </Badge>
              )}
              {isExpanded ? (
                <ChevronUp className="h-5 w-5 text-muted-foreground" />
              ) : (
                <ChevronDown className="h-5 w-5 text-muted-foreground" />
              )}
            </div>
          </div>
        </CardHeader>

        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <CardContent className="p-6 space-y-6">
                {advanceBalance > 0 && (
                  <div className="p-4 rounded-xl bg-accent/10 border border-accent/20 flex items-start gap-3">
                    <Wallet className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-accent">Current Advance Balance</p>
                      <p className="text-2xl font-bold mt-1">₦{advanceBalance.toLocaleString()}</p>
                      {monthsRemaining.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {monthsRemaining.map(m => (
                            <Badge key={m} variant="outline" className="border-accent/30 text-accent text-xs">
                              <Calendar className="h-3 w-3 mr-1" />
                              {format(new Date(m + '-01'), 'MMM yyyy')}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {!isEligible ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="p-4 rounded-xl bg-destructive/10 border border-destructive/30"
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-destructive">Not Eligible for Advance Payment</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          You need to clear your outstanding balance first. Here's why:
                        </p>
                        <ul className="mt-3 space-y-2">
                          {!currentMonthPaid && (
                            <li className="flex items-center gap-2 text-sm">
                              <Badge variant="outline" className="border-destructive/30 text-destructive text-xs">
                                ✗
                              </Badge>
                              <span>Current month bill is unpaid</span>
                            </li>
                          )}
                          {totalArrears > 0 && (
                            <li className="flex items-center gap-2 text-sm">
                              <Badge variant="outline" className="border-destructive/30 text-destructive text-xs">
                                ✗
                              </Badge>
                              <span>Outstanding arrears: <strong>₦{totalArrears.toLocaleString()}</strong></span>
                            </li>
                          )}
                        </ul>
                        <p className="text-xs text-muted-foreground mt-4">
                          Once you clear all dues, you'll be able to pay in advance for future months.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-accent/5 border border-accent/20">
                      <CheckCircle2 className="h-4 w-4 text-accent" />
                      <span className="text-sm text-accent font-medium">You're eligible for advance payment</span>
                    </div>

                    <div className="flex items-start gap-2 p-3 rounded-xl bg-muted/30 border border-border/50">
                      <Info className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                      <p className="text-xs text-muted-foreground">
                        Monthly charge is <span className="font-semibold text-foreground">₦{effectiveMonthlyCharge.toLocaleString()}</span> per month.
                        {!pricingResolved ? ' Resolving your current rate…' : ' Each month you select will be deducted automatically when billing runs.'}
                      </p>
                    </div>

                    <div>
                      <p className="text-sm font-medium mb-3 flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-primary" />
                        Select months to pre-pay
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {futureMonths.map(month => {
                          const isSelected = selectedMonths.includes(month);
                          const isCovered = advanceMonthsCovered.includes(month);
                          return (
                            <motion.button
                              key={month}
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => !isCovered && toggleMonth(month)}
                              disabled={isCovered}
                              className={`relative flex items-center gap-2 p-3 rounded-xl border-2 text-left transition-all text-sm ${
                                isCovered
                                  ? 'border-accent/50 bg-accent/10 cursor-default'
                                  : isSelected
                                    ? 'border-primary bg-primary/10'
                                    : 'border-border/50 bg-muted/20 hover:border-primary/50'
                              }`}
                            >
                              {isCovered ? (
                                <CheckCircle2 className="h-4 w-4 text-accent shrink-0" />
                              ) : (
                                <Checkbox
                                  checked={isSelected}
                                  className="pointer-events-none shrink-0"
                                />
                              )}
                              <div>
                                <span className={`font-medium block ${isCovered ? 'text-accent' : ''}`}>
                                  {format(new Date(month + '-01'), 'MMM yyyy')}
                                </span>
                                {isCovered && <span className="text-xs text-accent">Covered</span>}
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>

                    {selectedMonths.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-4 rounded-xl bg-primary/10 border border-primary/20"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm text-muted-foreground">
                                {selectedMonths.length} month{selectedMonths.length > 1 ? 's' : ''} selected
                              </p>
                              <p className="text-xs text-muted-foreground mt-1">
                                ₦{effectiveMonthlyCharge.toLocaleString()} × {selectedMonths.length}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1 max-w-[180px] justify-end">
                              {[...selectedMonths].sort().map(m => (
                                <Badge key={m} variant="outline" className="border-primary/30 text-primary text-xs">
                                  {format(new Date(m + '-01'), 'MMM yy')}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          <Separator className="bg-border/50" />
                          <div className="text-sm space-y-1">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Payment Amount:</span>
                              <span className="font-medium">₦{totalAmount.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">Processing Fee:</span>
                              <span className="font-medium">₦200.00</span>
                            </div>
                            <Separator className="my-1 bg-border/50" />
                            <div className="flex justify-between font-bold text-primary">
                              <span>Total to Pay:</span>
                              <span>₦{(totalAmount + 200).toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    <Separator className="bg-border/50" />

                    <Button
                      onClick={handlePayAdvance}
                      disabled={paying || selectedMonths.length === 0 || effectiveMonthlyCharge <= 0}
                      size="lg"
                      className="w-full gap-2 h-14 text-lg gradient-primary hover:opacity-90 transition-all"
                    >
                      {paying ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <TrendingUp className="h-5 w-5" />
                          Pay ₦{(totalAmount + 200).toLocaleString()} in Advance
                          <ArrowRight className="h-5 w-5" />
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </motion.div>
  );
};

export default PayInAdvance;
