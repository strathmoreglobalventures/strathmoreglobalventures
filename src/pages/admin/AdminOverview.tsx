import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, startOfDay, startOfWeek, startOfMonth, startOfYear, subDays } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import {
  Users, Building2, Banknote, TrendingDown, AlertCircle, CheckCircle,
  CalendarDays, Bell, ArrowRight, RefreshCw, CreditCard,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { DEV_TEST_CUSTOMER_UNIQUE_ID } from '@/lib/devTestAccount';
import type { DateRange } from 'react-day-picker';


const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const PROCESSING_FEE = 200;
const COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', 'hsl(var(--accent))', 'hsl(var(--destructive))'];

type RevenuePeriod = 'today' | 'week' | 'month' | 'year' | 'custom';

interface KpiRow1 {
  totalCustomers: number;
  activeCustomers: number;
  inactiveCustomers: number;
  totalEstates: number;
  totalStreets: number;
  allTimeRevenue: number;
  allTimeFees: number;
  totalOutstanding: number;
  customersInDebt: number;
}

interface SnapshotCards {
  totalDebtors: number;
  totalDebtAmount: number;
  totalCreditors: number;
  totalCreditAmount: number;
  arrearsThisMonth: number;
  unreadNotifications: number;
}

interface RevenueData {
  gross: number;
  fees: number;
  net: number;
  count: number;
  chartData: { date: string; amount: number }[];
}

interface ChannelData {
  name: string;
  count: number;
  amount: number;
}

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  UPDATE: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  DELETE: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  LOGIN: 'bg-muted text-muted-foreground',
  LOGOUT: 'bg-muted text-muted-foreground',
  PASSWORD_CHANGE: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function SkeletonCard() {
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-2 h-8 w-32" />
      </CardHeader>
      <CardContent><Skeleton className="h-4 w-40" /></CardContent>
    </Card>
  );
}

function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
      <p className="text-sm text-destructive">{message}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        <RefreshCw className="mr-2 h-4 w-4" /> Retry
      </Button>
    </div>
  );
}

export default function AdminOverview() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kpis, setKpis] = useState<KpiRow1 | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotCards | null>(null);
  const [revenuePeriod, setRevenuePeriod] = useState<RevenuePeriod>('month');
  const [revenueData, setRevenueData] = useState<RevenueData | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [channelData, setChannelData] = useState<ChannelData[]>([]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Parallel fetch — all at once for speed
      const [
        paidRes, customersRes, estatesRes, streetsRes, billsRes,
        notifCountRes, notifsRes, logsRes, channelRes
      ] = await Promise.all([
        supabase.from('payment_requests').select('id, customer_id, amount, status, paid_at').eq('status', 'paid'),
        supabase.from('customers').select('id, unique_id, identity_verified_at, password_set_at, credit_balance'),
        supabase.from('estates').select('id', { count: 'exact', head: true }),
        supabase.from('streets').select('id', { count: 'exact', head: true }),
        supabase.from('customer_bills').select('customer_id, amount, paid_amount, status, billing_month'),
        supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false),
        supabase.from('payment_notifications').select('*').order('created_at', { ascending: false }).limit(5),
        supabase.from('admin_activity_logs').select('*').order('created_at', { ascending: false }).limit(5),
        supabase.from('payment_notifications').select('payment_channel, amount_paid'),
      ]);

      const rawCustomers = customersRes.data ?? [];
      // Exclude developer test account (unique_id 10113) from all reporting
      const devCustomerIds = new Set(rawCustomers.filter(c => Number(c.unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID).map(c => c.id));
      const customers = rawCustomers.filter(c => !devCustomerIds.has(c.id));
      const allPaidRequests = (paidRes.data ?? []).filter((p: any) => !devCustomerIds.has(p.customer_id));
      const bills = (billsRes.data ?? []).filter(b => !devCustomerIds.has(b.customer_id));

      // Payment channel distribution
      const channelMap: Record<string, { count: number; amount: number }> = {};
      (channelRes.data ?? []).forEach((n: any) => {
        const ch = n.payment_channel === 'virtual_account' ? 'DVA (Bank Transfer)' : 'Online (Card/Web)';
        if (!channelMap[ch]) channelMap[ch] = { count: 0, amount: 0 };
        channelMap[ch].count++;
        channelMap[ch].amount += Number(n.amount_paid ?? 0);
      });
      setChannelData(Object.entries(channelMap).map(([name, d]) => ({ name, ...d })));

      // Revenue
      const allTimeRevenue = allPaidRequests.reduce((s: number, p: any) => s + Number(p.amount ?? 0) + PROCESSING_FEE, 0);
      const allTimeFees = allPaidRequests.length * PROCESSING_FEE;

      const activeCustomers = customers.filter(c => c.identity_verified_at && c.password_set_at).length;
      const totalOutstanding = bills.reduce((s, b) => s + Math.max(Number(b.amount ?? 0) - Number(b.paid_amount ?? 0), 0), 0);
      const customersInDebt = new Set(
        bills.filter(b => Number(b.amount ?? 0) > Number(b.paid_amount ?? 0)).map(b => b.customer_id),
      ).size;

      setKpis({
        totalCustomers: customers.length,
        activeCustomers,
        inactiveCustomers: customers.length - activeCustomers,
        totalEstates: estatesRes.count ?? 0,
        totalStreets: streetsRes.count ?? 0,
        allTimeRevenue,
        allTimeFees,
        totalOutstanding,
        customersInDebt,
      });

      // Snapshot cards
      const debtorCustomers = new Set<string>();
      let totalDebtAmount = 0;

      bills.forEach(b => {
        const outstanding = Number(b.amount ?? 0) - Number(b.paid_amount ?? 0);
        if (outstanding > 0) {
          debtorCustomers.add(b.customer_id);
          totalDebtAmount += outstanding;
        }
      });

      // Creditor data from already-fetched customers (no extra query)
      const creditCustomers = customers.filter(c => Number(c.credit_balance ?? 0) > 0);
      const totalCreditAmount = creditCustomers.reduce((s, c) => s + Number(c.credit_balance ?? 0), 0);

      // Calculate arrears for current month
      const currentMonth = format(new Date(), 'yyyy-MM');
      const arrearsThisMonth = bills
        .filter(b => b.status !== 'paid' && (b.billing_month || '').startsWith(currentMonth))
        .reduce((sum, b) => sum + Math.max(Number(b.amount ?? 0) - Number(b.paid_amount ?? 0), 0), 0);

      setSnapshots({
        totalDebtors: debtorCustomers.size,
        totalDebtAmount,
        totalCreditors: creditCustomers.length,
        totalCreditAmount,
        arrearsThisMonth,
        unreadNotifications: notifCountRes.count ?? 0,
      });

      setNotifications(notifsRes.data ?? []);
      setActivityLogs(logsRes.data ?? []);
    } catch (err) {
      setError('Failed to load dashboard data');
      console.error(err);
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Revenue period data
  const periodRange = useMemo(() => {
    const now = new Date();
    if (revenuePeriod === 'today') return { from: startOfDay(now), to: now };
    if (revenuePeriod === 'week') return { from: startOfWeek(now, { weekStartsOn: 1 }), to: now };
    if (revenuePeriod === 'month') return { from: startOfMonth(now), to: now };
    if (revenuePeriod === 'year') return { from: startOfYear(now), to: now };
    if (revenuePeriod === 'custom' && dateRange?.from) return { from: dateRange.from, to: dateRange.to ?? now };
    return { from: subDays(now, 30), to: now };
  }, [revenuePeriod, dateRange]);

  useEffect(() => {
    const fetchRevenue = async () => {
      setRevenueLoading(true);
      const fromStr = periodRange.from.toISOString();
      const toStr = periodRange.to.toISOString();

      // Resolve dev test customer id (if exists) to exclude from revenue
      const { data: devRow } = await supabase
        .from('customers')
        .select('id')
        .eq('unique_id', DEV_TEST_CUSTOMER_UNIQUE_ID)
        .maybeSingle();
      const devId = devRow?.id || null;

      let q = supabase
        .from('payment_requests')
        .select('amount, paid_at, customer_id')
        .eq('status', 'paid')
        .gte('paid_at', fromStr)
        .lte('paid_at', toStr);
      if (devId) q = q.neq('customer_id', devId);

      const { data: items } = await q;

      const rows = items ?? [];
      const gross = rows.reduce((s: number, p: any) => s + Number(p.amount ?? 0) + PROCESSING_FEE, 0);
      const fees = rows.length * PROCESSING_FEE;

      const byDate: Record<string, number> = {};
      rows.forEach((p: any) => {
        const day = format(new Date(p.paid_at), 'MMM dd');
        byDate[day] = (byDate[day] ?? 0) + Number(p.amount ?? 0) + PROCESSING_FEE;
      });

      setRevenueData({
        gross,
        fees,
        net: gross - fees,
        count: rows.length,
        chartData: Object.entries(byDate).map(([date, amount]) => ({ date, amount })),
      });
      setRevenueLoading(false);
    };
    fetchRevenue();
  }, [periodRange]);

  // Realtime notifications
  useEffect(() => {
    const channel = supabase
      .channel('overview-payment-notifications')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'payment_notifications' }, (payload) => {
        const n = payload.new as any;
        toast.success(`New payment: ${NGN.format(n.amount_paid)} from ${n.customer_name || 'Customer'}`);
        setNotifications(prev => [n, ...prev.slice(0, 4)]);
        setSnapshots(prev => prev ? { ...prev, unreadNotifications: prev.unreadNotifications + 1 } : prev);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  if (error) {
    return (
      <>
        <Seo title="Overview | Super Admin" path="/super-admin" noindex />
        <ErrorRetry message={error} onRetry={fetchAll} />
      </>
    );
  }

  return (
    <>
      <Seo title="Overview | Super Admin" path="/super-admin" noindex />
      <div className="space-y-6">
        {/* Row 1: KPI Stat Cards */}
        <section className="grid gap-3 grid-cols-2 xl:grid-cols-4">
          {loading || !kpis ? (
            Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
          ) : (
            <>
              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Total Customers</CardDescription>
                    <CardTitle className="mt-1 text-2xl md:text-3xl">{kpis.totalCustomers}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-primary"><Users className="h-4 w-4 md:h-5 md:w-5" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">
                    {kpis.activeCustomers} Active · {kpis.inactiveCustomers} Inactive
                  </p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Estates & Streets</CardDescription>
                    <CardTitle className="mt-1 text-2xl md:text-3xl">{kpis.totalEstates}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-secondary"><Building2 className="h-4 w-4 md:h-5 md:w-5" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{kpis.totalStreets} Streets total</p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">All Time Revenue</CardDescription>
                    <CardTitle className="mt-1 text-lg md:text-2xl">{NGN.format(kpis.allTimeRevenue)}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-primary"><Banknote className="h-4 w-4 md:h-5 md:w-5" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{NGN.format(kpis.allTimeFees)} in fees</p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Outstanding Debt</CardDescription>
                    <CardTitle className="mt-1 text-lg md:text-2xl text-destructive">{NGN.format(kpis.totalOutstanding)}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-destructive"><TrendingDown className="h-4 w-4 md:h-5 md:w-5" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{kpis.customersInDebt} customers in debt</p>
                </CardContent>
              </Card>
            </>
          )}
        </section>

        {/* Row 2: Revenue + Payment Channel */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="border-border bg-card lg:col-span-2">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardDescription>Revenue breakdown</CardDescription>
                  <CardTitle className="text-lg">Revenue Analytics</CardTitle>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Tabs value={revenuePeriod} onValueChange={(v) => setRevenuePeriod(v as RevenuePeriod)}>
                    <TabsList className="h-8">
                      <TabsTrigger value="today" className="text-[10px] px-1.5 md:text-xs md:px-2">Today</TabsTrigger>
                      <TabsTrigger value="week" className="text-[10px] px-1.5 md:text-xs md:px-2">Week</TabsTrigger>
                      <TabsTrigger value="month" className="text-[10px] px-1.5 md:text-xs md:px-2">Month</TabsTrigger>
                      <TabsTrigger value="year" className="text-[10px] px-1.5 md:text-xs md:px-2">Year</TabsTrigger>
                      <TabsTrigger value="custom" className="text-[10px] px-1.5 md:text-xs md:px-2">Custom</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  {revenuePeriod === 'custom' && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="sm">
                          <CalendarDays className="mr-1 h-3.5 w-3.5" />
                          {dateRange?.from ? format(dateRange.from, 'MMM dd') : 'Pick'} – {dateRange?.to ? format(dateRange.to, 'MMM dd') : '...'}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="end">
                        <Calendar mode="range" selected={dateRange} onSelect={setDateRange} numberOfMonths={1} className={cn('p-3 pointer-events-auto')} />
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {revenueLoading ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
                  </div>
                  <Skeleton className="h-52 rounded-xl" />
                </div>
              ) : revenueData ? (
                <>
                  <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-border bg-muted/40 p-3">
                      <p className="text-[10px] md:text-xs text-muted-foreground">Gross Revenue</p>
                      <p className="mt-1 text-sm md:text-lg font-semibold">{NGN.format(revenueData.gross)}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-3">
                      <p className="text-[10px] md:text-xs text-muted-foreground">Fees</p>
                      <p className="mt-1 text-sm md:text-lg font-semibold">{NGN.format(revenueData.fees)}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-3">
                      <p className="text-[10px] md:text-xs text-muted-foreground">Net Revenue</p>
                      <p className="mt-1 text-sm md:text-lg font-semibold">{NGN.format(revenueData.net)}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-3">
                      <p className="text-[10px] md:text-xs text-muted-foreground">Payments</p>
                      <p className="mt-1 text-sm md:text-lg font-semibold">{revenueData.count}</p>
                    </div>
                  </div>
                  {revenueData.chartData.length > 0 ? (
                    <div className="h-48 md:h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={revenueData.chartData}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                          <XAxis dataKey="date" tick={{ fontSize: 10 }} className="fill-muted-foreground" />
                          <YAxis tick={{ fontSize: 10 }} className="fill-muted-foreground" tickFormatter={(v) => `₦${(v / 1000).toFixed(0)}k`} />
                          <Tooltip formatter={(v: number) => NGN.format(v)} />
                          <Bar dataKey="amount" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-muted-foreground">No payments in this period</p>
                  )}
                </>
              ) : null}
            </CardContent>
          </Card>

          {/* Payment Channel Distribution */}
          <Card className="border-border bg-card">
            <CardHeader>
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary" />
                <div>
                  <CardDescription>Payment channels</CardDescription>
                  <CardTitle className="text-lg">Channel Split</CardTitle>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-48 rounded-xl" />
              ) : channelData.length > 0 ? (
                <>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={channelData} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, percent }) => `${name.split(' ')[0]} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                          {channelData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: number, name: string, entry: any) => [v, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 space-y-2">
                    {channelData.map((ch, i) => (
                      <div key={ch.name} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                          <span className="text-muted-foreground">{ch.name}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-medium text-foreground">{ch.count}</span>
                          <span className="ml-1 text-muted-foreground">({NGN.format(ch.amount)})</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">No payment data</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Row 3: Quick Snapshot Cards */}
        <section className="grid gap-3 grid-cols-2 xl:grid-cols-4">
          {loading || !snapshots ? (
            Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
          ) : (
            <>
              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Total Debtors</CardDescription>
                    <CardTitle className="mt-1 text-xl md:text-2xl">{snapshots.totalDebtors}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-destructive"><AlertCircle className="h-4 w-4" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{NGN.format(snapshots.totalDebtAmount)} total debt</p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Total Creditors</CardDescription>
                    <CardTitle className="mt-1 text-xl md:text-2xl">{snapshots.totalCreditors}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-primary"><CheckCircle className="h-4 w-4" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{NGN.format(snapshots.totalCreditAmount)} total credit</p>
                </CardContent>
              </Card>

              <Card className="border-border bg-card">
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Arrears This Month</CardDescription>
                    <CardTitle className="mt-1 text-xl md:text-2xl">{NGN.format(snapshots.arrearsThisMonth)}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-accent-foreground"><CalendarDays className="h-4 w-4" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-muted-foreground">{format(new Date(), 'MMMM yyyy')}</p>
                </CardContent>
              </Card>

              <Card
                className="border-border bg-card cursor-pointer hover:border-primary/30 transition-colors"
                onClick={() => navigate('/super-admin/notifications')}
                style={{ touchAction: 'manipulation' }}
              >
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardDescription className="text-xs">Unread Notifications</CardDescription>
                    <CardTitle className="mt-1 text-xl md:text-2xl">{snapshots.unreadNotifications}</CardTitle>
                  </div>
                  <div className="rounded-xl border border-border bg-muted p-2 text-secondary"><Bell className="h-4 w-4" /></div>
                </CardHeader>
                <CardContent>
                  <p className="text-[10px] md:text-xs text-primary">Click to view →</p>
                </CardContent>
              </Card>
            </>
          )}
        </section>

        {/* Row 4: Recent Activity */}
        <section className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardDescription>Latest activity</CardDescription>
                <CardTitle className="text-lg">Recent Payments</CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/super-admin/notifications')} style={{ touchAction: 'manipulation' }}>
                View All <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
              ) : notifications.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No payment notifications yet</p>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n: any) => (
                    <div key={n.id} className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{n.customer_name || 'Customer'}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{n.estate_name || '—'}</p>
                      </div>
                      <div className="ml-2 flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px] px-1 whitespace-nowrap">
                          {n.payment_channel === 'virtual_account' ? 'DVA' : 'Online'}
                        </Badge>
                        <span className="text-xs font-semibold text-foreground whitespace-nowrap">{NGN.format(n.amount_paid)}</span>
                      </div>
                      <span className="ml-1.5 text-[9px] text-muted-foreground whitespace-nowrap">{timeAgo(n.paid_at || n.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardDescription>Audit trail</CardDescription>
                <CardTitle className="text-lg">Super Admin Activity</CardTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/super-admin/security')} style={{ touchAction: 'manipulation' }}>
                View All <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
              ) : activityLogs.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No activity logs yet</p>
              ) : (
                <div className="space-y-2">
                  {activityLogs.map((log: any) => (
                    <div key={log.id} className="flex items-center gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2">
                      <Badge className={cn('text-[9px] px-1 py-0.5 font-mono shrink-0', ACTION_COLORS[log.action_type] || ACTION_COLORS.LOGIN)}>
                        {log.action_type}
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-foreground">{log.description}</p>
                        <p className="text-[10px] text-muted-foreground">{log.module}</p>
                      </div>
                      <span className="text-[9px] text-muted-foreground whitespace-nowrap shrink-0">{timeAgo(log.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </>
  );
}
