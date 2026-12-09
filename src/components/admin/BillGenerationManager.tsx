import BillEmailQueueManager from '@/components/admin/BillEmailQueueManager';
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import {
  Calculator,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Calendar,
  Users,
  DollarSign,
  TrendingUp,
  ArrowRight,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);

import { motion, AnimatePresence } from 'framer-motion';
import { format, startOfMonth } from 'date-fns';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

interface CustomerBill {
  id: string;
  customer_id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
}

interface BillGenerationResult {
  billsCreated: number;
  billsUpdated: number;
  billsSkipped: number;
  totalAmount: number;
  totalCustomers: number;
  processedCustomers: number;
  errors?: string[];
}

interface CustomerEmailResult {
  customerName: string;
  email: string | null;
  status: 'sent' | 'skipped';
  reason?: string;
  billingPeriod?: string;
  amount?: number;
}

interface EmailResult {
  emailsSent: number;
  emailsFailed: number;
  errors?: string[];
  customerResults?: CustomerEmailResult[];
}

interface WhatsAppResult {
  messagesSent: number;
  messagesFailed: number;
  errors?: string[];
}

interface BillGenerationManagerProps {
  customerCount: number;
  onBillsGenerated?: () => void;
  customers?: Array<{
    id: string;
    full_name: string;
    unique_id: number;
    housing_number_id: string;
    email?: string | null;
    mobile_number?: string | null;
    whatsapp_number?: string | null;
  }>;
  housingNumbers?: Array<{
    id: string;
    number: string;
    street_id: string;
  }>;
  streets?: Array<{
    id: string;
    name: string;
    estate_id: string;
  }>;
  estates?: Array<{
    id: string;
    name: string;
  }>;
}

const BillGenerationManager = ({ customerCount, onBillsGenerated, customers: propCustomers, housingNumbers: propHousing, streets: propStreets, estates: propEstates }: BillGenerationManagerProps) => {
  const { user } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = format(new Date(), 'yyyy-MM');
    return now >= '2026-02' ? now : '2026-02';
  });
  const [generating, setGenerating] = useState(false);
  const [sendingEmails, setSendingEmails] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [emailPasswordDialogOpen, setEmailPasswordDialogOpen] = useState(false);
  const [whatsAppPasswordDialogOpen, setWhatsAppPasswordDialogOpen] = useState(false);
  const [result, setResult] = useState<BillGenerationResult | null>(null);
  const [emailResult, setEmailResult] = useState<EmailResult | null>(null);
  const [whatsAppResult, setWhatsAppResult] = useState<WhatsAppResult | null>(null);
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [emailSendMode, setEmailSendMode] = useState<'all' | 'unsent_only'>('all');
  const [billSummary, setBillSummary] = useState({
    totalOutstanding: 0,
    totalArrears: 0,
    unpaidCount: 0,
    paidCount: 0,
  });
  const [showUnpaidList, setShowUnpaidList] = useState(false);
  const [unpaidCustomerBills, setUnpaidCustomerBills] = useState<Array<CustomerBill & { customer_name: string; customer_unique_id: number; address: string }>>([]);
  const [showEmailResults, setShowEmailResults] = useState(false);

  useEffect(() => {
    fetchBillSummary();
  }, []);

  const fetchBillSummary = async () => {
    try {
      const { data: bills, error } = await supabase
        .from('customer_bills')
        .select('*')
        .order('billing_month', { ascending: false });

      if (error) throw error;

      const typedBills = (bills || []) as CustomerBill[];
      const currentMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');

      const unpaidBills = typedBills.filter(b => b.status !== 'paid');
      const paidBills = typedBills.filter(b => b.status === 'paid');
      const totalOutstanding = unpaidBills.reduce(
        (sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)),
        0
      );

      const arrearsBills = unpaidBills.filter(b => b.billing_month < currentMonth);
      const totalArrears = arrearsBills.reduce(
        (sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)),
        0
      );

      setBillSummary({
        totalOutstanding,
        totalArrears,
        unpaidCount: unpaidBills.length,
        paidCount: paidBills.length,
      });

      // Build unpaid customer bills with details
      if (propCustomers && propHousing && propStreets && propEstates) {
        const enriched = unpaidBills.map(bill => {
          const cust = propCustomers.find(c => c.id === bill.customer_id);
          const housing = cust ? propHousing.find(h => h.id === cust.housing_number_id) : null;
          const street = housing ? propStreets.find(s => s.id === housing.street_id) : null;
          const estate = street ? propEstates.find(e => e.id === street.estate_id) : null;
          const address = housing
            ? `No ${housing.number}, ${street?.name || ''} St, ${estate?.name || ''} estate`
            : 'N/A';
          return {
            ...bill,
            customer_name: cust?.full_name || 'Unknown',
            customer_unique_id: cust?.unique_id || 0,
            address,
          };
        });
        enriched.sort((a, b) => (Number(b.amount) - Number(b.paid_amount)) - (Number(a.amount) - Number(a.paid_amount)));
        setUnpaidCustomerBills(enriched);
      }
    } catch (error) {
      console.error('Error fetching bill summary:', error);
    }
  };

  const handleGenerateBills = async (force = false) => {
    setPasswordDialogOpen(false);
    setGenerating(true);
    setResult(null);
    setEmailResult(null);
    setWhatsAppResult(null);
    setCurrentRunId(null);

    try {
      const { data, error } = await supabase.functions.invoke('generate-monthly-bills', {
        body: { billingMonth: selectedMonth, force },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setResult(data);

      if (data.alreadyGenerated) {
        toast.info(
          `Bills for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')} were already generated (${data.existingBills} bills). No duplicates created.`,
          {
            action: {
              label: 'Regenerate',
              onClick: () => handleGenerateBills(true),
            },
          },
        );
        await fetchBillSummary();
        onBillsGenerated?.();
        return;
      }

      // Save run record
      if (user) {
        const { data: runData, error: runError } = await supabase
          .from('bill_generation_runs')
          .insert({
            billing_month: `${selectedMonth}-01`,
            bills_created: data.billsCreated,
            bills_updated: data.billsUpdated,
            bills_skipped: data.billsSkipped,
            total_amount: data.totalAmount,
            total_customers: data.totalCustomers,
            generated_by: user.id,
          })
          .select('id')
          .single();

        if (!runError && runData) {
          setCurrentRunId(runData.id);
        }
      }

      toast.success(`Bills generated! ${data.billsCreated} created, ${data.billsUpdated} updated`);
      await fetchBillSummary();
      onBillsGenerated?.();
    } catch (error) {

      console.error('Error generating bills:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to generate bills');
    } finally {
      setGenerating(false);
    }
  };

  const handleSendEmails = async () => {
    setSendingEmails(true);
    setEmailResult(null);

    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
        body: {
          billingMonth: selectedMonth,
          runId: currentRunId,
          sendMode: emailSendMode,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setEmailResult(data);
      setShowEmailResults(true);
      toast.success(`Emails sent! ${data.emailsSent} delivered, ${data.emailsFailed} failed`);
    } catch (error) {
      console.error('Error sending emails:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to send emails');
    } finally {
      setSendingEmails(false);
    }
  };

  const handleSendWhatsApp = async () => {
    setSendingWhatsApp(true);
    setWhatsAppResult(null);

    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-bill-whatsapp', {
        body: {
          billingMonth: selectedMonth,
          runId: currentRunId,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setWhatsAppResult(data);
      toast.success(`WhatsApp notifications logged! ${data.messagesSent} queued, ${data.messagesFailed} failed`);
    } catch (error) {
      console.error('Error sending WhatsApp:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to send WhatsApp notifications');
    } finally {
      setSendingWhatsApp(false);
    }
  };

  const openPasswordDialog = () => {
    if (!selectedMonth) {
      toast.error('Please select a billing month');
      return;
    }
    setPasswordDialogOpen(true);
  };



  return (
    <>
      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
        onConfirm={handleGenerateBills}
        title="Confirm Bill Generation"
        description={`You are about to generate bills for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')} for all ${customerCount} customers. This action requires password confirmation.`}
        confirmText="Generate Bills"
      />
      <PasswordConfirmDialog
        open={emailPasswordDialogOpen}
        onOpenChange={setEmailPasswordDialogOpen}
        onConfirm={handleSendEmails}
        title="Confirm Email Notifications"
        description={`You are about to send bill notification emails to ${emailSendMode === 'unsent_only' ? 'customers who have NOT yet been emailed' : 'all customers with unpaid bills'} for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}. This action requires password confirmation.`}
        confirmText="Send Emails"
      />
      <PasswordConfirmDialog
        open={whatsAppPasswordDialogOpen}
        onOpenChange={setWhatsAppPasswordDialogOpen}
        onConfirm={handleSendWhatsApp}
        title="Confirm WhatsApp Notifications"
        description={`You are about to send WhatsApp bill notifications to all customers with unpaid bills for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}. This action requires password confirmation.`}
        confirmText="Send WhatsApp"
      />

      <Card className="glass border-border/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display">
            <Calculator className="h-5 w-5 text-primary" />
            Monthly Bill Generation
          </CardTitle>
          <CardDescription>
            Generate monthly bills for all customers based on property pricing
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-xl bg-primary/10 border border-primary/20"
            >
              <div className="flex items-center gap-2 text-primary mb-1">
                <Users className="h-4 w-4" />
                <span className="text-xs font-medium">Total Customers</span>
              </div>
              <p className="text-xl font-bold">{customerCount}</p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              className="p-3 rounded-xl bg-accent/10 border border-accent/20"
            >
              <div className="flex items-center gap-2 text-accent mb-1">
                <DollarSign className="h-4 w-4" />
                <span className="text-xs font-medium">Outstanding</span>
              </div>
              <p className="text-xl font-bold">₦{billSummary.totalOutstanding.toLocaleString()}</p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className={`p-3 rounded-xl ${
                billSummary.totalArrears > 0
                  ? 'bg-destructive/10 border border-destructive/20'
                  : 'bg-muted/30 border border-border/50'
              }`}
            >
              <div className={`flex items-center gap-2 mb-1 ${
                billSummary.totalArrears > 0 ? 'text-destructive' : 'text-muted-foreground'
              }`}>
                <TrendingUp className="h-4 w-4" />
                <span className="text-xs font-medium">Net Arrears</span>
              </div>
              <p className={`text-xl font-bold ${billSummary.totalArrears > 0 ? 'text-destructive' : ''}`}>
                ₦{billSummary.totalArrears.toLocaleString()}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 }}
              className="p-3 rounded-xl bg-muted/30 border border-border/50 cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => setShowUnpaidList(!showUnpaidList)}
            >
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <FileText className="h-4 w-4" />
                <span className="text-xs font-medium">Unpaid Bills</span>
                <span className="text-[10px] ml-auto text-primary">
                  {showUnpaidList ? '▲ Hide' : '▼ View'}
                </span>
              </div>
              <p className="text-xl font-bold">{billSummary.unpaidCount}</p>
            </motion.div>
          </div>

          {/* Unpaid Bills Customer List */}
          <AnimatePresence>
            {showUnpaidList && unpaidCustomerBills.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-xl border border-border/50 overflow-hidden"
              >
                <div className="p-3 bg-muted/20 border-b border-border/50 flex items-center justify-between">
                  <h4 className="text-sm font-semibold flex items-center gap-2">
                    <FileText className="h-4 w-4 text-destructive" />
                    Customers with Unpaid Bills ({unpaidCustomerBills.length})
                  </h4>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-border/30">
                  {unpaidCustomerBills.map((bill) => (
                    <div key={bill.id} className="p-3 hover:bg-muted/30 transition-colors">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {bill.customer_unique_id.toString().padStart(5, '0')}
                            </Badge>
                            <span className="text-sm font-medium truncate">{bill.customer_name}</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5">📍 {bill.address}</p>
                          <p className="text-[10px] text-muted-foreground">
                            Bill: {format(new Date(bill.billing_month), 'MMMM yyyy')} • Due: {format(new Date(bill.due_date), 'MMM d, yyyy')}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold text-destructive">
                            ₦{(Number(bill.amount) - Number(bill.paid_amount)).toLocaleString()}
                          </p>
                          {Number(bill.paid_amount) > 0 && (
                            <p className="text-[10px] text-muted-foreground">
                              Paid: ₦{Number(bill.paid_amount).toLocaleString()} of ₦{Number(bill.amount).toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <Separator className="bg-border/50" />

          {/* Month Selection */}
          <div className="space-y-3">
            <Label htmlFor="billing-month" className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              Select Billing Month
            </Label>
            <Input
              id="billing-month"
              type="month"
              min="2026-02"
              value={selectedMonth}
              onChange={(e) => {
                const v = e.target.value;
                if (v && v < '2026-02') {
                  toast.error('Billing months are available from February 2026 onwards');
                  return;
                }
                setSelectedMonth(v);
                setResult(null);
                setEmailResult(null);
                setWhatsAppResult(null);
                setCurrentRunId(null);
              }}
              className="max-w-xs bg-muted/30 border-border/50"
            />


            <p className="text-xs text-muted-foreground">
              Bills will be generated for {format(new Date(selectedMonth + '-01'), 'MMMM yyyy')} with due date on the 15th
            </p>
          </div>

          {/* Generate Button */}
          <Button
            onClick={openPasswordDialog}
            disabled={generating || !selectedMonth}
            size="lg"
            className="w-full gap-2 h-12 gradient-primary hover:opacity-90"
          >
            {generating ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Generating Bills...
              </>
            ) : (
              <>
                <Calculator className="h-5 w-5" />
                Generate Bills for {format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}
                <ArrowRight className="h-5 w-5" />
              </>
            )}
          </Button>

          {/* Result Display */}
          <AnimatePresence>
            {result && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-4"
              >
                <div className="p-4 rounded-xl bg-accent/10 border border-accent/30">
                  <div className="flex items-center gap-3 mb-3">
                    <CheckCircle2 className="h-6 w-6 text-accent" />
                    <div>
                      <h4 className="font-bold text-accent">Bills Generated Successfully</h4>
                      <p className="text-xs text-muted-foreground">
                        Processed {result.processedCustomers} of {result.totalCustomers} customers
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Created</p>
                      <p className="font-bold text-lg text-accent">{result.billsCreated}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Updated</p>
                      <p className="font-bold text-lg">{result.billsUpdated}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Skipped</p>
                      <p className={`font-bold text-lg ${result.billsSkipped > 0 ? 'text-amber-500' : ''}`}>
                        {result.billsSkipped}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Total Amount</p>
                      <p className="font-bold text-lg text-accent">₦{result.totalAmount.toLocaleString()}</p>
                    </div>
                  </div>
                </div>

                {result.errors && result.errors.length > 0 && (
                  <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/30">
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                      <span className="font-medium text-destructive">
                        {result.errors.length} Error{result.errors.length > 1 ? 's' : ''} Occurred
                      </span>
                    </div>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      {result.errors.slice(0, 5).map((err, i) => (
                        <li key={i}>• {err}</li>
                      ))}
                      {result.errors.length > 5 && (
                        <li>...and {result.errors.length - 5} more</li>
                      )}
                    </ul>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <Separator className="bg-border/50" />

          {/* Send Notifications Section - Always visible */}
          <div className="space-y-4">
            <h4 className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
              <Send className="h-4 w-4" />
              Send Bill Notifications for {format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}
            </h4>

            {/* Send Email Notifications */}
            <div className="p-4 rounded-xl bg-muted/20 border border-border/50 space-y-3">
              <div className="flex items-center gap-3 mb-1">
                <Mail className="h-5 w-5 text-primary" />
                <div>
                  <h4 className="font-bold">Send Bill Statements via Email</h4>
                  <p className="text-xs text-muted-foreground">
                    Send email notifications to customers with unpaid bills for {format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Send Mode</Label>
                <Select value={emailSendMode} onValueChange={(v) => setEmailSendMode(v as 'all' | 'unsent_only')}>
                  <SelectTrigger className="bg-muted/30 border-border/50">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Send to all customers with unpaid bills</SelectItem>
                    <SelectItem value="unsent_only">Send only to those not yet emailed this month</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                onClick={() => setEmailPasswordDialogOpen(true)}
                disabled={sendingEmails || !selectedMonth}
                className="w-full gap-2 h-10"
                variant="outline"
              >
                {sendingEmails ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending Emails...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    {emailSendMode === 'unsent_only' ? 'Send to Unsent Customers' : 'Send to All Customers'}
                  </>
                )}
              </Button>
            </div>

            {/* Email Result */}
            <AnimatePresence>
              {emailResult && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="p-4 rounded-xl bg-primary/10 border border-primary/30"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <Mail className="h-5 w-5 text-primary" />
                    <h4 className="font-bold text-primary">Email Notifications Sent</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Delivered</p>
                      <p className="font-bold text-lg text-accent">{emailResult.emailsSent}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Failed</p>
                      <p className={`font-bold text-lg ${emailResult.emailsFailed > 0 ? 'text-destructive' : ''}`}>
                        {emailResult.emailsFailed}
                      </p>
                    </div>
                  </div>
                  {emailResult.errors && emailResult.errors.length > 0 && (
                    <div className="mt-3 text-sm text-muted-foreground">
                      {emailResult.errors.slice(0, 3).map((err, i) => (
                        <p key={i} className="text-xs">• {err}</p>
                      ))}
                      {emailResult.errors.length > 3 && (
                        <p className="text-xs">...and {emailResult.errors.length - 3} more</p>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Send WhatsApp Notifications */}
            <div className="p-4 rounded-xl bg-muted/20 border border-border/50">
              <div className="flex items-center gap-3 mb-3">
                <WhatsAppIcon className="h-5 w-5 text-accent" />
                <div>
                  <h4 className="font-bold">Send Bill Notifications via WhatsApp</h4>
                  <p className="text-xs text-muted-foreground">
                    Queue WhatsApp notifications to all customers with unpaid bills for {format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}
                  </p>
                </div>
              </div>

              <Button
                onClick={() => setWhatsAppPasswordDialogOpen(true)}
                disabled={sendingWhatsApp || !selectedMonth}
                className="w-full gap-2 h-10"
                variant="outline"
              >
                {sendingWhatsApp ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending WhatsApp Notifications...
                  </>
                ) : (
                  <>
                    <WhatsAppIcon className="h-4 w-4" />
                    Send WhatsApp Notifications
                  </>
                )}
              </Button>
            </div>

            {/* WhatsApp Result */}
            <AnimatePresence>
              {whatsAppResult && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="p-4 rounded-xl bg-accent/10 border border-accent/30"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <WhatsAppIcon className="h-5 w-5 text-accent" />
                    <h4 className="font-bold text-accent">WhatsApp Notifications Queued</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Queued</p>
                      <p className="font-bold text-lg text-accent">{whatsAppResult.messagesSent}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Failed</p>
                      <p className={`font-bold text-lg ${whatsAppResult.messagesFailed > 0 ? 'text-destructive' : ''}`}>
                        {whatsAppResult.messagesFailed}
                      </p>
                    </div>
                  </div>
                  {whatsAppResult.errors && whatsAppResult.errors.length > 0 && (
                    <div className="mt-3 text-sm text-muted-foreground">
                      {whatsAppResult.errors.slice(0, 3).map((err, i) => (
                        <p key={i} className="text-xs">• {err}</p>
                      ))}
                      {whatsAppResult.errors.length > 3 && (
                        <p className="text-xs">...and {whatsAppResult.errors.length - 3} more</p>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </CardContent>
      </Card>

      <Dialog open={showEmailResults} onOpenChange={setShowEmailResults}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              Email Notification Results
            </DialogTitle>
            {emailResult?.customerResults && (
              <DialogDescription>
                <span className="text-accent font-semibold">
                  {emailResult.customerResults.filter(r => r.status === 'sent').length} Sent
                </span>
                {' · '}
                <span className="text-amber-500 font-semibold">
                  {emailResult.customerResults.filter(r => r.status === 'skipped').length} Skipped
                </span>
              </DialogDescription>
            )}
          </DialogHeader>
          <ScrollArea className="flex-1 max-h-[60vh] pr-2">
            <div className="space-y-2">
              {emailResult?.customerResults?.map((cr, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-lg border ${
                    cr.status === 'sent'
                      ? 'bg-accent/5 border-accent/20'
                      : 'bg-amber-500/5 border-amber-500/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{cr.customerName}</p>
                      {cr.email && (
                        <p className="text-xs text-muted-foreground truncate">{cr.email}</p>
                      )}
                    </div>
                    <Badge
                      className={`shrink-0 text-[10px] ${
                        cr.status === 'sent'
                          ? 'bg-accent/20 text-accent border-accent/30'
                          : 'bg-amber-500/20 text-amber-600 border-amber-500/30'
                      }`}
                    >
                      {cr.status === 'sent' ? 'Sent' : 'Skipped'}
                    </Badge>
                  </div>
                  {cr.status === 'sent' && cr.billingPeriod && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {cr.billingPeriod} · ₦{cr.amount?.toLocaleString()}
                    </p>
                  )}
                  {cr.status === 'skipped' && cr.reason && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{cr.reason}</p>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
          <div className="pt-3 border-t border-border/50">
            <Button onClick={() => setShowEmailResults(false)} className="w-full" variant="outline">
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default BillGenerationManager;
