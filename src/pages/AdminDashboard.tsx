import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useInactivityLogout } from '@/hooks/useInactivityLogout';
import { supabase } from '@/integrations/supabase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Loader2,
  LogOut,
  Shield,
  Building2,
  MapPin,
  Home,
  Users,
  CreditCard,
  TrendingUp,
  Receipt,
  RotateCcw,
  Filter,
  DollarSign,
  FileText,
  FileDown,
  Bell,
  Search,
  CheckCircle2,
  MessageCircle,
  Eye,
  EyeOff,
  Mail,
} from 'lucide-react';
import { KeyRound, Settings } from 'lucide-react';
// Animation handled via CSS classes for better performance
import { lazy, Suspense } from 'react';
import EstateManager, { Estate } from '@/components/admin/EstateManager';
import StreetManager, { Street } from '@/components/admin/StreetManager';
import HousingManager, { HousingNumber } from '@/components/admin/HousingManager';
import type { Customer } from '@/components/admin/CustomerManager';

// Heavy, interaction-only widgets — kept out of the dashboard's first paint.
const CustomerManager = lazy(() => import('@/components/admin/CustomerManager'));
const AdvancedSearch = lazy(() => import('@/components/admin/AdvancedSearch'));
const BulkQRDownload = lazy(() => import('@/components/admin/BulkQRDownload'));

// Lazy-loaded tab content for faster initial dashboard render
const PricingManager = lazy(() => import('@/components/admin/PricingManager'));
const BillGenerationManager = lazy(() => import('@/components/admin/BillGenerationManager'));
const BillingHistory = lazy(() => import('@/components/admin/BillingHistory'));
const PaidCustomersReport = lazy(() => import('@/components/admin/PaidCustomersReport'));
const CreditorsDebtorsReport = lazy(() => import('@/components/admin/CreditorsDebtorsReport'));
const BalanceReportsDownload = lazy(() => import('@/components/admin/BalanceReportsDownload'));
const ZeroBalanceReport = lazy(() => import('@/components/admin/ZeroBalanceReport'));
const AdvancePaymentCreditors = lazy(() => import('@/components/admin/AdvancePaymentCreditors'));
const AdminPasswordChange = lazy(() => import('@/components/admin/AdminPasswordChange'));
const AdminManualCard = lazy(() => import('@/components/admin/AdminManualCard'));
const PasswordAuditLog = lazy(() => import('@/components/admin/PasswordAuditLog'));
const TransactionAnalytics = lazy(() => import('@/components/TransactionAnalytics'));
const CustomerEditNotifications = lazy(() => import('@/components/admin/CustomerEditNotifications'));
const CustomPricingReport = lazy(() => import('@/components/admin/CustomPricingReport'));
const AdminActionLogs = lazy(() => import('@/components/admin/AdminActionLogs'));
const DeletedCustomerPayments = lazy(() => import('@/components/admin/DeletedCustomerPayments'));
const SmsOnlyCustomersReport = lazy(() => import('@/components/admin/SmsOnlyCustomersReport'));
const CustomerLoginLogs = lazy(() => import('@/components/admin/CustomerLoginLogs'));
const ExpenseTracker = lazy(() => import('@/components/admin/ExpenseTracker'));
const BackupCenter = lazy(() => import('@/components/admin/BackupCenter'));


const TabSkeleton = () => (
  <div className="space-y-4 p-4">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-32 w-full rounded-xl" />
    <Skeleton className="h-32 w-full rounded-xl" />
  </div>
);
import DateRangeFilter from '@/components/DateRangeFilter';
import PaymentReceipt from '@/components/PaymentReceipt';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import { generatePaymentInstructions } from '@/components/PaymentInstructionsPDF';
import ThemeToggle from '@/components/ThemeToggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { format, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { generateAccountStatement } from '@/lib/exportUtils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import TablePagination from '@/components/TablePagination';
import { usePagination } from '@/hooks/usePagination';
import { DEV_TEST_CUSTOMER_UNIQUE_ID } from '@/lib/devTestAccount';

function PaginatedPaymentsList({
  payments, customers, housingNumbers, streets, estates, paymentRequests, onOpenReceipt,
}: {
  payments: any[]; customers: any[]; housingNumbers: any[]; streets: any[]; estates: any[];
  paymentRequests: any[]; onOpenReceipt: (r: any) => void;
}) {
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(payments);
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {pageItems.map((request: any) => {
          const customer = customers.find((c: any) => c.id === request.customer_id);
          const housing = customer ? housingNumbers.find((h: any) => h.id === customer.housing_number_id) : null;
          const street = housing ? streets.find((s: any) => s.id === housing.street_id) : null;
          const estate = street ? estates.find((e: any) => e.id === street.estate_id) : null;
          const address = housing ? `No ${housing.number}, ${street?.name || ''} street, ${estate?.name || ''} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.` : '';
          return (
            <div key={request.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border/50 hover:bg-muted/50 transition-colors">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {customer && <Badge variant="outline" className="text-xs font-mono">{customer.unique_id?.toString().padStart(5, '0')}</Badge>}
                  <p className="font-bold text-sm">₦{request.amount.toLocaleString()}</p>
                  {request.paystack_reference && <Badge variant="secondary" className="text-[10px] font-mono">{request.paystack_reference}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground truncate">{customer?.full_name || 'Unknown Customer'}</p>
                {address && <p className="text-[10px] text-muted-foreground truncate">📍 {address}</p>}
                <p className="text-[10px] text-muted-foreground">{format(new Date(request.created_at), 'MMM d, yyyy • h:mm a')}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Button size="sm" variant="outline" onClick={() => onOpenReceipt(request)} className="h-8 gap-1 border-primary/30 text-primary hover:bg-primary/10">
                  <Receipt className="h-3 w-3" /><span className="hidden sm:inline">Receipt</span>
                </Button>
                {customer && (
                  <Button size="sm" variant="outline" onClick={async () => {
                    const [billsRes, housingRes, custRes] = await Promise.all([
                      supabase.from('customer_bills').select('*').eq('customer_id', customer.id).order('billing_month', { ascending: false }),
                      supabase.from('housing_numbers').select('housing_type, housing_subtype').eq('id', customer.housing_number_id).maybeSingle(),
                      supabase.from('customers').select('credit_balance').eq('id', customer.id).single(),
                    ]);
                    const custPayments = paymentRequests.filter((p: any) => p.customer_id === customer.id);
                    generateAccountStatement(customer.full_name, customer.unique_id, address, billsRes.data || [], custPayments,
                      housingRes.data ? `${housingRes.data.housing_type} - ${housingRes.data.housing_subtype}` : undefined,
                      Number(custRes.data?.credit_balance || 0));
                  }} className="h-8 gap-1 border-border/50 text-foreground hover:bg-muted/50">
                    <FileText className="h-3 w-3" /><span className="hidden sm:inline">Statement</span>
                  </Button>
                )}
                <Badge className={`text-xs ${request.status === 'paid' ? 'bg-accent/20 text-accent border-accent/30' : request.status === 'pending' ? 'bg-amber-500/20 text-amber-500 border-amber-500/30' : 'bg-destructive/20 text-destructive border-destructive/30'} border`}>
                  {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
                </Badge>
              </div>
            </div>
          );
        })}
      </div>
      <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />
    </div>
  );
}


interface PaymentRequest {
  id: string;
  customer_id: string;
  amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  paystack_reference: string | null;
}

interface LegacyCustomer {
  id: string;
  email: string;
  full_name: string | null;
  customer_number: number;
}

const AdminDashboard = () => {
  const { user, userRole, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  useInactivityLogout();
  
  // Hierarchical data
  const [estates, setEstates] = useState<Estate[]>([]);
  const [streets, setStreets] = useState<Street[]>([]);
  const [housingNumbers, setHousingNumbers] = useState<HousingNumber[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [devCustomer, setDevCustomer] = useState<Customer | null>(null);
  
  // Selection state
  const [selectedEstate, setSelectedEstate] = useState<Estate | null>(null);
  const [selectedStreet, setSelectedStreet] = useState<Street | null>(null);
  const [selectedHousing, setSelectedHousing] = useState<HousingNumber | null>(null);
  
  // Legacy data for payments
  const [legacyCustomers, setLegacyCustomers] = useState<LegacyCustomer[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [customerBills, setCustomerBills] = useState<{ customer_id: string; amount: number; paid_amount: number; status: string; billing_month?: string }[]>([]);
  
  // UI state
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('management');
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [paymentSearch, setPaymentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid'>('all');
  
  // Receipt dialogs
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentRequest | null>(null);
  // Exact per-customer ledger data for the open receipt (mirrors CustomerDashboard fetch)
  const [receiptLedger, setReceiptLedger] = useState<{ customerId: string; bills: any[]; payments: any[]; customer: any | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const custId = selectedReceipt?.customer_id;
    if (!custId) { setReceiptLedger(null); return; }
    (async () => {
      const [billsRes, paymentsRes, custRes] = await Promise.all([
        supabase.from('customer_bills').select('*').eq('customer_id', custId),
        supabase.from('payment_requests').select('*').eq('customer_id', custId).order('created_at', { ascending: false }),
        supabase.from('customers').select('*').eq('id', custId).maybeSingle(),
      ]);
      if (cancelled) return;
      setReceiptLedger({
        customerId: custId,
        bills: billsRes.data || [],
        payments: paymentsRes.data || [],
        customer: custRes.data || null,
      });
    })();
    return () => { cancelled = true; };
  }, [selectedReceipt?.customer_id]);
  const [processing, setProcessing] = useState(false);
  
  const [syncingAccountNames, setSyncingAccountNames] = useState(false);
  const [revenueHidden, setRevenueHidden] = useState<boolean>(() => {
    try { return localStorage.getItem('sgv_revenue_hidden') === '1'; } catch { return false; }
  });
  const [sendingRevenueReport, setSendingRevenueReport] = useState(false);
  const toggleRevenueHidden = () => {
    setRevenueHidden(prev => {
      const next = !prev;
      try { localStorage.setItem('sgv_revenue_hidden', next ? '1' : '0'); } catch {}
      return next;
    });
  };
  const handleSendRevenueReport = async () => {
    if (sendingRevenueReport) return;
    setSendingRevenueReport(true);
    const toastId = toast.loading('Sending revenue report...');
    try {
      const { data, error } = await supabase.functions.invoke('send-revenue-report', {
        body: { recipients: ['chigemezuemmanuel641@gmail.com', 'adekoyejofafunmi25@yahoo.com'] },
      });
      if (error) throw error;
      toast.success('Revenue report sent to both report emails', { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send revenue report', { id: toastId });
    } finally {
      setSendingRevenueReport(false);
    }
  };

  // Notification overlay state
  const [showNotifications, setShowNotifications] = useState(false);
  const [adminNotifications, setAdminNotifications] = useState<{ id: string; type: 'edit' | 'notification'; customer_name: string; message: string; created_at: string; is_read: boolean }[]>([]);
  const [unreadAdminCount, setUnreadAdminCount] = useState(0);

  // Payment WhatsApp confirmation popup
  const [paymentWhatsAppDialog, setPaymentWhatsAppDialog] = useState(false);
  const [pendingPaymentNotif, setPendingPaymentNotif] = useState<{ payment: PaymentRequest; customer: Customer | null } | null>(null);
  const customersRef = useRef(customers);
  useEffect(() => { customersRef.current = customers; }, [customers]);

  const fetchData = useCallback(async () => {
    try {
      const [estatesRes, streetsRes, housingRes, customersRes, paymentsRes, legacyRes, billsRes] = await Promise.all([
        supabase.from('estates').select('*').order('name'),
        supabase.from('streets').select('*').order('name'),
        supabase.from('housing_numbers').select('*').order('number'),
        supabase.from('customers').select('*').order('created_at', { ascending: false }),
        supabase.from('payment_requests').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, email, full_name, customer_number').eq('role', 'customer'),
        supabase.from('customer_bills').select('customer_id, amount, paid_amount, status, billing_month'),
      ]);

      if (estatesRes.data) setEstates(estatesRes.data);
      if (streetsRes.data) setStreets(streetsRes.data);
      if (housingRes.data) setHousingNumbers(housingRes.data as HousingNumber[]);

      const allCustomers = (customersRes.data || []) as unknown as Customer[];
      const devCust = allCustomers.find(c => Number((c as any).unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID) || null;
      const devIds = new Set(devCust ? [devCust.id] : []);
      setDevCustomer(devCust);
      setCustomers(allCustomers.filter(c => !devIds.has(c.id)));

      if (paymentsRes.data) setPaymentRequests(paymentsRes.data.filter((p: any) => !devIds.has(p.customer_id)));
      if (legacyRes.data) setLegacyCustomers(legacyRes.data);
      if (billsRes.data) setCustomerBills(billsRes.data.filter(b => !devIds.has(b.customer_id)));
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);

  // Optimistic early data fetch: if cached role is admin/super_admin, start
  // fetching immediately on mount in parallel with auth resolution. This
  // eliminates the visible delay after login while the role query completes.
  const earlyFetchedRef = useRef(false);
  useEffect(() => {
    if (earlyFetchedRef.current) return;
    let cachedRole: string | null = null;
    try { cachedRole = localStorage.getItem('sgv_last_role'); } catch { /* noop */ }
    if (cachedRole === 'admin' || cachedRole === 'super_admin') {
      earlyFetchedRef.current = true;
      void fetchData();
    }
  }, [fetchData]);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      navigate('/admin');
      return;
    }

    if (userRole === null) return;

    if (userRole !== 'admin' && userRole !== 'super_admin') {
      navigate('/customer-dashboard');
      return;
    }

    if (!earlyFetchedRef.current) {
      earlyFetchedRef.current = true;
      void fetchData();
    }

    const channel = supabase
      .channel('admin-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, (payload) => {
        if (payload.eventType === 'UPDATE') {
          const updatedPayment = payload.new as PaymentRequest;
          setPaymentRequests((prev) =>
            prev.map((p) => (p.id === updatedPayment.id ? updatedPayment : p))
          );
          if (updatedPayment.status === 'paid') {
            const cust = customersRef.current.find(c => c.id === updatedPayment.customer_id) || null;
            toast.success(`Payment received from ${cust?.full_name || 'Customer'}! ₦${updatedPayment.amount.toLocaleString()}`);
            setPendingPaymentNotif({ payment: updatedPayment, customer: cust });
            setPaymentWhatsAppDialog(true);
          }
        } else if (payload.eventType === 'INSERT') {
          setPaymentRequests((prev) => [payload.new as PaymentRequest, ...prev]);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, userRole, authLoading, navigate, fetchData]);


  const fetchAdminNotifications = async () => {
    try {
      const [editLogsRes, notifLogsRes] = await Promise.all([
        supabase.from('customer_edit_logs').select('*').order('edited_at', { ascending: false }).limit(30),
        supabase.from('notification_logs').select('*').order('created_at', { ascending: false }).limit(30),
      ]);

      const items: typeof adminNotifications = [];

      if (editLogsRes.data) {
        editLogsRes.data.forEach((log: any) => {
          const cust = customers.find(c => c.id === log.customer_id);
          items.push({
            id: `edit-${log.id}`,
            type: 'edit',
            customer_name: cust ? `${cust.full_name} (${cust.unique_id})` : 'Unknown',
            message: `Changed ${log.field_name}${log.old_value ? ` from "${log.old_value}"` : ''}${log.new_value ? ` to "${log.new_value}"` : ''}`,
            created_at: log.edited_at,
            is_read: log.is_read,
          });
        });
      }

      if (notifLogsRes.data) {
        notifLogsRes.data.forEach((log: any) => {
          const cust = customers.find(c => c.id === log.customer_id);
          items.push({
            id: `notif-${log.id}`,
            type: 'notification',
            customer_name: cust ? `${cust.full_name} (${cust.unique_id})` : 'Unknown',
            message: `${log.channel} ${log.status}: ${log.message_content || 'Notification sent'}`,
            created_at: log.created_at,
            is_read: log.is_read,
          });
        });
      }

      items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setAdminNotifications(items.slice(0, 40));
      setUnreadAdminCount(items.filter(i => !i.is_read).length);
    } catch (err) {
      console.error('Error fetching admin notifications:', err);
    }
  };

  const markAdminNotifRead = async (item: typeof adminNotifications[0]) => {
    if (item.is_read) return;
    const realId = item.id.replace(/^(edit-|notif-)/, '');
    const table = item.type === 'edit' ? 'customer_edit_logs' : 'notification_logs';
    await supabase.from(table).update({ is_read: true }).eq('id', realId);
    setAdminNotifications(prev => prev.map(n => n.id === item.id ? { ...n, is_read: true } : n));
    setUnreadAdminCount(prev => Math.max(0, prev - 1));
  };

  const markAllAdminNotifsRead = async () => {
    const unread = adminNotifications.filter(n => !n.is_read);
    for (const item of unread) {
      const realId = item.id.replace(/^(edit-|notif-)/, '');
      const table = item.type === 'edit' ? 'customer_edit_logs' : 'notification_logs';
      await supabase.from(table).update({ is_read: true }).eq('id', realId);
    }
    setAdminNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    setUnreadAdminCount(0);
  };

  const handleSendPaymentWhatsApp = () => {
    if (!pendingPaymentNotif?.customer) {
      toast.error('Customer details not found');
      return;
    }
    const customer = pendingPaymentNotif.customer;
    const payment = pendingPaymentNotif.payment;
    const phone = customer.whatsapp_number || customer.mobile_number || '';
    if (!phone) {
      toast.error('No WhatsApp or mobile number on file');
      return;
    }

    let cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '234' + cleanPhone.slice(1);
    else if (!cleanPhone.startsWith('234')) cleanPhone = '234' + cleanPhone;

    const PROCESSING_FEE = 200;
    const totalPaid = payment.amount + PROCESSING_FEE;
    const receiptId = `RCP-${payment.id.slice(0, 8).toUpperCase()}`;
    const paidDate = payment.paid_at ? format(new Date(payment.paid_at), 'MMM d, yyyy h:mm a') : 'N/A';

    const message = [
      `✅ *Payment Confirmation*`,
      ``,
      `Dear *${customer.full_name}*,`,
      ``,
      `Your payment has been received and confirmed. Thank you!`,
      ``,
      `💰 *Amount Paid: ₦${totalPaid.toLocaleString()}*`,
      `_(Includes ₦${PROCESSING_FEE.toLocaleString()} transaction processing fee)_`,
      `📝 Amount Credited: ₦${payment.amount.toLocaleString()}`,
      `📅 Date: ${paidDate}`,
      `🆔 Receipt ID: ${receiptId}`,
      payment.paystack_reference ? `🔖 Reference: ${payment.paystack_reference}` : '',
      ``,
      `📥 *Download your receipt:*`,
      `Visit https://sgvnigeria.com and log in with your Customer ID ${customer.unique_id.toString().padStart(5, '0')} to download your official receipt and account statement.`,
      ``,
      `Thank you for your prompt payment! 🙏`,
      ``,
      `— *SGV Waste Management*`,
      `Call: 08060799568, 08023123672`,
    ].filter(Boolean).join('\n');

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`, '_blank');
    setPaymentWhatsAppDialog(false);
    toast.success('WhatsApp opened for payment confirmation');
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const handleSyncAccountNames = async () => {
    const customersWithDva = customers.filter(c => c.paystack_customer_code);
    if (customersWithDva.length === 0) {
      toast.info('No customers with virtual accounts to update');
      return;
    }

    setSyncingAccountNames(true);
    let successCount = 0;
    let failCount = 0;

    for (const customer of customersWithDva) {
      try {
        const res = await supabase.functions.invoke('update-paystack-customer', {
          body: { customerId: customer.id },
        });
        if (res.data?.success) {
          successCount++;
        } else {
          failCount++;
          console.error(`Failed to update ${customer.full_name}:`, res.data?.error);
        }
      } catch (err) {
        failCount++;
        console.error(`Error updating ${customer.full_name}:`, err);
      }
    }

    toast.success(`Account names updated: ${successCount} success, ${failCount} failed`);
    setSyncingAccountNames(false);
    fetchData(); // Refresh data immediately
  };

  const handleSelectEstate = (estate: Estate | null) => {
    setSelectedEstate(estate);
    setSelectedStreet(null);
    setSelectedHousing(null);
  };

  const handleSelectStreet = (street: Street | null) => {
    setSelectedStreet(street);
    setSelectedHousing(null);
  };

  const [bulkPrinting, setBulkPrinting] = useState(false);

  const handleBulkPrintInstructions = async () => {
    // Determine which customers to print based on selection level
    let targetCustomers: typeof customers = [];
    let scopeLabel = '';

    if (selectedHousing) {
      targetCustomers = customers.filter(c => c.housing_number_id === selectedHousing.id);
      scopeLabel = `Housing #${selectedHousing.number}`;
    } else if (selectedStreet) {
      const housingIds = housingNumbers.filter(h => h.street_id === selectedStreet.id).map(h => h.id);
      targetCustomers = customers.filter(c => housingIds.includes(c.housing_number_id));
      scopeLabel = `${selectedStreet.name} street`;
    } else if (selectedEstate) {
      const streetIds = streets.filter(s => s.estate_id === selectedEstate.id).map(s => s.id);
      const housingIds = housingNumbers.filter(h => streetIds.includes(h.street_id)).map(h => h.id);
      targetCustomers = customers.filter(c => housingIds.includes(c.housing_number_id));
      scopeLabel = `${selectedEstate.name} estate`;
    }

    if (targetCustomers.length === 0) {
      toast.info('No customers found in the selected scope');
      return;
    }

    setBulkPrinting(true);
    toast.loading(`Generating instructions for ${targetCustomers.length} customers in ${scopeLabel}...`, { id: 'bulk-print' });

    for (let i = 0; i < targetCustomers.length; i++) {
      await generatePaymentInstructions(targetCustomers[i] as any);
      // Small delay between prints to avoid browser overwhelm
      if (i < targetCustomers.length - 1) {
        await new Promise(r => setTimeout(r, 800));
      }
    }

    toast.success(`Generated ${targetCustomers.length} payment instruction sheets!`, { id: 'bulk-print' });
    setBulkPrinting(false);
  };

  const filteredPaymentsByDate = paymentRequests
    .filter((request) => request.status === 'paid')
    .filter((request) => {
      if (!dateRange?.from) return true;
      const requestDate = new Date(request.created_at);
      const from = startOfDay(dateRange.from);
      const to = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);
      return isWithinInterval(requestDate, { start: from, end: to });
    });

  const PROCESSING_FEE = 200;
  const totalRevenue = filteredPaymentsByDate.reduce((sum, p) => sum + p.amount + PROCESSING_FEE, 0);
  const paidCount = filteredPaymentsByDate.length;

  if (authLoading || (user && userRole === null)) {
    return (
      <div className="min-h-screen bg-background dark">
        <header className="border-b border-border/50 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Skeleton className="w-9 h-9 rounded-lg" />
              <div>
                <Skeleton className="h-5 w-36 mb-1" />
                <Skeleton className="h-3 w-52" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded-md" />
              <Skeleton className="h-9 w-9 rounded-md" />
            </div>
          </div>
        </header>
        <main className="max-w-7xl mx-auto px-4 py-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
            <Skeleton className="h-24 rounded-xl md:col-span-2" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
          <Skeleton className="h-96 rounded-xl" />
        </main>
      </div>
    );
  }

  return (
    <div className="overflow-x-hidden">
      <ProcessingOverlay isVisible={processing} message="Processing..." />
      
      <div className="min-h-screen bg-background dark flex flex-col">
        {/* Header */}
        <header className="glass-strong border-b border-border/50 sticky top-0 z-20 flex-shrink-0 transform-gpu" style={{ contain: 'layout paint', willChange: 'transform' }}>
          <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 shrink-0 bg-primary rounded-lg flex items-center justify-center shadow-lg">
                  <Shield className="h-5 w-5 text-primary-foreground" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-bold text-base font-display truncate">Admin Dashboard</h1>
                  <p className="text-[10px] text-muted-foreground truncate">SGV Waste Disposal Bill Payment</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Suspense fallback={null}>
                  <AdvancedSearch
                    onSelectEstate={handleSelectEstate}
                    onSelectStreet={handleSelectStreet}
                    onSelectHousing={setSelectedHousing}
                    prefetchedEstates={estates}
                    prefetchedStreets={streets}
                    prefetchedHousing={housingNumbers}
                    prefetchedCustomers={customers as any}
                  />
                </Suspense>
                <DateRangeFilter dateRange={dateRange} onDateRangeChange={setDateRange} />
                <Button
                  onClick={handleSyncAccountNames}
                  size="sm"
                  disabled={syncingAccountNames}
                  className="gap-1.5"
                  variant="outline"
                >
                  {syncingAccountNames ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  <span className="hidden sm:inline">{syncingAccountNames ? 'Syncing...' : 'Sync Names'}</span>
                </Button>
                {/* Notification Bell */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative h-9 w-9"
                  onClick={() => { setShowNotifications(!showNotifications); if (!showNotifications && customers.length > 0) fetchAdminNotifications(); }}
                >
                  <Bell className="h-4 w-4" />
                  {unreadAdminCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                      {unreadAdminCount > 9 ? '9+' : unreadAdminCount}
                    </span>
                  )}
                </Button>

                {/* Refresh Button */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => {
                    setLoading(true);
                    fetchData();
                    toast.success('Dashboard refreshed');
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>

                <ThemeToggle />
                <Button
                  onClick={handleSignOut}
                  size="sm"
                  className="gap-1.5 bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Exit</span>
                </Button>

                {/* Admin Notification Overlay */}
                {/* Notification overlay */}
                  {showNotifications && (
                    <>
                      <div
                        className="fixed inset-0 bg-black/50 z-50 animate-fade-in"
                        onClick={() => setShowNotifications(false)}
                      />
                      <div
                        className="fixed inset-x-3 top-16 sm:inset-x-auto sm:right-4 sm:top-16 sm:w-[420px] max-h-[80vh] bg-card border border-border rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden animate-fade-in"
                      >
                        {/* Header */}
                        <div className="p-4 border-b border-border flex items-center justify-between bg-card rounded-t-2xl sticky top-0">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                              <Bell className="h-4 w-4 text-primary" />
                            </div>
                            <div>
                              <h3 className="font-semibold text-sm">Admin Notifications</h3>
                              {unreadAdminCount > 0 && (
                                <p className="text-[10px] text-muted-foreground">{unreadAdminCount} unread</p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {unreadAdminCount > 0 && (
                              <Button variant="ghost" size="sm" className="text-xs h-7 px-2 text-primary" onClick={markAllAdminNotifsRead}>
                                Mark all read
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowNotifications(false)}>
                              ✕
                            </Button>
                          </div>
                        </div>

                        {/* Content */}
                        <div className="overflow-y-auto flex-1">
                          {adminNotifications.length === 0 ? (
                            <div className="p-8 text-center">
                              <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-muted flex items-center justify-center">
                                <Bell className="h-5 w-5 text-muted-foreground" />
                              </div>
                              <p className="text-sm text-muted-foreground">No notifications yet</p>
                            </div>
                          ) : (
                            <div className="divide-y divide-border">
                              {adminNotifications.map((item) => (
                                <div
                                  key={item.id}
                                  className={`p-4 text-sm transition-colors cursor-pointer hover:bg-muted/50 ${!item.is_read ? 'bg-primary/5 border-l-2 border-l-primary' : ''}`}
                                  onClick={() => markAdminNotifRead(item)}
                                >
                                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                                    <Badge variant="outline" className={`text-[10px] shrink-0 ${item.type === 'edit' ? 'border-amber-500/30 text-amber-500' : 'border-primary/30 text-primary'}`}>
                                      {item.type === 'edit' ? 'Profile Edit' : 'Notification'}
                                    </Badge>
                                    <span className="text-[10px] text-muted-foreground">
                                      {format(new Date(item.created_at), 'MMM d, yyyy h:mm a')}
                                    </span>
                                    {!item.is_read && (
                                      <span className="h-2 w-2 rounded-full bg-primary shrink-0 animate-pulse" />
                                    )}
                                  </div>
                                  <p className="text-xs font-medium text-foreground">{item.customer_name}</p>
                                  <p className={`text-xs leading-relaxed mt-0.5 ${!item.is_read ? 'text-foreground' : 'text-muted-foreground'}`}>
                                    {item.message}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                {/* End notification overlay */}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4 overflow-hidden flex flex-col">
          {/* Stats Row - Revenue Prominent */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4 flex-shrink-0">
            {/* Revenue Card - Prominent */}
            <div className="md:col-span-2">
              <Card className="glass border-accent/50 bg-gradient-to-br from-accent/20 via-accent/10 to-card">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-xs text-muted-foreground">Total Revenue</p>
                        <button
                          type="button"
                          onClick={toggleRevenueHidden}
                          aria-label={revenueHidden ? 'Show revenue amount' : 'Hide revenue amount'}
                          className="text-muted-foreground hover:text-accent transition-colors"
                        >
                          {revenueHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <p className="text-3xl font-bold font-display text-accent tracking-tight">
                        {revenueHidden ? '₦••••••' : `₦${totalRevenue.toLocaleString()}`}
                      </p>
                      <p className="text-xs text-accent/70 mt-1">{paidCount} payments received</p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleSendRevenueReport}
                        disabled={sendingRevenueReport}
                        className="mt-2 h-7 gap-1.5 text-[11px] border-accent/40 text-accent hover:bg-accent/10"
                      >
                        {sendingRevenueReport ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                        Email report
                      </Button>
                    </div>
                    <div className="h-14 w-14 rounded-xl bg-accent/20 flex items-center justify-center flex-shrink-0">
                      <TrendingUp className="h-7 w-7 text-accent" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            
            {/* Other Stats */}
            {[
              { icon: Building2, label: 'Estates', value: estates.length, color: 'text-primary', bgColor: 'bg-primary/10' },
              { icon: Users, label: 'Customers', value: customers.length, color: 'text-secondary', bgColor: 'bg-secondary/10' },
            ].map((stat, i) => (
              <div key={stat.label}>
                <Card className="glass border-border/50">
                  <CardContent className="p-3">
                    <div className="flex items-center gap-3">
                      <div className={`h-10 w-10 rounded-lg ${stat.bgColor} flex items-center justify-center`}>
                        <stat.icon className={`h-5 w-5 ${stat.color}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] text-muted-foreground truncate">{stat.label}</p>
                        <p className="text-lg font-bold font-display truncate">{stat.value}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ))}

          </div>
          
          {/* Customer Edit Notifications */}
          <div className="mb-4">
            <Suspense fallback={<Skeleton className="h-12 w-full rounded-xl" />}>
              <CustomerEditNotifications customers={customers} />
            </Suspense>
          </div>

          {/* Main Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
            <TabsList
              aria-label="Admin dashboard sections"
              className="glass grid h-auto w-full flex-shrink-0 grid-cols-2 gap-1 border border-border/50 p-1.5 sm:grid-cols-5 lg:grid-cols-10"
            >
              <TabsTrigger value="management" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <Building2 className="h-4 w-4" />
                <span className="truncate"><span className="hidden sm:inline">Account </span>Mgmt</span>
              </TabsTrigger>
              <TabsTrigger value="pricing" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <DollarSign className="h-4 w-4" />
                <span className="truncate">Pricing</span>
              </TabsTrigger>
              <TabsTrigger value="billing" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <FileText className="h-4 w-4" />
                <span className="truncate">Billing</span>
              </TabsTrigger>
              <TabsTrigger value="payments" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <CreditCard className="h-4 w-4" />
                <span className="truncate">Payments</span>
              </TabsTrigger>
              <TabsTrigger value="analytics" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <TrendingUp className="h-4 w-4" />
                <span className="truncate">Analytics</span>
              </TabsTrigger>
              <TabsTrigger value="activity" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <FileText className="h-4 w-4" />
                <span className="truncate">Activity</span>
              </TabsTrigger>
              <TabsTrigger value="logins" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <Users className="h-4 w-4" />
                <span className="truncate">Logins</span>
              </TabsTrigger>
              <TabsTrigger value="expenses" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <DollarSign className="h-4 w-4" />
                <span className="truncate">Expenses</span>
              </TabsTrigger>
              <TabsTrigger value="backup" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <FileText className="h-4 w-4" />
                <span className="truncate">Backup</span>
              </TabsTrigger>
              <TabsTrigger value="settings" className="min-h-11 min-w-0 gap-1.5 px-2 text-xs sm:text-sm">
                <Settings className="h-4 w-4" />
                <span className="truncate">Settings</span>
              </TabsTrigger>

            </TabsList>

            {/* Account Management Tab */}
            <TabsContent value="management" className="flex-1 flex flex-col min-h-0 mt-4">
              {/* Breadcrumb */}
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground mb-3 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  <span>{selectedEstate?.name || 'Select Estate'}</span>
                  {selectedEstate && (
                    <>
                      <span>/</span>
                      <MapPin className="h-4 w-4" />
                      <span>{selectedStreet?.name || 'Select Street'}</span>
                    </>
                  )}
                  {selectedStreet && (
                    <>
                      <span>/</span>
                      <Home className="h-4 w-4" />
                      <span>#{selectedHousing?.number || 'Select Housing'}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Suspense fallback={null}>
                    <BulkQRDownload
                      customers={customers.map(c => {
                        const h = housingNumbers.find(hn => hn.id === c.housing_number_id);
                        const s = h ? streets.find(st => st.id === h.street_id) : null;
                        const e = s ? estates.find(es => es.id === s.estate_id) : null;
                        const address = h ? `No ${h.number}${s ? `, ${s.name} street` : ''}${e ? `, ${e.name} estate` : ''}` : null;
                        return { id: c.id, unique_id: c.unique_id, full_name: c.full_name, address };
                      })}
                      label={`All QR (${customers.length})`}
                    />
                  </Suspense>
                  {selectedEstate && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
                      disabled={bulkPrinting}
                      onClick={handleBulkPrintInstructions}
                    >
                      {bulkPrinting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                      Print Instructions
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-0.5">
                        {selectedHousing
                          ? customers.filter(c => c.housing_number_id === selectedHousing.id).length
                          : selectedStreet
                          ? customers.filter(c => housingNumbers.filter(h => h.street_id === selectedStreet!.id).map(h => h.id).includes(c.housing_number_id)).length
                          : customers.filter(c => housingNumbers.filter(h => streets.filter(s => s.estate_id === selectedEstate!.id).map(s => s.id).includes(h.street_id)).map(h => h.id).includes(c.housing_number_id)).length
                        }
                      </Badge>
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 flex-shrink-0">
                <EstateManager
                  estates={estates}
                  selectedEstate={selectedEstate}
                  onSelectEstate={handleSelectEstate}
                  onEstateAdded={fetchData}
                  onEstateDeleted={fetchData}
                />
                <StreetManager
                  streets={streets}
                  selectedEstate={selectedEstate}
                  selectedStreet={selectedStreet}
                  onSelectStreet={handleSelectStreet}
                  onStreetAdded={fetchData}
                  onStreetDeleted={fetchData}
                />
                <HousingManager
                  housingNumbers={housingNumbers}
                  selectedStreet={selectedStreet}
                  selectedHousing={selectedHousing}
                  onSelectHousing={setSelectedHousing}
                  onHousingAdded={fetchData}
                  onHousingDeleted={fetchData}
                />
              </div>

              {/* Customer Section */}
              <div className="flex-1 min-h-0 overflow-auto">
                <Suspense fallback={<Skeleton className="h-40 w-full" />}>
                  <CustomerManager
                    customers={devCustomer ? [devCustomer, ...customers] : customers}
                    selectedHousing={selectedHousing}
                    selectedStreetName={selectedStreet?.name ?? null}
                    selectedEstateName={selectedEstate?.name ?? null}
                    onCustomerAdded={fetchData}
                    onCustomerDeleted={fetchData}
                  />
                </Suspense>
              </div>
            </TabsContent>

            {/* Pricing Tab */}
            <TabsContent value="pricing" className="flex-1 min-h-0 mt-4 overflow-auto">
              <Suspense fallback={<TabSkeleton />}>
                <PricingManager />
              </Suspense>
            </TabsContent>

            {/* Billing Tab */}
            <TabsContent value="billing" className="flex-1 min-h-0 mt-4 overflow-auto space-y-6">
              <Suspense fallback={<TabSkeleton />}>
                <SmsOnlyCustomersReport />
                <BillGenerationManager customerCount={customers.length} onBillsGenerated={fetchData} customers={customers as any} housingNumbers={housingNumbers as any} streets={streets} estates={estates} />
                <CustomPricingReport
                  customers={customers as any}
                  housingNumbers={housingNumbers as any}
                  streets={streets}
                  estates={estates}
                />
                <BalanceReportsDownload />
                <CreditorsDebtorsReport
                  customers={customers as any}
                  bills={customerBills}
                  housingNumbers={housingNumbers as any}
                  streets={streets}
                  estates={estates}
                />
                <PaidCustomersReport />
                <ZeroBalanceReport />
                <AdvancePaymentCreditors />
                <BillingHistory />
              </Suspense>
            </TabsContent>

            {/* Payments Tab */}
            <TabsContent value="payments" className="flex-1 min-h-0 mt-4">
              <Card className="glass border-border/50 h-full flex flex-col">
                <CardHeader className="pb-3 flex-shrink-0">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="flex items-center gap-2 font-display text-base">
                      <CreditCard className="h-5 w-5 text-primary" />
                      Waste Collection Payments
                    </CardTitle>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <input
                          type="text"
                          placeholder="Search by reference, name, ID..."
                          value={paymentSearch}
                          onChange={(e) => setPaymentSearch(e.target.value)}
                          className="h-9 pl-8 pr-3 w-[220px] text-sm rounded-md border border-border/50 bg-muted/30 focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 gap-1.5 text-xs border-border/50"
                        onClick={() => {
                          const doc = new jsPDF();
                          doc.setFontSize(14);
                          doc.text('Strathmore Global Ventures — Waste Collection Payments', 14, 16);
                          doc.setFontSize(9);
                          doc.text(`Generated: ${format(new Date(), 'dd MMMM yyyy, HH:mm')}`, 14, 23);
                          const customerMap = new Map(
                            customers.map(c => [c.id, { full_name: c.full_name, unique_id: c.unique_id, email: c.email }])
                          );
                          autoTable(doc, {
                            startY: 30,
                            head: [['ID', 'Customer', 'Amount', 'Reference', 'Status', 'Date']],
                            body: filteredPaymentsByDate.map(r => {
                              const c = customerMap.get(r.customer_id);
                              return [
                                c ? `${c.unique_id?.toString().padStart(5, '0')}` : '—',
                                c?.full_name || '—',
                                `₦${r.amount.toLocaleString()}`,
                                r.paystack_reference || '—',
                                r.status,
                                format(new Date(r.created_at), 'dd/MM/yy HH:mm'),
                              ];
                            }),
                            styles: { fontSize: 8 },
                            headStyles: { fillColor: [30, 30, 30] },
                          });
                          doc.save(`payments-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
                          toast.success('PDF exported');
                        }}
                        disabled={filteredPaymentsByDate.length === 0}
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        PDF
                      </Button>
                      <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
                        <SelectTrigger className="w-[120px] h-9 bg-muted/30 border-border/50">
                          <Filter className="h-4 w-4 mr-1.5" />
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass-strong border-border/50">
                          <SelectItem value="all">All</SelectItem>
                          <SelectItem value="paid">Paid</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 overflow-auto">
                  {(() => {
                    const searchTerm = paymentSearch.trim().toLowerCase();
                    const searchedPayments = searchTerm
                      ? filteredPaymentsByDate.filter((r) => {
                          const customer = customers.find((c) => c.id === r.customer_id);
                          const ref = r.paystack_reference?.toLowerCase() || '';
                          const name = customer?.full_name?.toLowerCase() || '';
                          const uniqueId = customer?.unique_id?.toString().padStart(5, '0') || '';
                          const receiptId = `RCP-${r.id.slice(0, 8).toUpperCase()}`;
                          return (
                            ref.includes(searchTerm) ||
                            name.includes(searchTerm) ||
                            uniqueId.includes(searchTerm) ||
                            receiptId.toLowerCase().includes(searchTerm) ||
                            r.id.toLowerCase().includes(searchTerm)
                          );
                        })
                      : filteredPaymentsByDate;

                    const finalPayments = searchedPayments.filter(
                      (r) => statusFilter === 'all' || r.status === statusFilter
                    );

                    return finalPayments.length === 0 ? (
                      <div className="text-center py-12 text-muted-foreground">
                        <CreditCard className="h-12 w-12 mx-auto mb-3 opacity-30" />
                        <p>{searchTerm ? 'No payments match your search' : 'No payment requests'}</p>
                      </div>
                    ) : (
                      <PaginatedPaymentsList
                        payments={finalPayments}
                        customers={customers}
                        housingNumbers={housingNumbers}
                        streets={streets}
                        estates={estates}
                        paymentRequests={paymentRequests}
                        onOpenReceipt={(r) => { setSelectedReceipt(r); setReceiptOpen(true); }}
                      />
                    );
                  })()}
                </CardContent>
              </Card>
            </TabsContent>


            {/* Analytics Tab */}
            <TabsContent value="analytics" className="flex-1 min-h-0 mt-4 overflow-auto">
              <Suspense fallback={<TabSkeleton />}>
                <TransactionAnalytics paymentRequests={filteredPaymentsByDate} />
              </Suspense>
            </TabsContent>

            {/* Activity Log Tab */}
            <TabsContent value="activity" className="flex-1 min-h-0 mt-4 overflow-auto space-y-6">
              <Suspense fallback={<TabSkeleton />}>
                <AdminActionLogs />
              </Suspense>
              <Suspense fallback={<TabSkeleton />}>
                <DeletedCustomerPayments />
              </Suspense>
            </TabsContent>

            <TabsContent value="logins" className="flex-1 min-h-0 mt-4 overflow-auto">
              <Suspense fallback={<TabSkeleton />}>
                <CustomerLoginLogs />
              </Suspense>
            </TabsContent>

            <TabsContent value="expenses" className="flex-1 min-h-0 mt-4 overflow-auto">
              <Suspense fallback={<TabSkeleton />}>
                <ExpenseTracker />
              </Suspense>
            </TabsContent>

            <TabsContent value="backup" className="flex-1 min-h-0 mt-4 overflow-auto">
              <Suspense fallback={<TabSkeleton />}>
                <BackupCenter />
              </Suspense>
            </TabsContent>

            <TabsContent value="settings" className="flex-1 min-h-0 mt-4 overflow-auto space-y-6">
              <Suspense fallback={<TabSkeleton />}>
                <AdminManualCard />
              </Suspense>
              <Suspense fallback={<TabSkeleton />}>
                <AdminPasswordChange />
              </Suspense>
              <Suspense fallback={<TabSkeleton />}>
                <PasswordAuditLog />
              </Suspense>
            </TabsContent>

          </Tabs>
        </main>


        {/* Payment Receipt Dialog */}
        {selectedReceipt && receiptLedger?.customerId === selectedReceipt.customer_id && (() => {
          const customer = receiptLedger.customer || customers.find((c) => c.id === selectedReceipt.customer_id) || devCustomer;
          const housing = customer ? housingNumbers.find(h => h.id === customer.housing_number_id) : null;
          const street = housing ? streets.find(s => s.id === housing.street_id) : null;
          const estate = street ? estates.find(e => e.id === street.estate_id) : null;
          const address = housing ? `No ${housing.number}, ${street?.name || ''} street, ${estate?.name || ''} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.` : '';
          return (
            <PaymentReceipt
              open={receiptOpen}
              onOpenChange={setReceiptOpen}
              payment={selectedReceipt}
              customerName={customer?.full_name || legacyCustomers.find((c) => c.id === selectedReceipt.customer_id)?.full_name || undefined}
              customerEmail={customer?.email || legacyCustomers.find((c) => c.id === selectedReceipt.customer_id)?.email}
              customerId={customer?.unique_id}
              customerAddress={address || undefined}
              creditBalance={customer ? Number((customer as any).credit_balance || 0) : 0}
                            {...(() => {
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
              })()}

            />
          );
        })()}

        {/* Payment WhatsApp Confirmation Dialog */}
        <Dialog open={paymentWhatsAppDialog} onOpenChange={setPaymentWhatsAppDialog}>
          <DialogContent className="sm:max-w-md border-primary/30">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                <CheckCircle2 className="h-5 w-5" />
                Payment Received!
              </DialogTitle>
              <DialogDescription>
                {pendingPaymentNotif?.customer?.full_name || 'A customer'} just paid ₦{((pendingPaymentNotif?.payment?.amount || 0) + 200).toLocaleString()}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-primary/10 border border-primary/20">
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-muted-foreground">Customer</span>
                  <span className="font-semibold">{pendingPaymentNotif?.customer?.full_name || 'Unknown'}</span>
                </div>
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <span className="font-bold text-primary">₦{((pendingPaymentNotif?.payment?.amount || 0) + 200).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Amount Credited</span>
                  <span className="font-semibold">₦{(pendingPaymentNotif?.payment?.amount || 0).toLocaleString()}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  onClick={handleSendPaymentWhatsApp}
                  className="w-full gap-2 bg-[#25D366] hover:bg-[#1da851] text-white"
                  disabled={!pendingPaymentNotif?.customer?.whatsapp_number && !pendingPaymentNotif?.customer?.mobile_number}
                >
                  <MessageCircle className="h-4 w-4" />
                  Send Confirmation on WhatsApp
                </Button>
                {!pendingPaymentNotif?.customer?.whatsapp_number && !pendingPaymentNotif?.customer?.mobile_number && (
                  <p className="text-xs text-destructive text-center">No WhatsApp or mobile number on file</p>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    if (pendingPaymentNotif?.payment) {
                      setSelectedReceipt(pendingPaymentNotif.payment);
                      setReceiptOpen(true);
                    }
                    setPaymentWhatsAppDialog(false);
                  }}
                  className="w-full gap-2"
                >
                  <Receipt className="h-4 w-4" />
                  View Receipt
                </Button>
                <Button variant="ghost" onClick={() => setPaymentWhatsAppDialog(false)} className="w-full">
                  Dismiss
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <footer className="border-t border-border/50 mt-4 py-3 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <span>Built with</span>
          <svg className="w-3.5 h-3.5 text-rose-500 drop-shadow-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
          <span>by</span>
          <a href="https://silicontech.online" target="_blank" rel="noopener noreferrer" className="font-semibold bg-gradient-to-r from-primary to-emerald-600 bg-clip-text text-transparent hover:opacity-80 transition-opacity">Silicon Tech Solutions Limited</a>
        </div>
      </footer>
    </div>
  );
};

export default AdminDashboard;
