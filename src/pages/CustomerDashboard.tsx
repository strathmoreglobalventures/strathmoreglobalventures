import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useInactivityLogout } from '@/hooks/useInactivityLogout';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, Wallet as CreditCard, CircleDashed as Clock, CircleCheckBig as CheckCircle2, LogOut, UserCircle2 as User, Bell, RotateCcw, TrendingUp, Receipt, MapPinned as MapPin, Smartphone as Phone, AtSign as Mail, Building2, Fingerprint as Hash, KeyRound, Lock, FileDown, FileText } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { format, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import ProcessingOverlay from '@/components/ProcessingOverlay';
import TransactionAnalytics from '@/components/TransactionAnalytics';
import DateRangeFilter from '@/components/DateRangeFilter';
import PaymentReceipt from '@/components/PaymentReceipt';
import BillingSummary from '@/components/customer/BillingSummary';
import PayInAdvance from '@/components/customer/PayInAdvance';
import ProfileEditor from '@/components/customer/ProfileEditor';
import CreditBalanceHistory from '@/components/customer/CreditBalanceHistory';
import VirtualAccountHistory from '@/components/customer/VirtualAccountHistory';
import SiliconTechPartnerCard from '@/components/customer/SiliconTechPartnerCard';
import { usePaystackInline } from '@/hooks/usePaystackInline';
import ThemeToggle from '@/components/ThemeToggle';
import { DateRange } from 'react-day-picker';
import { exportPaymentsToCSV, exportBillsToCSV, generateAccountStatement } from '@/lib/exportUtils';
import Seo from '@/components/Seo';
import { hasCompletedCustomerOnboarding, selectBestLinkedCustomerRecord } from '@/lib/customerOnboarding';

// Convert +234 phone numbers to local 0 format
const formatPhoneLocal = (phone: string | null | undefined): string => {
  if (!phone) return '';
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('234') && cleaned.length > 10) {
    cleaned = '0' + cleaned.slice(3);
  }
  if (!cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '0' + cleaned;
  }
  return cleaned;
};

// Contact info is shown to the logged-in customer in plain text (no masking).
const formatEmail = (email: string | null | undefined): string => email || 'N/A';
const formatPhone = (phone: string | null | undefined): string => {
  if (!phone) return 'N/A';
  return formatPhoneLocal(phone) || phone;
};


interface PaymentRequest {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
  paystack_reference: string | null;
  refunded_at: string | null;
}

interface CustomerSpacePricing {
  customer_id: string;
  category: string;
  property_type: string;
  units_occupied: number;
  price_per_unit: number | null;
  monthly_total: number;
}

interface CustomerRecord {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  unique_id: number;
  paystack_dva_account_number: string | null;
  paystack_dva_bank_name: string | null;
  paystack_dva_account_name: string | null;
  business_name: string | null;
  contact_person_first_name: string | null;
  contact_person_last_name: string | null;
  contact_person_email: string | null;
  contact_person_mobile: string | null;
  contact_person_whatsapp: string | null;
  contact_person_position: string | null;
  property_spaces: Array<{ space_name?: string; property_type?: string; units_occupied: number; category?: string; price_per_unit?: number | null }>;
  advance_balance: number;
  advance_months_covered: string[];
  credit_balance: number;
  identity_verified_at: string | null;
  password_set_at: string | null;
  user_id: string | null;
  created_at?: string;
  updated_at?: string;
  housing_numbers?: {
    number: string;
    housing_type: string;
    housing_subtype: string;
    streets?: {
      name: string;
      estates?: {
        name: string;
      };
    };
  } | null;
}

interface CustomerData extends CustomerRecord {
  housing_number: {
    number: string;
    housing_type: string;
    housing_subtype: string;
    street: {
      name: string;
      estate: {
        name: string;
      };
    };
  };
}

const CustomerDashboard = () => {
  const { user, session, userRole, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  useInactivityLogout();
  const [searchParams] = useSearchParams();
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [customerData, setCustomerData] = useState<CustomerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<'processing' | 'success' | 'failed' | 'pending'>('processing');
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentRequest | null>(null);
  const [recentDvaChange, setRecentDvaChange] = useState<{
    old_account_number: string;
    old_bank_name: string;
    old_account_name: string;
    new_account_number: string;
    new_bank_name: string;
    new_account_name: string;
    changed_at: string;
  } | null>(null);
  const [dvaBannerDismissed, setDvaBannerDismissed] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<{ id: string; channel: string; message_content: string | null; created_at: string; status: string; is_read: boolean }[]>([]);
  const [customerBills, setCustomerBills] = useState<any[]>([]);
  const [spacePricing, setSpacePricing] = useState<CustomerSpacePricing[]>([]);
  const [authoritativeMonthlyCharge, setAuthoritativeMonthlyCharge] = useState(0);
  const [billingSummary, setBillingSummary] = useState<{
    currentMonthCharge: number;
    currentMonthPaid: boolean;
    totalCharge: number;
    fullMonthlyRate: number;
  }>({ currentMonthCharge: 0, currentMonthPaid: false, totalCharge: 0, fullMonthlyRate: 0 });

  // Payment result state
  const [paymentResult, setPaymentResult] = useState<{ status: 'success' | 'failed'; amount?: number } | null>(null);
  const { openPaystack } = usePaystackInline();

  // Verification status surfaced to user (verified by bank → recorded by webhook).
  const [verifyLabel, setVerifyLabel] = useState<'verifying' | 'verified' | 'recorded' | 'failed' | null>(null);

  // Post-payment confirmation: instant verify via Paystack, then short backoff
  // (500/1000/2000/4000 ms — max 4 calls, ~7.5s total) until our webhook lands.
  // Realtime channel below also flips state the moment the row updates, so the
  // backoff is just a safety net — no per-second fetchData() spam.
  useEffect(() => {
    const paymentResult = searchParams.get('payment');
    const ref = searchParams.get('ref');
    if (paymentResult !== 'success' && paymentResult !== 'failed') return;

    if (paymentResult === 'failed') {
      setPaymentResult({ status: 'failed' });
      setVerifyLabel('failed');
      const t = window.setTimeout(() => {
        setPaymentResult(null);
        setVerifyLabel(null);
        navigate('/customer-dashboard', { replace: true });
      }, 4000);
      return () => window.clearTimeout(t);
    }

    // Success branch — show overlay immediately so the user sees feedback
    setPaymentResult({ status: 'success' });
    setVerifyLabel('verifying');

    let cancelled = false;
    const timers: number[] = [];

    const verifyOnce = async () => {
      if (!ref || cancelled) return null;
      try {
        const { data } = await supabase.functions.invoke('verify-payment', { body: { reference: ref } });
        return data as { label?: 'verified' | 'recorded' | 'pending' | 'failed' } | null;
      } catch {
        return null;
      }
    };

    const run = async () => {
      // Always refresh once — cheap, batched.
      fetchData();

      // Backoff schedule: 0, 500, 1500, 3500, 7500ms (5 calls max, only fire next if still pending)
      const delays = [0, 500, 1000, 2000, 4000];
      for (const d of delays) {
        if (cancelled) return;
        if (d > 0) {
          await new Promise<void>((resolve) => {
            timers.push(window.setTimeout(resolve, d));
          });
        }
        if (!ref) break; // no reference → rely solely on realtime + initial fetchData
        const res = await verifyOnce();
        if (cancelled) return;
        if (res?.label === 'recorded') {
          setVerifyLabel('recorded');
          fetchData();
          return;
        }
        if (res?.label === 'verified') {
          setVerifyLabel('verified');
        } else if (res?.label === 'failed') {
          setVerifyLabel('failed');
          return;
        }
      }
    };
    void run();

    const cleanup = window.setTimeout(() => {
      cancelled = true;
      setPaymentResult(null);
      setVerifyLabel(null);
      navigate('/customer-dashboard', { replace: true });
    }, 8000);
    timers.push(cleanup);

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, navigate]);

  const isDevMode = sessionStorage.getItem('dev_mode') === 'true';
  const devCustomerUniqueId = sessionStorage.getItem('dev_mode_customer_id');

  const fetchData = useCallback(async () => {
    if (!isDevMode && (!user || !session?.access_token)) return;

    setLoading(true);

    try {
      let customerQuery = supabase
        .from('customers')
        .select(`
          id,
          full_name,
          email,
          mobile_number,
          whatsapp_number,
          unique_id,
          paystack_dva_account_number,
          paystack_dva_bank_name,
          paystack_dva_account_name,
          housing_number_id,
          business_name,
          contact_person_first_name,
          contact_person_last_name,
          contact_person_email,
          contact_person_mobile,
          contact_person_whatsapp,
          contact_person_position,
          property_spaces,
          advance_balance,
          advance_months_covered,
          credit_balance,
          identity_verified_at,
          password_set_at,
          user_id,
          created_at,
          updated_at,
          housing_numbers!customers_housing_number_id_fkey (
            number,
            housing_type,
            housing_subtype,
            streets!housing_numbers_street_id_fkey (
              name,
              estates!streets_estate_id_fkey (
                name
              )
            )
          )
        `);

      if (isDevMode && devCustomerUniqueId) {
        customerQuery = customerQuery.eq('unique_id', parseInt(devCustomerUniqueId, 10));
      } else {
        customerQuery = customerQuery.eq('user_id', user!.id).order('updated_at', { ascending: false });
      }

      const { data: customerRows, error: customerError } = await customerQuery;

      if (customerError) {
        console.error('Error fetching customer:', customerError);
        setCustomerData(null);
        setSpacePricing([]);
        setPaymentRequests([]);
        setNotifications([]);
        setUnreadNotifications(0);
        setCustomerBills([]);
        setRecentDvaChange(null);
        return;
      }

      const resolvedCustomer = isDevMode
        ? ((customerRows as typeof customerRows | null)?.[0] ?? null)
        : selectBestLinkedCustomerRecord(customerRows as unknown as CustomerRecord[] | null | undefined);

      if (!resolvedCustomer) {
        setCustomerData(null);
        setSpacePricing([]);
        setPaymentRequests([]);
        setNotifications([]);
        setUnreadNotifications(0);
        setCustomerBills([]);
        setRecentDvaChange(null);
        return;
      }

      if (!isDevMode && resolvedCustomer.user_id !== user!.id) {
        console.error('Resolved customer does not belong to the authenticated user', {
          resolvedCustomerId: resolvedCustomer.id,
          resolvedUserId: resolvedCustomer.user_id,
          sessionUserId: user!.id,
        });
        await signOut();
        toast.error('We could not safely resolve your customer account. Please sign in again.');
        navigate('/customer-auth', { replace: true });
        return;
      }

      if (!isDevMode && !hasCompletedCustomerOnboarding(resolvedCustomer)) {
        toast.error('Complete identity verification and password setup before accessing your dashboard.');
        await signOut();
        navigate('/customer-auth', { replace: true });
        return;
      }

      const housing = resolvedCustomer.housing_numbers as any;
      const housingInfo = {
        number: housing?.number || 'N/A',
        housing_type: housing?.housing_type || 'N/A',
        housing_subtype: housing?.housing_subtype || 'N/A',
        street: {
          name: housing?.streets?.name || 'N/A',
          estate: {
            name: housing?.streets?.estates?.name || 'N/A',
          },
        },
      };

      const rawSpaces = Array.isArray(resolvedCustomer.property_spaces) ? resolvedCustomer.property_spaces as any[] : [];
      let resolvedSpacePricing: CustomerSpacePricing[] = [];
      let resolvedAuthoritativeMonthlyCharge = 0;

      // Fire ALL queries in a single parallel batch — NO edge function calls for max speed
      const pricingPromise = !isDevMode
        ? supabase.rpc('get_customer_space_pricing')
        : Promise.resolve({ data: null, error: null });

      const [
        pricingResult,
        paymentsRes,
        dvaHistoryRes,
        notifRes,
        billsRes,
      ] = await Promise.all([
        pricingPromise,
        supabase.from('payment_requests').select('*').eq('customer_id', resolvedCustomer.id).order('created_at', { ascending: false }),
        supabase.from('customer_dva_history').select('*').eq('customer_id', resolvedCustomer.id).order('deactivated_at', { ascending: false }).limit(1),
        supabase.from('notification_logs').select('id, channel, message_content, created_at, status, is_read').eq('customer_id', resolvedCustomer.id).order('created_at', { ascending: false }).limit(20),
        supabase.from('customer_bills').select('*').eq('customer_id', resolvedCustomer.id).order('billing_month', { ascending: false }),
      ]);

      if (!pricingResult.error) {
        resolvedSpacePricing = ((pricingResult.data as any[]) ?? []).filter((row: any) => row.customer_id === resolvedCustomer.id) as CustomerSpacePricing[];
      }

      // Compute authoritative monthly charge client-side (eliminates slow edge function cold-start)
      const spacePricingTotal = resolvedSpacePricing.reduce((sum, s) => sum + (s.monthly_total || 0), 0);
      if (spacePricingTotal > 0) {
        resolvedAuthoritativeMonthlyCharge = spacePricingTotal;
      } else {
        // Fallback: latest bill with amount > 0
        const bills = billsRes.data || [];
        const latestBillWithAmount = bills.find((b: any) => Number(b.amount) > 0);
        if (latestBillWithAmount) {
          resolvedAuthoritativeMonthlyCharge = Number(latestBillWithAmount.amount);
        } else {
          // Fallback: latest paid payment
          const payments = paymentsRes.data || [];
          const latestPaid = payments.find((p: any) => p.status === 'paid' && Number(p.amount) > 0);
          resolvedAuthoritativeMonthlyCharge = latestPaid ? Number(latestPaid.amount) : 0;
        }
      }

      const enrichedSpaces = rawSpaces
        .filter((space: any) => space.property_type?.toLowerCase() !== 'general')
        .map((space: any, index: number) => {
          const propertyType = space.property_type || space.space_name;
          const matchedPrice = resolvedSpacePricing.find((item) => {
            if (item.property_type !== propertyType) return false;
            const sameCategory = (item.category || '').toLowerCase() === (space.category || '').toLowerCase();
            const sameUnits = Number(item.units_occupied || 0) === Number(space.units_occupied || 1);
            return sameCategory && sameUnits;
          });
          return {
            ...space,
            price_per_unit: matchedPrice?.price_per_unit ?? space.price_per_unit ?? null,
            space_name: space.space_name || propertyType || `Space ${index + 1}`,
          };
        });

      setSpacePricing(resolvedSpacePricing);
      setAuthoritativeMonthlyCharge(resolvedAuthoritativeMonthlyCharge);
      setCustomerData({
        ...resolvedCustomer,
        property_spaces: enrichedSpaces,
        advance_balance: Number(resolvedCustomer.advance_balance || 0),
        advance_months_covered: Array.isArray(resolvedCustomer.advance_months_covered) ? resolvedCustomer.advance_months_covered as string[] : [],
        credit_balance: Number(resolvedCustomer.credit_balance || 0),
        housing_number: housingInfo,
      });

      setCustomerBills(billsRes.data || []);
      setPaymentRequests(paymentsRes.data || []);

      if (notifRes.data) {
        setNotifications(notifRes.data);
        setUnreadNotifications(notifRes.data.filter(n => !n.is_read).length);
      } else {
        setNotifications([]);
        setUnreadNotifications(0);
      }

      if (dvaHistoryRes.data && dvaHistoryRes.data.length > 0 && resolvedCustomer.paystack_dva_account_number) {
        const lastChange = dvaHistoryRes.data[0];
        const changeDate = new Date(lastChange.deactivated_at);
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        if (changeDate > thirtyDaysAgo) {
          setRecentDvaChange({
            old_account_number: lastChange.account_number,
            old_bank_name: lastChange.bank_name,
            old_account_name: lastChange.account_name,
            new_account_number: resolvedCustomer.paystack_dva_account_number,
            new_bank_name: resolvedCustomer.paystack_dva_bank_name || 'Wema Bank',
            new_account_name: resolvedCustomer.paystack_dva_account_name || resolvedCustomer.full_name,
            changed_at: lastChange.deactivated_at,
          });
        } else {
          setRecentDvaChange(null);
        }
      } else {
        setRecentDvaChange(null);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }, [devCustomerUniqueId, isDevMode, navigate, session?.access_token, signOut, user]);

  useEffect(() => {
    if (authLoading) return;

    if (!user && !isDevMode) {
      navigate('/customer-auth');
      return;
    }

    // SECURITY: Never silently auto-elevate from the customer dashboard to an
    // admin / super-admin portal on refresh. If a privileged session lands here
    // (browser refresh, restored tab, shared device), force an explicit
    // re-login so the wrong portal is never shown by accident.
    if (!isDevMode && (userRole === 'super_admin' || userRole === 'admin')) {
      void signOut().finally(() => navigate('/customer-auth', { replace: true }));
      return;
    }

    // Start fetching as soon as we have a session - don't wait for role if metadata says customer
    const metaRole = user?.user_metadata?.role;
    const canFetch = isDevMode || (user && session?.access_token && (userRole === 'customer' || metaRole === 'customer' || userRole !== null));
    if (canFetch) {
      void fetchData();
    }
  }, [authLoading, fetchData, isDevMode, navigate, session?.access_token, user, userRole]);

  // Setup realtime subscription AFTER customerData is loaded
  useEffect(() => {
    if (!customerData?.id) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`payment-updates-${customerData.id}-${Math.random().toString(36).slice(2, 8)}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'payment_requests',
            filter: `customer_id=eq.${customerData.id}`,
          },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              setPaymentRequests((prev) => [payload.new as PaymentRequest, ...prev]);
              toast.info(`New payment request: ₦${(payload.new as PaymentRequest).amount.toLocaleString()}`);
            } else if (payload.eventType === 'UPDATE') {
              setPaymentRequests((prev) =>
                prev.map((p) => (p.id === (payload.new as PaymentRequest).id ? (payload.new as PaymentRequest) : p))
              );
              if ((payload.new as PaymentRequest).status === 'paid') {
                toast.success('Payment confirmed!');
              } else if ((payload.new as PaymentRequest).status === 'refunded') {
                toast.info('Payment has been refunded');
              }
            }
          }
        )
        .subscribe();
    } catch (err) {
      // Realtime is a non-critical enhancement — never let it crash the dashboard.
      console.warn('[Realtime] payment-updates subscription failed:', err);
    }

    return () => {
      try { if (channel) supabase.removeChannel(channel); } catch { /* noop */ }
    };
  }, [customerData?.id]);


  const customerMonthlySpaceTotal = useMemo(() => {
    const spacePricingTotal = spacePricing.reduce((sum, item) => sum + Number(item.monthly_total || 0), 0);
    return spacePricingTotal > 0 ? spacePricingTotal : authoritativeMonthlyCharge;
  }, [spacePricing, authoritativeMonthlyCharge]);

  const markNotificationRead = async (notifId: string) => {
    const { error } = await supabase
      .from('notification_logs')
      .update({ is_read: true })
      .eq('id', notifId);

    if (!error) {
      setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, is_read: true } : n));
      setUnreadNotifications(prev => Math.max(0, prev - 1));
    }
  };

  const markAllNotificationsRead = async () => {
    const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id);
    if (unreadIds.length === 0) return;

    const { error } = await supabase
      .from('notification_logs')
      .update({ is_read: true })
      .in('id', unreadIds);

    if (!error) {
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadNotifications(0);
    }
  };


  const handlePay = async (request: PaymentRequest) => {
    setPayingId(request.id);
    try {
      const { data, error } = await supabase.functions.invoke('initialize-payment', {
        body: {
          paymentRequestId: request.id,
          email: customerData?.email,
        },
      });

      if (error) {
        throw new Error(data?.error || error.message || 'Failed to initialize payment');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      if (data?.access_code && data?.reference) {
        try {
          await openPaystack({
            email: data?.email || customerData?.email || '',
            amount: Number(data?.total_to_pay || (request.amount + 200)) * 100,
            reference: data.reference,
            accessCode: data.access_code,
            onSuccess: (ref) => {
              navigate(`/customer-dashboard?payment=success&ref=${encodeURIComponent(ref)}`, { replace: true });
              fetchData();
            },
            onClose: () => {
              toast.info('Payment cancelled');
            },
          });
          return;
        } catch (popupError) {
          console.warn('Inline checkout failed, falling back to redirect:', popupError);
        }
      }

      if (data?.authorization_url) {
        window.location.href = data.authorization_url;
        return;
      }

      throw new Error('No payment checkout data received');
    } catch (error) {
      console.error('Payment error:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to initialize payment');
    } finally {
      setPayingId(null);
    }
  };

  const handleSignOut = async () => {
    sessionStorage.removeItem('dev_mode');
    sessionStorage.removeItem('dev_mode_customer_id');
    await signOut();
    navigate('/');
  };

  // Filter payments: only show successfully paid, then by date range
  const filteredPaymentsByDate = paymentRequests
    .filter((request) => request.status === 'paid')
    .filter((request) => {
      if (!dateRange?.from) return true;
      const requestDate = new Date(request.created_at);
      const from = startOfDay(dateRange.from);
      const to = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);
      return isWithinInterval(requestDate, { start: from, end: to });
    });

  const paidCount = filteredPaymentsByDate.filter((p) => p.status === 'paid').length;
  const totalPaid = filteredPaymentsByDate.filter((p) => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);

  if (authLoading || (user && userRole === null) || loading) {
    return (
      <>
        <Seo
          title="Customer Dashboard | Strathmore Global Ventures"
          description="View your LAWMA waste disposal account, payment requests, notifications, and billing history on your secure customer dashboard."
          path="/customer-dashboard"
          noindex
        />
        <div className="min-h-screen bg-background dark">
          <header className="border-b border-border/50 px-4 py-3">
            <div className="max-w-6xl mx-auto flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Skeleton className="w-10 h-10 rounded-xl" />
                <div>
                  <Skeleton className="h-5 w-32 mb-1" />
                  <Skeleton className="h-3 w-48" />
                </div>
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-9 w-9 rounded-md" />
                <Skeleton className="h-9 w-9 rounded-md" />
              </div>
            </div>
          </header>
          <main className="max-w-6xl mx-auto px-4 py-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
              <Skeleton className="h-40 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
              <Skeleton className="h-40 rounded-xl" />
            </div>
            <Skeleton className="h-64 rounded-xl mb-6" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
            <Skeleton className="h-48 rounded-xl" />
          </main>
        </div>
      </>
    );
  }

  const handlePaymentInitiated = () => {
    setPaymentProcessing(true);
    setPaymentStatus('processing');
  };

  const fullAddress = customerData?.housing_number
    ? `No ${customerData.housing_number.number}, ${customerData.housing_number.street.name} street, ${customerData.housing_number.street.estate.name} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.`
    : 'N/A';

  const billableSpaces = (customerData?.property_spaces ?? []).filter((space) => space.property_type?.toLowerCase() !== 'general');
  const canUseSingleSpaceFallback = billableSpaces.length === 1 && customerMonthlySpaceTotal > 0;


  return (
    <>
      <Seo
        title="Customer Dashboard | Strathmore Global Ventures"
        description="View your LAWMA waste disposal account, payment requests, notifications, and billing history on your secure customer dashboard."
        path="/customer-dashboard"
        noindex
      />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
      >
      <ProcessingOverlay 
        isVisible={!!payingId || paymentProcessing} 
        message="Initializing payment..." 
        status={paymentStatus}
        subMessage={paymentStatus === 'success' ? 'Redirecting to your dashboard...' : undefined}
      />

      {/* Payment Result Card */}
      <AnimatePresence>
        {paymentResult && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4"
          >
            <Card className={`w-full max-w-sm border-2 shadow-2xl ${
              paymentResult.status === 'success'
                ? 'border-primary bg-primary/5'
                : 'border-destructive bg-destructive/5'
            }`}>
              <CardContent className="pt-8 pb-6 text-center space-y-4">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 200, delay: 0.1 }}
                  className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center ${
                    paymentResult.status === 'success'
                      ? 'bg-primary/20'
                      : 'bg-destructive/20'
                  }`}
                >
                  {paymentResult.status === 'success' ? (
                    <CheckCircle2 className="h-8 w-8 text-primary" />
                  ) : (
                    <RotateCcw className="h-8 w-8 text-destructive" />
                  )}
                </motion.div>
                <h3 className={`text-xl font-bold font-display ${
                  paymentResult.status === 'success' ? 'text-primary' : 'text-destructive'
                }`}>
                  {paymentResult.status === 'success' ? 'Payment Successful!' : 'Payment Failed'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {paymentResult.status === 'success'
                    ? 'Your payment has been processed. Your account will be updated shortly.'
                    : 'The payment could not be completed. Please try again.'}
                </p>
                {paymentResult.amount && (
                  <p className="text-2xl font-bold">₦{paymentResult.amount.toLocaleString()}</p>
                )}
                {paymentResult.status === 'success' && verifyLabel && (
                  <div className={`text-xs font-medium px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 ${
                    verifyLabel === 'recorded' ? 'bg-primary/15 text-primary'
                    : verifyLabel === 'verified' ? 'bg-secondary/15 text-secondary'
                    : verifyLabel === 'failed' ? 'bg-destructive/15 text-destructive'
                    : 'bg-muted text-muted-foreground'
                  }`}>
                    {verifyLabel === 'verifying' && <><Loader2 className="h-3 w-3 animate-spin" /> Verifying with bank…</>}
                    {verifyLabel === 'verified' && <><CheckCircle2 className="h-3 w-3" /> Verified by bank • finalising…</>}
                    {verifyLabel === 'recorded' && <><CheckCircle2 className="h-3 w-3" /> Payment recorded</>}
                    {verifyLabel === 'failed' && <>Verification failed</>}
                  </div>
                )}
                <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Redirecting to dashboard...
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="min-h-screen bg-background dark overflow-x-hidden">
        {/* Dev Mode Banner */}
        {isDevMode && (
          <div className="bg-amber-500 text-black text-center py-1.5 px-4 text-sm font-semibold sticky top-0 z-50 flex items-center justify-center gap-2">
            <KeyRound className="h-4 w-4" />
            Dev Mode — Customer {devCustomerUniqueId}
          </div>
        )}
        {/* Subtle Background */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/3 via-transparent to-secondary/3" />
        </div>

        {/* Header */}
        <header className="glass-strong border-b border-border/50 sticky top-0 z-40">
          <div className="max-w-6xl mx-auto px-4 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-3 min-w-0"
              >
                <div className="w-10 h-10 shrink-0 gradient-primary rounded-xl flex items-center justify-center shadow-lg glow-primary">
                  <User className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="font-bold text-base sm:text-lg font-display truncate">{customerData?.full_name || 'Customer'}</h1>
                    {customerData?.unique_id && (
                      <Badge variant="outline" className="text-xs font-mono border-primary/30 text-primary shrink-0">
                        {customerData.unique_id}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground truncate">{formatEmail(customerData?.email)}</p>
                </div>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-2 flex-wrap"
              >
                <DateRangeFilter dateRange={dateRange} onDateRangeChange={setDateRange} />
                
                {/* Notification Bell */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative h-9 w-9"
                  onClick={() => setShowNotifications(!showNotifications)}
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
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
                  className="gap-1.5 bg-destructive hover:bg-destructive/90 text-destructive-foreground transition-all duration-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                  <span className="sm:hidden">Exit</span>
                </Button>

              </motion.div>
            </div>
          </div>
        </header>

        {/* Notification Panel - Rendered at root level for proper mobile display */}
        <AnimatePresence>
          {showNotifications && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60]"
                onClick={() => setShowNotifications(false)}
              />
              <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.95 }}
                transition={{ type: 'spring', damping: 28, stiffness: 400 }}
                className="fixed inset-x-3 top-14 bottom-4 sm:inset-x-auto sm:right-4 sm:top-16 sm:bottom-auto sm:w-96 sm:max-h-[80vh] bg-card border border-border rounded-2xl shadow-2xl z-[70] flex flex-col overflow-hidden"
              >
                {/* Header */}
                <div className="p-4 border-b border-border flex items-center justify-between bg-card rounded-t-2xl shrink-0">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Bell className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm">Notifications</h3>
                      {unreadNotifications > 0 && (
                        <p className="text-[10px] text-muted-foreground">{unreadNotifications} unread</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {unreadNotifications > 0 && (
                      <Button variant="ghost" size="sm" className="text-xs h-7 px-2 text-primary" onClick={markAllNotificationsRead}>
                        Mark all read
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowNotifications(false)}>
                      ✕
                    </Button>
                  </div>
                </div>

                {/* Content - Scrollable cards */}
                <div className="overflow-y-auto flex-1 p-3 space-y-2 overscroll-contain">
                  {notifications.length === 0 ? (
                    <div className="p-8 text-center">
                      <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-muted flex items-center justify-center">
                        <Bell className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <p className="text-sm text-muted-foreground">No notifications yet</p>
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className={`p-3 rounded-xl border transition-colors cursor-pointer ${
                          !notif.is_read
                            ? 'bg-primary/5 border-primary/20'
                            : 'bg-muted/20 border-border/30'
                        }`}
                        onClick={() => !notif.is_read && markNotificationRead(notif.id)}
                      >
                        {/* Top row: channel + status + date */}
                        <div className="flex items-center justify-between mb-2 gap-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            {!notif.is_read && <span className="h-2 w-2 rounded-full bg-primary shrink-0 animate-pulse" />}
                            <div className="flex items-center gap-1 capitalize shrink-0">
                              {notif.channel === 'email' ? (
                                <Mail className="h-3.5 w-3.5 text-primary" />
                              ) : notif.channel === 'whatsapp' ? (
                                <Phone className="h-3.5 w-3.5 text-accent" />
                              ) : (
                                <Bell className="h-3.5 w-3.5 text-muted-foreground" />
                              )}
                              <span className="text-xs font-medium">{notif.channel}</span>
                            </div>
                            <Badge className={`text-[10px] gap-1 shrink-0 ${
                              notif.status === 'sent' ? 'bg-accent/20 text-accent border-accent/30' :
                              notif.status === 'failed' ? 'bg-destructive/20 text-destructive border-destructive/30' :
                              'bg-muted text-muted-foreground border-border'
                            }`}>
                              {notif.status === 'sent' ? <CheckCircle2 className="h-2.5 w-2.5" /> :
                               <Clock className="h-2.5 w-2.5" />}
                              {notif.status}
                            </Badge>
                          </div>
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                            {format(new Date(notif.created_at), 'MMM d, h:mm a')}
                          </span>
                        </div>
                        {/* Message content */}
                        <p className={`text-xs leading-relaxed break-words ${!notif.is_read ? 'text-foreground' : 'text-muted-foreground'}`} style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                          {notif.message_content || 'Notification sent'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <main className="max-w-6xl mx-auto px-4 py-8 relative z-10">
          {/* DVA Change Banner */}
          <AnimatePresence>
            {recentDvaChange && !dvaBannerDismissed && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mb-6 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-orange-500/20 flex items-center justify-center shrink-0 mt-0.5">
                      <Bell className="h-5 w-5 text-orange-400" />
                    </div>
                    <div className="space-y-2">
                      <p className="font-semibold text-orange-400">Your Virtual Account Number Has Changed</p>
                      <p className="text-sm text-muted-foreground">
                        Your account was updated on {format(new Date(recentDvaChange.changed_at), 'MMM d, yyyy')}. Please use the new details for all payments.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                        <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3">
                          <p className="text-xs font-semibold text-destructive uppercase mb-1">Old Account (Deactivated)</p>
                          <p className="text-sm line-through text-muted-foreground font-mono">{recentDvaChange.old_account_number}</p>
                          <p className="text-xs text-muted-foreground">{recentDvaChange.old_bank_name}</p>
                        </div>
                        <div className="rounded-lg bg-green-500/10 border border-green-500/20 p-3">
                          <p className="text-xs font-semibold text-green-400 uppercase mb-1">New Account ✓</p>
                          <p className="text-sm font-mono font-bold text-foreground">{recentDvaChange.new_account_number}</p>
                          <p className="text-xs text-muted-foreground">{recentDvaChange.new_bank_name} — {recentDvaChange.new_account_name}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setDvaBannerDismissed(true)}
                    className="text-muted-foreground hover:text-foreground transition-colors shrink-0 text-lg leading-none"
                    aria-label="Dismiss"
                  >
                    ×
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {/* Customer Profile Card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mb-8"
          >
            <Card className="glass border-border/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-display">
                  <User className="h-5 w-5 text-primary" />
                  My Profile
                </CardTitle>
                <CardDescription>Your account details and virtual account information</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {/* Personal Information */}
                  <div className="space-y-4">
                    <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Personal Information</h3>
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                          <User className="h-4 w-4 text-primary" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Full Name</p>
                          <p className="font-medium">{customerData?.full_name || 'N/A'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Hash className="h-4 w-4 text-primary" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Customer ID</p>
                          <p className="font-medium font-mono">{customerData?.unique_id || 'N/A'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Mail className="h-4 w-4 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-muted-foreground">Email</p>
                          <p className="font-medium">{formatEmail(customerData?.email)}</p>
                        </div>
                        {customerData && !isDevMode && (
                          <ProfileEditor
                            customerId={customerData.id}
                            field="email"
                            currentValue={customerData.email}
                            label="Email"
                            onUpdated={fetchData}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Phone className="h-4 w-4 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-muted-foreground">Mobile Number</p>
                          <p className="font-medium">{formatPhone(customerData?.mobile_number)}</p>
                        </div>
                        {customerData && !isDevMode && (
                          <ProfileEditor
                            customerId={customerData.id}
                            field="mobile_number"
                            currentValue={customerData.mobile_number}
                            label="Mobile Number"
                            onUpdated={fetchData}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Phone className="h-4 w-4 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-muted-foreground">WhatsApp Number</p>
                          <p className="font-medium">{formatPhone(customerData?.whatsapp_number)}</p>
                        </div>
                        {customerData && !isDevMode && (
                          <ProfileEditor
                            customerId={customerData.id}
                            field="whatsapp_number"
                            currentValue={customerData.whatsapp_number}
                            label="WhatsApp Number"
                            onUpdated={fetchData}
                          />
                        )}
                      </div>
                      {/* Change Password */}
                      {!isDevMode && customerData && (
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                            <Lock className="h-4 w-4 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-muted-foreground">Password</p>
                            <p className="font-medium">••••••••</p>
                          </div>
                          <ProfileEditor
                            customerId={customerData.id}
                            field="password"
                            currentValue={null}
                            label="Password"
                            onUpdated={() => {}}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Address Information */}
                  <div className="space-y-4">
                    <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Address</h3>
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center">
                          <MapPin className="h-4 w-4 text-accent" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Full Address</p>
                          <p className="font-medium">{fullAddress}</p>
                        </div>
                      </div>

                      {/* Property Spaces with Pricing */}
                      {billableSpaces.length > 0 && (
                        <div className="p-3 rounded-lg bg-accent/5 border border-accent/10 space-y-2">
                          <p className="text-xs font-semibold text-accent uppercase tracking-wider">Property Spaces, Units & Pricing</p>
                          {billableSpaces.map((space, i) => {
                            const hasUnitPrice = space.price_per_unit != null;
                            const monthlySpaceAmount = hasUnitPrice
                              ? Number(space.price_per_unit || 0) * (space.units_occupied || 1)
                              : canUseSingleSpaceFallback
                                ? customerMonthlySpaceTotal
                                : 0;

                            return (
                              <div key={`${space.space_name || space.property_type}-${i}`} className="flex flex-col gap-2 p-2 rounded-md bg-background/50 border border-border/20 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Badge variant="secondary" className="text-[10px]">
                                    {space.category || 'Property'}
                                  </Badge>
                                  <span className="text-xs font-medium truncate">
                                    {space.property_type || space.space_name || `Space ${i + 1}`}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                                  <span className="text-xs text-muted-foreground">{space.units_occupied} unit(s)</span>
                                  <span className="text-xs font-medium text-foreground/80">
                                    {hasUnitPrice
                                      ? `₦${Number(space.price_per_unit).toLocaleString()} each`
                                      : canUseSingleSpaceFallback
                                        ? 'Resolved from monthly total'
                                        : 'Price unavailable'}
                                  </span>
                                  <span className="text-xs font-bold text-accent">
                                    {monthlySpaceAmount > 0 ? `₦${monthlySpaceAmount.toLocaleString()}/mo` : '₦0/mo'}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                          {Math.max(customerMonthlySpaceTotal, billingSummary.fullMonthlyRate) > 0 && (
                            <div className="flex items-center justify-between pt-2 border-t border-accent/20">
                              <span className="text-xs font-semibold text-accent">Total Monthly Charge</span>
                              <span className="text-sm font-bold text-accent">
                                ₦{Math.max(customerMonthlySpaceTotal, billingSummary.fullMonthlyRate).toLocaleString()}/mo
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Virtual Account Details */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="font-semibold text-sm text-muted-foreground uppercase tracking-wider">Dedicated Virtual Account</h3>
                      {customerData && (
                        <VirtualAccountHistory
                          customerId={customerData.id}
                          customerName={customerData.full_name}
                          activeAccount={{
                            account_number: customerData.paystack_dva_account_number,
                            account_name: customerData.paystack_dva_account_name,
                            bank_name: customerData.paystack_dva_bank_name,
                          }}
                        />
                      )}
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-warning/10 flex items-center justify-center">
                          <CreditCard className="h-4 w-4 text-warning" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Bank Name</p>
                          <p className="font-medium">{customerData?.paystack_dva_bank_name || 'Not assigned'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-warning/10 flex items-center justify-center">
                          <Hash className="h-4 w-4 text-warning" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Account Number</p>
                          <p className="font-medium font-mono text-lg">{customerData?.paystack_dva_account_number || 'Not assigned'}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-warning/10 flex items-center justify-center">
                          <User className="h-4 w-4 text-warning" />
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Account Name</p>
                          <p className="font-medium text-sm">{customerData?.paystack_dva_account_name || 'Not assigned'}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Processing Fee Notice */}
                  <div className="col-span-1 md:col-span-2 lg:col-span-3">
                    <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
                      <Receipt className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="text-sm">
                        <p className="font-medium text-amber-700 dark:text-amber-400">₦200 Processing Fee</p>
                        <p className="text-muted-foreground mt-0.5">
                          A ₦200 transaction processing fee applies to <strong>all payments</strong> — including online payments and virtual account (bank transfer) payments. This fee is automatically deducted before your account is credited.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Credit Balance Display */}
          {customerData && customerData.credit_balance > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="mb-4"
            >
              <Card className="border-green-500/40 bg-gradient-to-r from-green-500/15 via-green-500/8 to-transparent shadow-md shadow-green-500/10">
                <CardContent className="p-5">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-xl bg-green-500/20 flex items-center justify-center">
                      <CreditCard className="h-7 w-7 text-green-500" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-green-600 dark:text-green-400">Credit Balance</p>
                      <p className="text-3xl font-black font-display text-green-500">₦{customerData.credit_balance.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground mt-1">Automatically applied to your next bill & advance payments</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}

          {/* Credit Balance Transaction History */}
          {customerData && (customerData.credit_balance > 0 || true) && (
            <div className="mb-4">
              <CreditBalanceHistory
                customerId={customerData.id}
                creditBalance={customerData.credit_balance}
              />
            </div>
          )}

          {/* Billing Summary Section */}
          {customerData && (
            <div className="mb-8 space-y-6">
              <BillingSummary 
                customerId={customerData.id}
                customerEmail={customerData.email}
                onPaymentInitiated={handlePaymentInitiated}
                prefetchedBills={customerBills}
                prefetchedPayments={paymentRequests}
                spacePricing={spacePricing}
                monthlyChargeTotal={customerMonthlySpaceTotal}
                onSummaryComputed={(summary) => {
                    setBillingSummary({
                      currentMonthCharge: summary.currentMonthCharge,
                      currentMonthPaid: summary.currentMonthPaid,
                      totalCharge: summary.totalCharge,
                      fullMonthlyRate: customerMonthlySpaceTotal || (summary.currentBill ? Number(summary.currentBill.amount) : summary.currentMonthCharge),
                    });
                }}
              />
              
              {/* Pay in Advance */}
              <PayInAdvance
                customerId={customerData.id}
                customerEmail={customerData.email}
                currentMonthCharge={billingSummary.fullMonthlyRate || billingSummary.currentMonthCharge}
                currentMonthPaid={billingSummary.currentMonthPaid}
                totalArrears={billingSummary.totalCharge - billingSummary.currentMonthCharge}
                advanceBalance={customerData.advance_balance}
                advanceMonthsCovered={customerData.advance_months_covered}
                onPaymentInitiated={handlePaymentInitiated}
                onAdvanceUpdated={fetchData}
               />
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
            {[
              {
                icon: CheckCircle2,
                label: 'Paid',
                value: paidCount,
                color: 'accent',
                delay: 0,
              },
              {
                icon: TrendingUp,
                label: 'Total Paid',
                value: `₦${totalPaid.toLocaleString()}`,
                color: 'primary',
                delay: 0.1,
              },
            ].map((stat) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: stat.delay * 0.5, duration: 0.2 }}
                whileHover={{ y: -2, transition: { duration: 0.15 } }}
              >
                <Card className="glass border-border/50 hover:border-primary/30 transition-all duration-300">
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-4">
                      <div className={`w-14 h-14 bg-${stat.color}/20 rounded-xl flex items-center justify-center`}>
                        <stat.icon className={`h-7 w-7 text-${stat.color}`} />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">{stat.label}</p>
                        <p className="text-2xl font-bold font-display">{stat.value}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          {/* Transaction Analytics */}
          <TransactionAnalytics paymentRequests={filteredPaymentsByDate} />

          {/* Payment Requests */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.2 }}
          >
            <Card className="glass border-border/50">
              <CardHeader>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 font-display">
                      <Bell className="h-5 w-5 text-primary" />
                      Waste Collection Payments
                    </CardTitle>
                    <CardDescription>Your payment history</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {customerData && customerBills.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs border-border/50"
                        onClick={() => generateAccountStatement(
                          customerData.full_name,
                          customerData.unique_id,
                          fullAddress,
                          customerBills,
                          paymentRequests,
                          `${customerData.housing_number?.housing_type || ''} - ${customerData.housing_number?.housing_subtype || ''}`,
                          customerData.credit_balance
                        )}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Statement
                      </Button>
                    )}
                    {filteredPaymentsByDate.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs border-border/50"
                        onClick={() => exportPaymentsToCSV(
                          filteredPaymentsByDate,
                          undefined,
                          `payments_${customerData?.unique_id || 'customer'}_${format(new Date(), 'yyyy-MM-dd')}.csv`
                        )}
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        CSV
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {filteredPaymentsByDate.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="text-center py-16 text-muted-foreground"
                  >
                    <CreditCard className="h-16 w-16 mx-auto mb-4 opacity-30" />
                    <p className="text-lg">No payment requests yet</p>
                    <p className="text-sm mt-1">You'll see payment requests here when they're sent to you</p>
                  </motion.div>
                ) : (
                  <div className="space-y-4">
                    <AnimatePresence mode="popLayout">
                      {filteredPaymentsByDate.map((request, index) => (
                        <motion.div
                          key={request.id}
                          layout
                          initial={{ opacity: 0, scale: 0.97, y: 5 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.97, y: -5 }}
                          transition={{ duration: 0.15, delay: index * 0.02 }}
                          whileHover={{ scale: 1.005, transition: { duration: 0.1 } }}
                         className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 sm:p-5 rounded-xl bg-muted/30 border border-border/50 hover:border-primary/30 hover:bg-muted/50 transition-all duration-300"
                        >
                          <div className="flex items-center gap-3">
                            <motion.div
                              whileHover={{ rotate: 10 }}
                              transition={{ duration: 0.2 }}
                              className={`w-10 h-10 sm:w-14 sm:h-14 rounded-xl shrink-0 flex items-center justify-center ${
                                request.status === 'paid'
                                  ? 'bg-accent/20'
                                  : request.status === 'pending'
                                  ? 'bg-warning/20'
                                  : 'bg-destructive/20'
                              }`}
                            >
                              {request.status === 'paid' ? (
                                <CheckCircle2 className="h-5 w-5 sm:h-7 sm:w-7 text-accent" />
                              ) : request.status === 'refunded' ? (
                                <RotateCcw className="h-5 w-5 sm:h-7 sm:w-7 text-destructive" />
                              ) : (
                                <Clock className="h-5 w-5 sm:h-7 sm:w-7 text-warning" />
                              )}
                            </motion.div>
                            <div>
                              <p className="font-bold text-lg sm:text-xl font-display">₦{request.amount.toLocaleString()}</p>
                              <p className="text-xs sm:text-sm text-muted-foreground">
                                {format(new Date(request.created_at), 'MMM d, yyyy • h:mm a')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedReceipt(request);
                                setReceiptOpen(true);
                              }}
                              className="gap-1 border-primary/30 text-primary hover:bg-primary/10 hover:border-primary/50 transition-all duration-200 text-xs"
                            >
                              <Receipt className="h-3 w-3" />
                              Receipt
                            </Button>
                            <Badge
                              className={`${
                                request.status === 'paid'
                                  ? 'bg-accent/20 text-accent border-accent/30'
                                  : request.status === 'pending'
                                  ? 'bg-warning/20 text-warning border-warning/30'
                                  : 'bg-destructive/20 text-destructive border-destructive/30'
                              } border text-xs`}
                            >
                              {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
                            </Badge>

                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </main>

        {/* Payment Receipt Dialog */}
        {selectedReceipt && customerData && (
          <PaymentReceipt
            open={receiptOpen}
            onOpenChange={setReceiptOpen}
            payment={selectedReceipt}
            customerName={customerData.full_name || undefined}
            customerEmail={customerData.email || undefined}
            customerId={customerData.unique_id}
            customerAddress={fullAddress !== 'N/A' ? fullAddress : undefined}
            creditBalance={customerData.credit_balance ?? 0}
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
        )}

        {/* Silicon Tech Solutions Partner Card — placed above the footer */}
        <div className="mt-8">
          <SiliconTechPartnerCard />
        </div>

        {/* Footer */}
        <footer className="border-t border-border/50 mt-8 py-4 px-4 text-center">
          <span className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} Strathmore Global Ventures
          </span>
          <div className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted-foreground">
            <span>Built with</span>
            <svg className="w-3.5 h-3.5 text-rose-500 drop-shadow-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
            <span>by</span>
            <a href="https://silicontech.online" target="_blank" rel="noopener noreferrer" className="font-semibold bg-gradient-to-r from-primary to-emerald-600 bg-clip-text text-transparent hover:opacity-80 transition-opacity">Silicon Tech Solutions Limited</a>
          </div>
        </footer>
      </div>
      </motion.div>
    </>
  );
};

export default CustomerDashboard;
