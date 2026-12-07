import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  Loader2,
  Receipt,
  Clock,
  CheckCircle2,
  LogOut,
  User,
  AlertCircle,
  CreditCard,
  ArrowLeft,
  Calendar,
  TrendingDown,
  Banknote,
} from 'lucide-react';
import { format } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import Seo from '@/components/Seo';
import { hasCompletedCustomerOnboarding, selectBestLinkedCustomerRecord } from '@/lib/customerOnboarding';

interface CustomerBill {
  id: string;
  customer_id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
  created_at: string;
}

interface CustomerData {
  id: string;
  full_name: string;
  email: string | null;
  unique_id: number;
  paystack_dva_account_number: string | null;
  paystack_dva_bank_name: string | null;
  paystack_dva_account_name: string | null;
  housing_number_id: string;
  user_id: string | null;
  identity_verified_at: string | null;
  password_set_at: string | null;
  created_at?: string;
  updated_at?: string;
}

interface HousingInfo {
  number: string;
  housing_type: string;
  housing_subtype: string;
  street: {
    name: string;
    estate: {
      name: string;
    };
  };
}

const CustomerBills = () => {
  const { user, userRole, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const customerId = searchParams.get('id');

  const [bills, setBills] = useState<CustomerBill[]>([]);
  const [customer, setCustomer] = useState<CustomerData | null>(null);
  const [housingInfo, setHousingInfo] = useState<HousingInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;

    if (customerId && userRole !== 'admin' && userRole !== 'super_admin') {
      toast.error('You can only view your own bills from this account.');
      navigate('/customer-dashboard', { replace: true });
      return;
    }

    if (!user && !customerId) {
      navigate('/customer-auth');
      return;
    }

    if (customerId) {
      fetchCustomerBills(customerId);
    } else if (user) {
      fetchUserBills();
    }
  }, [user, authLoading, navigate, customerId, userRole]);

  const fetchCustomerBills = async (custId: string) => {
    try {
      // Fetch customer by unique_id or id and deterministically resolve duplicates
      const { data: customerRows, error: customerError } = await supabase
        .from('customers')
        .select('*')
        .or(`unique_id.eq.${custId},id.eq.${custId}`)
        .order('updated_at', { ascending: false });

      const customerData = selectBestLinkedCustomerRecord(customerRows as unknown as CustomerData[] | null | undefined);

      if (customerError || !customerData) {
        toast.error('Customer not found');
        setLoading(false);
        return;
      }

      setCustomer(customerData as CustomerData);

      // Fetch housing info
      const { data: housingData } = await supabase
        .from('housing_numbers')
        .select(`
          number,
          housing_type,
          housing_subtype,
          street:streets(
            name,
            estate:estates(name)
          )
        `)
        .eq('id', customerData.housing_number_id)
        .single();

      if (housingData) {
        setHousingInfo(housingData as unknown as HousingInfo);
      }

      // Fetch bills
      const { data: billsData, error: billsError } = await supabase
        .from('customer_bills')
        .select('*')
        .eq('customer_id', customerData.id)
        .order('billing_month', { ascending: false });

      if (billsError) throw billsError;
      setBills(billsData || []);
    } catch (error) {
      console.error('Error fetching customer bills:', error);
      toast.error('Failed to load bills');
    } finally {
      setLoading(false);
    }
  };

  const fetchUserBills = async () => {
    try {
      const { data: customerRows, error: customerError } = await supabase
        .from('customers')
        .select('*, identity_verified_at, password_set_at, user_id, created_at, updated_at')
        .eq('user_id', user!.id)
        .order('updated_at', { ascending: false });

      if (customerError) {
        setLoading(false);
        return;
      }

      const customerData = selectBestLinkedCustomerRecord(customerRows as unknown as CustomerData[] | null | undefined);

      if (!customerData) {
        setLoading(false);
        return;
      }

      if (!hasCompletedCustomerOnboarding(customerData)) {
        toast.error('Complete identity verification and password setup before accessing your bills.');
        navigate('/customer-auth', { replace: true });
        setLoading(false);
        return;
      }

      setCustomer(customerData as CustomerData);

      // Fetch housing info
      const { data: housingData } = await supabase
        .from('housing_numbers')
        .select(`
          number,
          housing_type,
          housing_subtype,
          street:streets(
            name,
            estate:estates(name)
          )
        `)
        .eq('id', customerData.housing_number_id)
        .single();

      if (housingData) {
        setHousingInfo(housingData as unknown as HousingInfo);
      }

      // Fetch bills
      const { data: billsData, error: billsError } = await supabase
        .from('customer_bills')
        .select('*')
        .eq('customer_id', customerData.id)
        .order('billing_month', { ascending: false });

      if (billsError) throw billsError;
      setBills(billsData || []);
    } catch (error) {
      console.error('Error fetching bills:', error);
      toast.error('Failed to load bills');
    } finally {
      setLoading(false);
    }
  };

  const handlePay = async (bill: CustomerBill) => {
    if (!customer) return;

    setPayingId(bill.id);
    try {
      const { data, error } = await supabase.functions.invoke('initialize-payment', {
        body: {
          customerId: customer.id,
          billId: bill.id,
          amount: bill.amount - bill.paid_amount,
          email: customer.email || 'customer@lawma.ng',
        },
      });

      if (error) throw error;

      if (data?.authorization_url) {
        window.location.href = data.authorization_url;
      } else {
        toast.error('Failed to initialize payment');
      }
    } catch (error) {
      console.error('Payment error:', error);
      toast.error('Failed to initialize payment');
    } finally {
      setPayingId(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  // Calculate totals
  const totalBilled = bills.reduce((sum, b) => sum + Number(b.amount), 0);
  const totalPaid = bills.reduce((sum, b) => sum + Number(b.paid_amount), 0);
  const totalOutstanding = bills.filter(b => b.status !== 'paid').reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);
  const overdueBills = bills.filter(b => b.status !== 'paid' && new Date(b.due_date) < new Date());
  const totalOverdue = overdueBills.reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);

  if (authLoading || loading) {
    return (
      <>
        <Seo
          title="Customer Bills | Strathmore Global Ventures"
          description="Review due dates, outstanding balances, and paid LAWMA waste disposal bills in your customer billing history."
          path="/customer-bills"
          noindex
        />
        <div className="min-h-screen flex items-center justify-center bg-background dark">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center gap-4"
          >
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-muted-foreground">Loading bills...</p>
          </motion.div>
        </div>
      </>
    );
  }

  if (!customer) {
    return (
      <>
        <Seo
          title="Customer Bills | Strathmore Global Ventures"
          description="Review due dates, outstanding balances, and paid LAWMA waste disposal bills in your customer billing history."
          path="/customer-bills"
          noindex
        />
        <div className="min-h-screen flex items-center justify-center bg-background dark">
          <Card className="glass border-border/50 max-w-md mx-auto">
            <CardContent className="p-8 text-center">
              <AlertCircle className="h-16 w-16 mx-auto mb-4 text-destructive/50" />
              <h2 className="text-xl font-bold mb-2">Customer Not Found</h2>
              <p className="text-muted-foreground mb-4">
                Unable to find customer billing information.
              </p>
              <Button onClick={() => navigate('/')} variant="outline">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Go Back
              </Button>
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <Seo
        title="Customer Bills | Strathmore Global Ventures"
        description="Review due dates, outstanding balances, and paid LAWMA waste disposal bills in your customer billing history."
        path="/customer-bills"
        noindex
      />
      <ProcessingOverlay isVisible={!!payingId} message="Initializing payment..." />
      <div className="min-h-screen bg-background dark">
        {/* Animated Background */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/3 via-transparent to-secondary/3" />
          <motion.div
            animate={{ x: [0, 30, 0], y: [0, -20, 0] }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
            className="absolute top-1/4 -left-20 w-80 h-80 bg-primary/5 rounded-full blur-3xl"
          />
        </div>

        {/* Header */}
        <header className="glass-strong border-b border-border/50 sticky top-0 z-10">
          <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3"
            >
              <Button 
                variant="ghost" 
                size="icon"
                onClick={() => navigate(-1)}
                className="h-10 w-10"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div className="w-12 h-12 gradient-primary rounded-xl flex items-center justify-center shadow-lg">
                <Receipt className="h-6 w-6 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-bold text-lg font-display">{customer.full_name}</h1>
                  <Badge variant="outline" className="text-xs font-mono border-primary/30 text-primary">
                    {customer.unique_id.toString().padStart(5, '0')}
                  </Badge>
                </div>
                {housingInfo && (
                  <p className="text-sm text-muted-foreground">
                    {housingInfo.number}, {housingInfo.street?.name}, {housingInfo.street?.estate?.name}
                  </p>
                )}
              </div>
            </motion.div>
            {user && (
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <Button
                  onClick={handleSignOut}
                  className="gap-2 bg-destructive hover:bg-destructive/90"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </Button>
              </motion.div>
            )}
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 py-8 relative z-10">
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            {[
              { icon: Banknote, label: 'Total Billed', value: `₦${totalBilled.toLocaleString()}`, color: 'primary' },
              { icon: CheckCircle2, label: 'Total Paid', value: `₦${totalPaid.toLocaleString()}`, color: 'accent' },
              { icon: TrendingDown, label: 'Outstanding', value: `₦${totalOutstanding.toLocaleString()}`, color: 'warning' },
              { icon: AlertCircle, label: 'Overdue', value: `₦${totalOverdue.toLocaleString()}`, color: 'destructive' },
            ].map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
              >
                <Card className={`glass border-border/50 hover:border-${stat.color}/30 transition-all`}>
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 bg-${stat.color}/20 rounded-xl flex items-center justify-center`}>
                        <stat.icon className={`h-6 w-6 text-${stat.color}`} />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                        <p className="text-xl font-bold font-display">{stat.value}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          {/* DVA Info Card */}
          {customer.paystack_dva_account_number && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="mb-6"
            >
              <Card className="glass border-accent/50 bg-gradient-to-br from-accent/10 to-transparent">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-accent" />
                    Dedicated Virtual Account
                  </CardTitle>
                  <CardDescription>Pay directly to this account</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Bank Name</p>
                      <p className="font-bold">{customer.paystack_dva_bank_name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Account Number</p>
                      <p className="font-bold font-mono text-lg">{customer.paystack_dva_account_number}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Account Name</p>
                      <p className="font-bold">{customer.paystack_dva_account_name}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {/* Bills Table */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <Card className="glass border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-display">
                  <Receipt className="h-5 w-5 text-primary" />
                  Bill History
                </CardTitle>
                <CardDescription>View all your bills and payment status</CardDescription>
              </CardHeader>
              <CardContent>
                {bills.length === 0 ? (
                  <div className="text-center py-16 text-muted-foreground">
                    <Receipt className="h-16 w-16 mx-auto mb-4 opacity-30" />
                    <p className="text-lg">No bills yet</p>
                    <p className="text-sm mt-1">Bills will appear here when generated</p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border/50 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/30">
                          <TableHead>Billing Month</TableHead>
                          <TableHead>Due Date</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead className="text-right">Paid</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <AnimatePresence>
                          {bills.map((bill, index) => {
                            const balance = Number(bill.amount) - Number(bill.paid_amount);
                            const isOverdue = bill.status !== 'paid' && new Date(bill.due_date) < new Date();
                            
                            return (
                              <motion.tr
                                key={bill.id}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0 }}
                                transition={{ delay: index * 0.05 }}
                                className={`hover:bg-muted/30 transition-colors ${isOverdue ? 'bg-destructive/5' : ''}`}
                              >
                                <TableCell className="font-medium">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                    {format(new Date(bill.billing_month), 'MMMM yyyy')}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <span className={isOverdue ? 'text-destructive font-medium' : ''}>
                                    {format(new Date(bill.due_date), 'MMM d, yyyy')}
                                  </span>
                                  {isOverdue && (
                                    <Badge className="ml-2 bg-destructive/20 text-destructive border-destructive/30 text-xs">
                                      Overdue
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="text-right font-mono">
                                  ₦{Number(bill.amount).toLocaleString()}
                                </TableCell>
                                <TableCell className="text-right font-mono text-accent">
                                  ₦{Number(bill.paid_amount).toLocaleString()}
                                </TableCell>
                                <TableCell className="text-right font-mono font-bold">
                                  ₦{balance.toLocaleString()}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    className={`${
                                      bill.status === 'paid'
                                        ? 'bg-accent/20 text-accent border-accent/30'
                                        : bill.status === 'partial'
                                        ? 'bg-warning/20 text-warning border-warning/30'
                                        : 'bg-destructive/20 text-destructive border-destructive/30'
                                    } border`}
                                  >
                                    {bill.status === 'paid' && <CheckCircle2 className="h-3 w-3 mr-1" />}
                                    {bill.status === 'partial' && <Clock className="h-3 w-3 mr-1" />}
                                    {bill.status === 'unpaid' && <AlertCircle className="h-3 w-3 mr-1" />}
                                    {bill.status.charAt(0).toUpperCase() + bill.status.slice(1)}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  {bill.status !== 'paid' && balance > 0 && (
                                    <Button
                                      size="sm"
                                      onClick={() => handlePay(bill)}
                                      disabled={payingId === bill.id}
                                      className="gradient-primary hover:opacity-90"
                                    >
                                      {payingId === bill.id ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                      ) : (
                                        <>Pay ₦{balance.toLocaleString()}</>
                                      )}
                                    </Button>
                                  )}
                                </TableCell>
                              </motion.tr>
                            );
                          })}
                        </AnimatePresence>
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* Overdue Bills Accordion */}
          {overdueBills.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="mt-6"
            >
              <Card className="glass border-destructive/50 bg-gradient-to-br from-destructive/10 to-transparent">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2 text-destructive">
                    <AlertCircle className="h-5 w-5" />
                    Overdue Bills ({overdueBills.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Accordion type="single" collapsible className="w-full">
                    {overdueBills.map((bill, index) => (
                      <AccordionItem key={bill.id} value={bill.id}>
                        <AccordionTrigger className="hover:no-underline">
                          <div className="flex items-center justify-between w-full pr-4">
                            <span>{format(new Date(bill.billing_month), 'MMMM yyyy')}</span>
                            <Badge variant="destructive">
                              ₦{(Number(bill.amount) - Number(bill.paid_amount)).toLocaleString()} due
                            </Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-muted/30 rounded-lg">
                            <div>
                              <p className="text-xs text-muted-foreground">Bill Amount</p>
                              <p className="font-bold">₦{Number(bill.amount).toLocaleString()}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Amount Paid</p>
                              <p className="font-bold text-accent">₦{Number(bill.paid_amount).toLocaleString()}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Due Date</p>
                              <p className="font-bold text-destructive">{format(new Date(bill.due_date), 'MMM d, yyyy')}</p>
                            </div>
                            <div>
                              <Button
                                onClick={() => handlePay(bill)}
                                disabled={payingId === bill.id}
                                className="w-full gradient-primary"
                              >
                                {payingId === bill.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  'Pay Now'
                                )}
                              </Button>
                            </div>
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </main>
      </div>
    </>
  );
};

export default CustomerBills;
