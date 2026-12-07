import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Bell, Send, Mail, Loader2, Users, Calculator, AlertCircle, CheckCircle, XCircle, Clock, TrendingUp, CreditCard, Wallet, MessageSquare, Phone } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Customer } from './CustomerManager';
import { format, startOfMonth } from 'date-fns';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

interface NotificationManagerProps {
  customers: Customer[];
}

interface CustomerBill {
  id: string;
  customer_id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
}

interface NotificationResult {
  channel: string;
  total: number;
  sent: number;
  failed: number;
}

interface PropertyPricing {
  housing_type: string;
  housing_subtype: string;
  price: number;
}

interface HousingNumber {
  id: string;
  housing_type: string;
  housing_subtype: string;
  bedroom_units: number | null;
}

const NotificationManager = ({ customers }: NotificationManagerProps) => {
  const [sending, setSending] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [notificationResults, setNotificationResults] = useState<NotificationResult[] | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [customerBills, setCustomerBills] = useState<CustomerBill[]>([]);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [totalArrears, setTotalArrears] = useState(0);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'calculate' | 'paymentDetails' | 'sendBillNotifications' | 'whatsappAnnouncement' | null>(null);
  const [sendingPaymentDetails, setSendingPaymentDetails] = useState(false);
  const [paymentDetailsResults, setPaymentDetailsResults] = useState<{ successful: number; failed: number; errors: string[] } | null>(null);
  const [notifyMonth, setNotifyMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [notifyChannel, setNotifyChannel] = useState<'email' | 'whatsapp'>('email');
  const [sendingNotifications, setSendingNotifications] = useState(false);
  const [billNotifyResults, setBillNotifyResults] = useState<{ sent: number; failed: number; errors: string[] } | null>(null);
  
  // WhatsApp announcement state
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [sendingAnnouncement, setSendingAnnouncement] = useState(false);
  const [announcementResults, setAnnouncementResults] = useState<{ sent: number; failed: number; total: number } | null>(null);

  const customersWithWhatsApp = customers.filter(c => c.whatsapp_number || c.mobile_number);
  const customersWithEmail = customers.filter(c => c.email);
  const customersEligibleForPaymentDetails = customers.filter(c => c.email && c.paystack_dva_account_number);

  useEffect(() => {
    fetchBillsAndArrears();
  }, []);

  const fetchBillsAndArrears = async () => {
    try {
      const { data: bills, error } = await supabase
        .from('customer_bills')
        .select('*')
        .order('billing_month', { ascending: false });
      
      if (error) throw error;
      
      setCustomerBills(bills || []);
      
      // Calculate totals
      const unpaidBills = (bills || []).filter(b => b.status !== 'paid');
      const total = unpaidBills.reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);
      setTotalOutstanding(total);
      
      // Arrears are bills older than current month
      const currentMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');
      const arrearsBills = unpaidBills.filter(b => b.billing_month < currentMonth);
      const arrearsTotal = arrearsBills.reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);
      setTotalArrears(arrearsTotal);
    } catch (error) {
      console.error('Error fetching bills:', error);
    }
  };

  const handleCalculateAndSendBills = async () => {
    if (!selectedMonth) {
      toast.error('Please select a billing month');
      return;
    }

    setCalculating(true);
    setSending(false);
    setNotificationResults(null);

    try {
      // Step 1: Get pricing data
      const { data: pricingData, error: pricingError } = await supabase
        .from('property_pricing')
        .select('*');
      
      if (pricingError) throw pricingError;
      if (!pricingData || pricingData.length === 0) {
        toast.error('No pricing configured. Please add pricing first.');
        setCalculating(false);
        return;
      }

      const pricing = pricingData as PropertyPricing[];

      // Step 2: Get housing data for customers
      const { data: housingData, error: housingError } = await supabase
        .from('housing_numbers')
        .select('*');
      
      if (housingError) throw housingError;

      const housing = (housingData || []) as HousingNumber[];
      const billingMonth = `${selectedMonth}-01`;
      const dueDate = format(new Date(selectedMonth + '-15'), 'yyyy-MM-dd');
      
      let billsCreated = 0;
      let billsUpdated = 0;

      // Step 3: Calculate bills for each customer
      for (const customer of customers) {
        const customerHousing = housing.find(h => h.id === customer.housing_number_id);
        if (!customerHousing) continue;

        // Find matching price
        const matchingPrice = pricing.find(
          p => p.housing_type === customerHousing.housing_type && 
               p.housing_subtype === customerHousing.housing_subtype
        );

        if (!matchingPrice) continue;

        // Calculate amount (price * bedroom units if applicable)
        let amount = matchingPrice.price;
        if (customerHousing.bedroom_units && customerHousing.bedroom_units > 1) {
          amount = matchingPrice.price * customerHousing.bedroom_units;
        }

        // Check if bill exists
        const { data: existingBill } = await supabase
          .from('customer_bills')
          .select('id')
          .eq('customer_id', customer.id)
          .eq('billing_month', billingMonth)
          .maybeSingle();

        if (existingBill) {
          const { error: updateError } = await supabase
            .from('customer_bills')
            .update({ amount, updated_at: new Date().toISOString() })
            .eq('id', existingBill.id);
          
          if (!updateError) billsUpdated++;
        } else {
          const { error: insertError } = await supabase
            .from('customer_bills')
            .insert({
              customer_id: customer.id,
              billing_month: billingMonth,
              amount,
              due_date: dueDate,
              status: 'unpaid',
              paid_amount: 0,
            });
          
          if (!insertError) billsCreated++;
        }
      }

      toast.success(`Bills calculated: ${billsCreated} created, ${billsUpdated} updated`);
      
      // Refresh bills data
      await fetchBillsAndArrears();
      
      // Step 4: Send email notifications
      setCalculating(false);
      setSending(true);

      const emailResult: NotificationResult = { 
        channel: 'email', 
        total: customersWithEmail.length, 
        sent: 0, 
        failed: 0 
      };
      
      // Send emails to all customers with email addresses
      for (const customer of customersWithEmail) {
        try {
          const { data, error } = await supabase.functions.invoke('send-bill-email', {
            body: {
              customerId: customer.id,
              includeArrears: true,
              paymentUrl: `${window.location.origin}/customer-bills?id=${customer.unique_id}`,
            },
          });

          if (error || !data?.success) {
            console.error(`Failed to send email to ${customer.email}:`, error || data?.error);
            emailResult.failed++;
            
            // Log failed notification
            await supabase.from('notification_logs').insert({
              customer_id: customer.id,
              channel: 'email',
              status: 'failed',
              error_message: error?.message || data?.error || 'Unknown error',
              message_content: `Bill notification for ${format(new Date(billingMonth), 'MMMM yyyy')}`,
            });
          } else {
            emailResult.sent++;
          }
        } catch (err) {
          console.error(`Error sending email to ${customer.email}:`, err);
          emailResult.failed++;
        }
      }

      setNotificationResults([emailResult]);
      
      if (emailResult.sent > 0) {
        toast.success(`Bill notifications sent to ${emailResult.sent} customers`);
      }
      if (emailResult.failed > 0) {
        toast.warning(`Failed to send to ${emailResult.failed} customers`);
      }
      
    } catch (error) {
      console.error('Error calculating/sending bills:', error);
      toast.error('Failed to process bills');
    } finally {
      setCalculating(false);
      setSending(false);
    }
  };

  const initiateCalculateAndSend = () => {
    if (customersWithEmail.length === 0) {
      toast.error('No customers with email addresses');
      return;
    }
    setPendingAction('calculate');
    setPasswordDialogOpen(true);
  };

  const handlePasswordConfirm = async () => {
    if (pendingAction === 'calculate') {
      await handleCalculateAndSendBills();
    } else if (pendingAction === 'paymentDetails') {
      await handleSendPaymentDetails();
    } else if (pendingAction === 'sendBillNotifications') {
      await handleSendBillNotifications();
    } else if (pendingAction === 'whatsappAnnouncement') {
      await handleSendWhatsAppAnnouncement();
    }
    setPendingAction(null);
  };

  const handleSendWhatsAppAnnouncement = async () => {
    if (!announcementMessage.trim()) {
      toast.error('Please type a message to send');
      return;
    }

    setSendingAnnouncement(true);
    setAnnouncementResults(null);

    try {
      const { data, error } = await supabase.functions.invoke('send-bulk-bill-whatsapp', {
        body: { 
          mode: 'announcement',
          message: announcementMessage.trim(),
        },
      });

      if (error) throw error;

      const sent = data?.messagesSent || 0;
      const failed = data?.messagesFailed || 0;
      setAnnouncementResults({ sent, failed, total: sent + failed });

      if (sent > 0) {
        toast.success(`WhatsApp announcement sent to ${sent} customers`);
      }
      if (failed > 0) {
        toast.warning(`Failed to reach ${failed} customers`);
      }
    } catch (error: any) {
      console.error('Error sending WhatsApp announcement:', error);
      toast.error('Failed to send announcement: ' + (error.message || 'Unknown error'));
    } finally {
      setSendingAnnouncement(false);
    }
  };

  const initiateWhatsAppAnnouncement = () => {
    if (!announcementMessage.trim()) {
      toast.error('Please type a message to send');
      return;
    }
    if (customersWithWhatsApp.length === 0) {
      toast.error('No customers with WhatsApp/phone numbers');
      return;
    }
    setPendingAction('whatsappAnnouncement');
    setPasswordDialogOpen(true);
  };

  const handleSendBillNotifications = async () => {
    setSendingNotifications(true);
    setBillNotifyResults(null);

    try {
      if (notifyChannel === 'whatsapp') {
        const { data, error } = await supabase.functions.invoke('send-bulk-bill-whatsapp', {
          body: { billingMonth: notifyMonth },
        });

        if (error) throw error;

        setBillNotifyResults({
          sent: data?.messagesSent || 0,
          failed: data?.messagesFailed || 0,
          errors: data?.errors || [],
        });

        if (data?.messagesSent > 0) {
          toast.success(`WhatsApp bill notifications sent to ${data.messagesSent} customers`);
        }
        if (data?.messagesFailed > 0) {
          toast.warning(`Failed to send to ${data.messagesFailed} customers`);
        }
      } else {
        const { data, error } = await supabase.functions.invoke('send-bulk-bill-emails', {
          body: { billingMonth: notifyMonth },
        });

        if (error) throw error;

        if (data) {
          setBillNotifyResults({
            sent: data.emailsSent || 0,
            failed: data.emailsFailed || 0,
            errors: data.errors || [],
          });

          if (data.emailsSent > 0) {
            toast.success(`Bill notifications sent to ${data.emailsSent} customers`);
          }
          if (data.emailsFailed > 0) {
            toast.warning(`Failed to send to ${data.emailsFailed} customers`);
          }
        }
      }
    } catch (error: any) {
      console.error('Error sending bill notifications:', error);
      toast.error('Failed to send bill notifications: ' + (error.message || 'Unknown error'));
    } finally {
      setSendingNotifications(false);
    }
  };

  const initiateSendBillNotifications = () => {
    if (notifyChannel === 'email' && customersWithEmail.length === 0) {
      toast.error('No customers with email addresses');
      return;
    }
    if (notifyChannel === 'whatsapp' && customersWithWhatsApp.length === 0) {
      toast.error('No customers with WhatsApp/phone numbers');
      return;
    }
    setPendingAction('sendBillNotifications');
    setPasswordDialogOpen(true);
  };

  const handleSendPaymentDetails = async () => {
    setSendingPaymentDetails(true);
    setPaymentDetailsResults(null);

    try {
      const customerIds = customersEligibleForPaymentDetails.map(c => c.id);
      
      const { data, error } = await supabase.functions.invoke('send-bulk-payment-details', {
        body: {
          customerIds,
          method: 'email',
        },
      });

      if (error) throw error;

      if (data?.success) {
        setPaymentDetailsResults(data.results);
        
        if (data.results.successful > 0) {
          toast.success(`Payment details sent to ${data.results.successful} customers`);
        }
        if (data.results.failed > 0) {
          toast.warning(`Failed to send to ${data.results.failed} customers`);
        }
      } else {
        throw new Error(data?.error || 'Failed to send payment details');
      }
    } catch (error: any) {
      console.error('Error sending payment details:', error);
      toast.error('Failed to send payment details: ' + (error.message || 'Unknown error'));
    } finally {
      setSendingPaymentDetails(false);
    }
  };

  const initiateSendPaymentDetails = () => {
    if (customersEligibleForPaymentDetails.length === 0) {
      toast.error('No customers with both email and virtual account');
      return;
    }
    setPendingAction('paymentDetails');
    setPasswordDialogOpen(true);
  };

  // Get arrears breakdown by month
  const getArrearsBreakdown = () => {
    const currentMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');
    const arrearsBills = customerBills.filter(b => b.billing_month < currentMonth && b.status !== 'paid');
    
    // Group by month
    const grouped: Record<string, { count: number; amount: number }> = {};
    arrearsBills.forEach(bill => {
      const monthKey = format(new Date(bill.billing_month), 'MMM yyyy');
      if (!grouped[monthKey]) {
        grouped[monthKey] = { count: 0, amount: 0 };
      }
      grouped[monthKey].count++;
      grouped[monthKey].amount += Number(bill.amount) - Number(bill.paid_amount);
    });
    
    return Object.entries(grouped).map(([month, data]) => ({ month, ...data }));
  };

  const arrearsBreakdown = getArrearsBreakdown();
  const isProcessing = calculating || sending;

  return (
    <>
      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
        onConfirm={handlePasswordConfirm}
        title={
          pendingAction === 'calculate' ? "Confirm Bill Calculation & Notification" 
          : pendingAction === 'sendBillNotifications' ? "Confirm Send Bill Notifications"
          : pendingAction === 'whatsappAnnouncement' ? "Confirm WhatsApp Announcement"
          : "Confirm Send Payment Details"
        }
        description={
          pendingAction === 'calculate'
            ? `This will calculate bills for ${format(new Date(selectedMonth + '-01'), 'MMMM yyyy')} and send invoice emails to ${customersWithEmail.length} customers.`
            : pendingAction === 'sendBillNotifications'
            ? `This will send bill notification emails for ${format(new Date(notifyMonth + '-01'), 'MMMM yyyy')} to all customers with unpaid bills and email addresses.`
            : pendingAction === 'whatsappAnnouncement'
            ? `This will send your custom announcement to ${customersWithWhatsApp.length} customers via WhatsApp.`
            : `This will send virtual account payment details to ${customersEligibleForPaymentDetails.length} customers via email.`
        }
        confirmText={
          pendingAction === 'calculate' ? "Calculate & Send" 
          : pendingAction === 'sendBillNotifications' ? "Send Notifications"
          : pendingAction === 'whatsappAnnouncement' ? "Send Announcement"
          : "Send Payment Details"
        }
        variant="primary"
      />

      <div className="space-y-4">
        {/* Revenue & Arrears Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Card className="glass border-border/50 bg-gradient-to-br from-accent/20 to-accent/5">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">Total Outstanding</p>
                    <p className="text-2xl font-bold text-accent">₦{totalOutstanding.toLocaleString()}</p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-accent/50" />
                </div>
              </CardContent>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <Card className="glass border-border/50 bg-gradient-to-br from-destructive/20 to-destructive/5">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">Total Arrears</p>
                    <p className="text-2xl font-bold text-destructive">₦{totalArrears.toLocaleString()}</p>
                  </div>
                  <AlertCircle className="h-8 w-8 text-destructive/50" />
                </div>
              </CardContent>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Card className="glass border-border/50 bg-gradient-to-br from-primary/20 to-primary/5">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">Customers with Email</p>
                    <p className="text-2xl font-bold text-primary">{customersWithEmail.length}</p>
                  </div>
                  <Users className="h-8 w-8 text-primary/50" />
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </div>

        {/* Arrears Breakdown */}
        {arrearsBreakdown.length > 0 && (
          <Card className="glass border-border/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Clock className="h-4 w-4 text-destructive" />
                Arrears Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {arrearsBreakdown.map(item => (
                  <Badge 
                    key={item.month} 
                    variant="outline" 
                    className="border-destructive/50 bg-destructive/10 text-destructive"
                  >
                    {item.month}: {item.count} customers - ₦{item.amount.toLocaleString()}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Main Action Card */}
        <Card className="glass border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Calculator className="h-6 w-6 text-accent" />
              Calculate & Send Bill Notifications
            </CardTitle>
            <CardDescription>
              Calculate bills for all customers based on property pricing and automatically send email invoices with payment links
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Month Selection */}
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <label className="text-sm font-medium mb-2 block">Billing Month</label>
                  <Input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="h-12 bg-muted/30 border-border/50 text-lg"
                    disabled={isProcessing}
                  />
                </div>
                
                <div className="flex items-end">
                  <Button
                    onClick={initiateCalculateAndSend}
                    disabled={isProcessing || customersWithEmail.length === 0}
                    size="lg"
                    className="gap-2 bg-gradient-to-r from-accent to-accent/80 hover:from-accent/90 hover:to-accent/70 text-accent-foreground h-12 px-6"
                  >
                    {calculating ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Calculating Bills...
                      </>
                    ) : sending ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Sending Emails...
                      </>
                    ) : (
                      <>
                        <Send className="h-5 w-5" />
                        Calculate & Send to {customersWithEmail.length} Customers
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Info Box */}
              <div className="p-4 rounded-lg bg-muted/30 border border-border/50">
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 text-blue-500 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium mb-1">What happens when you click?</p>
                    <ul className="text-muted-foreground space-y-1">
                      <li>1. Bills are calculated based on property type and pricing</li>
                      <li>2. Each customer receives an email with their bill breakdown</li>
                      <li>3. Previous arrears are included in the invoice</li>
                      <li>4. Payment link is attached for easy payment</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Send Bill Notifications Card */}
        <Card className="glass border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Bell className="h-6 w-6 text-accent" />
              Send Bill Notifications
            </CardTitle>
            <CardDescription>
              Send bill statement notifications to customers with unpaid bills for a specific month
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Month Selection */}
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1">
                  <label className="text-sm font-medium mb-2 block">Billing Month</label>
                  <Input
                    type="month"
                    value={notifyMonth}
                    max={format(new Date(), 'yyyy-MM')}
                    onChange={(e) => {
                      setNotifyMonth(e.target.value);
                      setBillNotifyResults(null);
                    }}
                    className="h-12 bg-muted/30 border-border/50 text-lg"
                    disabled={sendingNotifications}
                  />
                </div>
              </div>

              {/* Channel Selection */}
              <div>
                <label className="text-sm font-medium mb-2 block">Notification Channel</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setNotifyChannel('email')}
                    className={`flex items-center gap-3 p-4 rounded-lg border transition-all ${
                      notifyChannel === 'email'
                        ? 'border-accent bg-accent/10 ring-2 ring-accent/30'
                        : 'border-border/50 bg-muted/20 hover:bg-muted/40'
                    }`}
                  >
                    <Mail className={`h-5 w-5 ${notifyChannel === 'email' ? 'text-accent' : 'text-muted-foreground'}`} />
                    <div className="text-left">
                      <p className={`text-sm font-medium ${notifyChannel === 'email' ? 'text-accent' : ''}`}>Email</p>
                      <p className="text-xs text-muted-foreground">{customersWithEmail.length} customers</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifyChannel('whatsapp')}
                    className={`flex items-center gap-3 p-4 rounded-lg border transition-all relative ${
                      notifyChannel === 'whatsapp'
                        ? 'border-accent bg-accent/10 ring-2 ring-accent/30'
                        : 'border-border/50 bg-muted/20 hover:bg-muted/40'
                    }`}
                  >
                    <MessageSquare className={`h-5 w-5 ${notifyChannel === 'whatsapp' ? 'text-accent' : 'text-muted-foreground'}`} />
                    <div className="text-left">
                      <p className={`text-sm font-medium ${notifyChannel === 'whatsapp' ? 'text-accent' : ''}`}>WhatsApp</p>
                      <p className="text-xs text-muted-foreground">{customersWithWhatsApp.length} customers</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Send Button */}
              <Button
                onClick={initiateSendBillNotifications}
                disabled={sendingNotifications || (notifyChannel === 'email' && customersWithEmail.length === 0) || (notifyChannel === 'whatsapp' && customersWithWhatsApp.length === 0)}
                size="lg"
                className="w-full gap-2 bg-gradient-to-r from-accent to-accent/80 hover:from-accent/90 hover:to-accent/70 text-accent-foreground h-12"
              >
                {sendingNotifications ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Sending Notifications...
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" />
                    Send {notifyChannel === 'email' ? 'Email' : 'WhatsApp'} Notifications for {format(new Date(notifyMonth + '-01'), 'MMM yyyy')}
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Bill Notify Results */}
        <AnimatePresence>
          {billNotifyResults && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Card className="glass border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Bell className="h-4 w-4 text-accent" />
                    Bill Notification Results — {format(new Date(notifyMonth + '-01'), 'MMMM yyyy')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-4 rounded-lg bg-muted/30 border border-border/50">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-accent/20 flex items-center justify-center">
                          <Mail className="h-5 w-5 text-accent" />
                        </div>
                        <div>
                          <p className="font-medium">Email Notifications</p>
                          <p className="text-xs text-muted-foreground">Bill statements sent</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <div className="flex items-center gap-1 text-green-500">
                            <CheckCircle className="h-4 w-4" />
                            <span className="font-bold">{billNotifyResults.sent}</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground">Sent</p>
                        </div>
                        {billNotifyResults.failed > 0 && (
                          <div className="text-center">
                            <div className="flex items-center gap-1 text-destructive">
                              <XCircle className="h-4 w-4" />
                              <span className="font-bold">{billNotifyResults.failed}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground">Failed</p>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {billNotifyResults.errors.length > 0 && (
                      <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30">
                        <p className="text-xs font-medium text-destructive mb-2">Errors:</p>
                        <ul className="text-xs text-destructive/80 space-y-1">
                          {billNotifyResults.errors.slice(0, 5).map((err, idx) => (
                            <li key={idx}>• {err}</li>
                          ))}
                          {billNotifyResults.errors.length > 5 && (
                            <li>• ... and {billNotifyResults.errors.length - 5} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        <Card className="glass border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Wallet className="h-6 w-6 text-primary" />
              Send Payment Details to All Customers
            </CardTitle>
            <CardDescription>
              Send virtual account payment details to all customers who have both an email address and a Paystack dedicated virtual account configured
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                  <p className="text-xs text-muted-foreground mb-1">Total Customers</p>
                  <p className="text-xl font-bold">{customers.length}</p>
                </div>
                <div className="p-3 rounded-lg bg-primary/10 border border-primary/30">
                  <p className="text-xs text-muted-foreground mb-1">With Virtual Accounts</p>
                  <p className="text-xl font-bold text-primary">{customersEligibleForPaymentDetails.length}</p>
                </div>
              </div>

              {/* Action Button */}
              <Button
                onClick={initiateSendPaymentDetails}
                disabled={sendingPaymentDetails || customersEligibleForPaymentDetails.length === 0}
                size="lg"
                className="w-full gap-2 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 text-primary-foreground h-12"
              >
                {sendingPaymentDetails ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Sending Payment Details...
                  </>
                ) : (
                  <>
                    <CreditCard className="h-5 w-5" />
                    Send to {customersEligibleForPaymentDetails.length} Customers
                  </>
                )}
              </Button>

              {/* Info Box */}
              <div className="p-4 rounded-lg bg-muted/30 border border-border/50">
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 text-primary mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium mb-1">What's included in the email?</p>
                    <ul className="text-muted-foreground space-y-1">
                      <li>• Virtual account number, bank name, and account name</li>
                      <li>• Property details and monthly waste management charge</li>
                      <li>• Available payment methods (bank transfer, USSD, ATM, etc.)</li>
                      <li>• Customer's unique ID and full address</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment Details Results */}
        <AnimatePresence>
          {paymentDetailsResults && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Card className="glass border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Bell className="h-4 w-4 text-primary" />
                    Payment Details Results
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-4 rounded-lg bg-muted/30 border border-border/50">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-primary/20 flex items-center justify-center">
                          <Mail className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium">Email Notifications</p>
                          <p className="text-xs text-muted-foreground">
                            {customersEligibleForPaymentDetails.length} customers targeted
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <div className="flex items-center gap-1 text-green-500">
                            <CheckCircle className="h-4 w-4" />
                            <span className="font-bold">{paymentDetailsResults.successful}</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground">Sent</p>
                        </div>
                        {paymentDetailsResults.failed > 0 && (
                          <div className="text-center">
                            <div className="flex items-center gap-1 text-destructive">
                              <XCircle className="h-4 w-4" />
                              <span className="font-bold">{paymentDetailsResults.failed}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground">Failed</p>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {paymentDetailsResults.errors.length > 0 && (
                      <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30">
                        <p className="text-xs font-medium text-destructive mb-2">Errors:</p>
                        <ul className="text-xs text-destructive/80 space-y-1">
                          {paymentDetailsResults.errors.slice(0, 5).map((error, idx) => (
                            <li key={idx}>• {error}</li>
                          ))}
                          {paymentDetailsResults.errors.length > 5 && (
                            <li>• ... and {paymentDetailsResults.errors.length - 5} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Notification Results */}
        <AnimatePresence>
          {notificationResults && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Card className="glass border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Bell className="h-4 w-4 text-primary" />
                    Notification Results
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {notificationResults.map((result) => (
                      <div
                        key={result.channel}
                        className="flex items-center justify-between p-4 rounded-lg bg-muted/30 border border-border/50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-lg bg-blue-500/20 flex items-center justify-center">
                            <Mail className="h-5 w-5 text-blue-500" />
                          </div>
                          <div>
                            <p className="font-medium capitalize">Email Notifications</p>
                            <p className="text-xs text-muted-foreground">
                              {result.total} customers targeted
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-center">
                            <div className="flex items-center gap-1 text-green-500">
                              <CheckCircle className="h-4 w-4" />
                              <span className="font-bold">{result.sent}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground">Sent</p>
                          </div>
                          {result.failed > 0 && (
                            <div className="text-center">
                              <div className="flex items-center gap-1 text-destructive">
                                <XCircle className="h-4 w-4" />
                                <span className="font-bold">{result.failed}</span>
                              </div>
                              <p className="text-[10px] text-muted-foreground">Failed</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {/* WhatsApp General Announcement */}
        <Card className="glass border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Phone className="h-6 w-6 text-green-600" />
              WhatsApp General Announcement
            </CardTitle>
            <CardDescription>
              Send a custom message to all customers with WhatsApp or mobile numbers. The same message will be sent to everyone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                <p className="text-xs text-muted-foreground mb-1">Customers with WhatsApp/Phone</p>
                <p className="text-xl font-bold text-green-600">{customersWithWhatsApp.length}</p>
              </div>

              <div>
                <label className="text-sm font-medium mb-2 block">Message</label>
                <textarea
                  value={announcementMessage}
                  onChange={(e) => setAnnouncementMessage(e.target.value)}
                  placeholder="Type your announcement message here... This exact message will be sent to all customers."
                  className="w-full min-h-[120px] p-3 rounded-lg bg-muted/30 border border-border/50 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-accent/50"
                  disabled={sendingAnnouncement}
                />
                <p className="text-xs text-muted-foreground mt-1">{announcementMessage.length} characters</p>
              </div>

              <Button
                onClick={initiateWhatsAppAnnouncement}
                disabled={sendingAnnouncement || !announcementMessage.trim() || customersWithWhatsApp.length === 0}
                size="lg"
                className="w-full gap-2 bg-green-600 hover:bg-green-700 text-white h-12"
              >
                {sendingAnnouncement ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Sending Announcement...
                  </>
                ) : (
                  <>
                    <MessageSquare className="h-5 w-5" />
                    Send to {customersWithWhatsApp.length} Customers via WhatsApp
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Announcement Results */}
        <AnimatePresence>
          {announcementResults && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <Card className="glass border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-green-600" />
                    WhatsApp Announcement Results
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between p-4 rounded-lg bg-muted/30 border border-border/50">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-green-500/20 flex items-center justify-center">
                        <Phone className="h-5 w-5 text-green-600" />
                      </div>
                      <div>
                        <p className="font-medium">WhatsApp Announcement</p>
                        <p className="text-xs text-muted-foreground">{announcementResults.total} customers targeted</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-center">
                        <div className="flex items-center gap-1 text-green-500">
                          <CheckCircle className="h-4 w-4" />
                          <span className="font-bold">{announcementResults.sent}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">Sent</p>
                      </div>
                      {announcementResults.failed > 0 && (
                        <div className="text-center">
                          <div className="flex items-center gap-1 text-destructive">
                            <XCircle className="h-4 w-4" />
                            <span className="font-bold">{announcementResults.failed}</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground">Failed</p>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
};

export default NotificationManager;
