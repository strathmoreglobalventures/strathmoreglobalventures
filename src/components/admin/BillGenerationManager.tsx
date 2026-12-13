import BillEmailQueueManager from './BillEmailQueueManager';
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
import { motion, AnimatePresence } from 'framer-motion';
import { format, startOfMonth } from 'date-fns';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';
import { sanitizeUserFacingError, sanitizeCustomerReason } from '@/lib/errorSanitizer';

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
  </svg>
);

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

export const BillGenerationManager = ({
  customerCount,
  onBillsGenerated,
  customers = [],
  housingNumbers = [],
  streets = [],
  estates = [],
}: BillGenerationManagerProps) => {
  const { user } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>(
    format(startOfMonth(new Date()), 'yyyy-MM')
  );
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<BillGenerationResult | null>(null);
  const [sendingEmails, setSendingEmails] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [emailResult, setEmailResult] = useState<EmailResult | null>(null);
  const [whatsAppResult, setWhatsAppResult] = useState<WhatsAppResult | null>(null);
  const [showEmailResults, setShowEmailResults] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [emailPasswordDialogOpen, setEmailPasswordDialogOpen] = useState(false);
  const [whatsAppPasswordDialogOpen, setWhatsAppPasswordDialogOpen] = useState(false);
  const [emailSendMode, setEmailSendMode] = useState<'all' | 'unsent_only'>('all');
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [historicalSummary, setHistoricalSummary] = useState<any[]>([]);

  useEffect(() => {
    loadHistoricalSummary();
  }, []);

  const loadHistoricalSummary = async () => {
    try {
      const { data, error } = await supabase
        .from('customer_bills')
        .select('billing_month, status, amount, paid_amount');

      if (error) throw error;

      const grouped: { [key: string]: any } = {};
      (data || []).forEach((b) => {
        const m = b.billing_month.slice(0, 7);
        if (!grouped[m]) {
          grouped[m] = { month: m, totalBilled: 0, totalPaid: 0, count: 0, paidCount: 0 };
        }
        grouped[m].totalBilled += Number(b.amount || 0);
        grouped[m].totalPaid += Number(b.paid_amount || 0);
        grouped[m].count++;
        if (b.status === 'paid') grouped[m].paidCount++;
      });

      setHistoricalSummary(Object.values(grouped).sort((a, b) => b.month.localeCompare(a.month)));
    } catch (err) {
      console.error('Failed to load historical summary', err);
    }
  };

  const handleGenerateBills = async () => {
    setGenerating(true);
    setResult(null);
    setEmailResult(null);
    setWhatsAppResult(null);

    try {
      const { data, error } = await supabase.functions.invoke('generate-monthly-bills', {
        body: { billingMonth: selectedMonth },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setResult(data);
      if (data.runId) setCurrentRunId(data.runId);
      toast.success(
        `Bills generated for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}! ${data.billsCreated} created, ${data.billsUpdated} updated.`
      );
      loadHistoricalSummary();
      if (onBillsGenerated) onBillsGenerated();
    } catch (error) {
      console.error('Error generating bills:', error);
      toast.error(sanitizeUserFacingError(error, 'Failed to generate bills. Please try again.'));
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

      const delivered = data.sentCount ?? data.emailsSent ?? 0;
      const failed = data.failedCount ?? data.emailsFailed ?? 0;

      setEmailResult({
        emailsSent: delivered,
        emailsFailed: failed,
        errors: data.errors || [],
        customerResults: data.customerResults || [],
      });
      setShowEmailResults(true);
      toast.success(`Email dispatch complete: ${delivered} delivered, ${failed} skipped or queued.`);
    } catch (error) {
      console.error('Error sending emails:', error);
      toast.error(sanitizeUserFacingError(error, 'Failed to dispatch bill emails. Please try again.'));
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
      toast.success(`WhatsApp notifications queued: ${data.messagesSent} processed.`);
    } catch (error) {
      console.error('Error sending WhatsApp:', error);
      toast.error(sanitizeUserFacingError(error, 'Failed to send WhatsApp notifications. Please try again.'));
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
        description={`You are about to send bill statements to customers for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}. This action requires password confirmation.`}
        confirmText="Send Emails"
      />
      <PasswordConfirmDialog
        open={whatsAppPasswordDialogOpen}
        onOpenChange={setWhatsAppPasswordDialogOpen}
        onConfirm={handleSendWhatsApp}
        title="Confirm WhatsApp Notifications"
        description={`You are about to queue WhatsApp bill statements for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')}. This action requires password confirmation.`}
        confirmText="Send WhatsApp"
      />

      <Card className="border-border/50 bg-card/50 backdrop-blur-sm shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-primary" />
            Monthly Bill Generation & Dispatch
          </CardTitle>
          <CardDescription>
            Generate monthly billing statements and dispatch notices across customers
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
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
                      <p className="text-muted-foreground">New Bills</p>
                      <p className="font-bold text-lg">{result.billsCreated}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Updated</p>
                      <p className="font-bold text-lg">{result.billsUpdated}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Skipped</p>
                      <p className="font-bold text-lg">{result.billsSkipped}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Total Billed</p>
                      <p className="font-bold text-lg text-accent">₦{result.totalAmount.toLocaleString()}</p>
                    </div>
                  </div>
                </div>

                {result.errors && result.errors.length > 0 && (
                  <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/30">
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                      <span className="font-medium text-destructive">
                        {result.errors.length} Notice{result.errors.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <ul className="text-sm text-muted-foreground space-y-1">
                      {result.errors.slice(0, 5).map((err, i) => (
                        <li key={i}>• {sanitizeUserFacingError(err)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <Separator className="bg-border/50" />

          {/* Send Notifications Section */}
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
                    Send email notifications from bills@sgvnigeria.com to customers with unpaid bills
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
                    <h4 className="font-bold text-primary">Email Dispatch Summary</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Delivered</p>
                      <p className="font-bold text-lg text-accent">{emailResult.emailsSent}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Failed / Queued</p>
                      <p className={`font-bold text-lg ${emailResult.emailsFailed > 0 ? 'text-destructive' : ''}`}>
                        {emailResult.emailsFailed}
                      </p>
                    </div>
                  </div>
                  {emailResult.errors && emailResult.errors.length > 0 && (
                    <div className="mt-3 text-sm text-muted-foreground space-y-1">
                      {emailResult.errors.slice(0, 3).map((err, i) => (
                        <p key={i} className="text-xs">• {sanitizeUserFacingError(err)}</p>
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
            <div className="p-4 rounded-xl bg-muted/20 border border-border/50 space-y-3">
              <div className="flex items-center gap-3 mb-1">
                <WhatsAppIcon className="h-5 w-5 text-accent" />
                <div>
                  <h4 className="font-bold">Send Bill Notices via WhatsApp</h4>
                  <p className="text-xs text-muted-foreground">
                    Send WhatsApp notifications to customers with active WhatsApp numbers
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
                    Sending WhatsApp Notices...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Send WhatsApp Notifications
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results Dialog */}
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
                  {emailResult.customerResults.filter((r) => r.status === 'sent').length} Sent
                </span>
                {' · '}
                <span className="text-amber-500 font-semibold">
                  {emailResult.customerResults.filter((r) => r.status === 'skipped').length} Skipped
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
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                      {sanitizeCustomerReason(cr.reason)}
                    </p>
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
