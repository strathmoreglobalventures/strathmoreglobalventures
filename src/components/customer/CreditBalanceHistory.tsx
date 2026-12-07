import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ArrowDown, ArrowUp, CreditCard, History, ChevronDown, ChevronUp } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface CreditTransaction {
  id: string;
  transaction_type: string;
  amount: number;
  balance_before: number;
  balance_after: number;
  billing_month: string | null;
  notes: string | null;
  created_at: string;
}

interface CreditBalanceHistoryProps {
  customerId: string;
  creditBalance: number;
}

const ITEMS_PER_PAGE = 5;

const CreditBalanceHistory = ({ customerId, creditBalance }: CreditBalanceHistoryProps) => {
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const fetchTransactions = async () => {
      const { data, error } = await supabase
        .from('advance_payment_transactions')
        .select('id, transaction_type, amount, balance_before, balance_after, billing_month, notes, created_at')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        // Filter to only credit-balance related transactions (not advance balance ones)
        const creditTxns = data.filter((t: CreditTransaction) =>
          t.notes?.toLowerCase().includes('credit') ||
          t.notes?.toLowerCase().includes('overpayment')
        );
        setTransactions(creditTxns);
      }
      setLoading(false);
    };
    fetchTransactions();
  }, [customerId]);

  const visibleTransactions = useMemo(() => {
    return expanded ? transactions : transactions.slice(0, ITEMS_PER_PAGE);
  }, [transactions, expanded]);

  if (creditBalance <= 0 && transactions.length === 0) return null;

  return (
    <Card className="border-border/50 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-green-500/15 flex items-center justify-center">
              <History className="h-4 w-4 text-green-500" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold">Credit Balance History</CardTitle>
              <CardDescription className="text-xs">Deposits & deductions from your credit balance</CardDescription>
            </div>
          </div>
          <Badge variant="outline" className="text-green-600 border-green-500/30 bg-green-500/10 font-bold text-xs">
            ₦{creditBalance.toLocaleString()}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-12 bg-muted/50 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">No credit balance transactions yet</p>
        ) : (
          <>
            <div className="space-y-2">
              <AnimatePresence mode="popLayout">
                {visibleTransactions.map((txn) => {
                  const isDeposit = txn.transaction_type === 'deposit' || txn.balance_after > txn.balance_before;
                  return (
                    <motion.div
                      key={txn.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="flex items-center gap-3 p-2.5 rounded-lg bg-muted/30 border border-border/30"
                    >
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${isDeposit ? 'bg-green-500/15' : 'bg-amber-500/15'}`}>
                        {isDeposit ? (
                          <ArrowDown className="h-3.5 w-3.5 text-green-500" />
                        ) : (
                          <ArrowUp className="h-3.5 w-3.5 text-amber-500" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">
                          {isDeposit ? 'Credit Added' : 'Credit Applied'}
                        </p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {txn.billing_month
                            ? format(new Date(txn.billing_month), 'MMM yyyy')
                            : format(new Date(txn.created_at), 'MMM d, yyyy')}
                          {txn.notes && ` • ${txn.notes.slice(0, 60)}${txn.notes.length > 60 ? '…' : ''}`}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className={`text-xs font-bold ${isDeposit ? 'text-green-500' : 'text-amber-600 dark:text-amber-400'}`}>
                          {isDeposit ? '+' : '-'}₦{txn.amount.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Bal: ₦{txn.balance_after.toLocaleString()}
                        </p>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>

            {transactions.length > ITEMS_PER_PAGE && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full mt-2 text-xs text-muted-foreground"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? (
                  <>Show Less <ChevronUp className="h-3 w-3 ml-1" /></>
                ) : (
                  <>Show All ({transactions.length}) <ChevronDown className="h-3 w-3 ml-1" /></>
                )}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default CreditBalanceHistory;
