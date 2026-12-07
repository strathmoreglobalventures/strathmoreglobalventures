import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, startOfDay, startOfWeek, startOfMonth, startOfYear, subDays } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { Banknote, TrendingUp, CalendarDays, RefreshCw, CreditCard, ArrowDownRight, Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import type { DateRange } from 'react-day-picker';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const FEE = 200;
type Period = 'today' | 'week' | 'month' | 'year' | 'custom';
const COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', 'hsl(var(--accent))'];

export default function AdminRevenue() {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>('month');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [allPaid, setAllPaid] = useState<any[]>([]);
  const [periodPaid, setPeriodPaid] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [refunded, setRefunded] = useState<any[]>([]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [paidRes, refundRes, notifRes] = await Promise.all([
      supabase.from('payment_requests').select('id, amount, status, paid_at, paystack_reference').eq('status', 'paid'),
      supabase.from('payment_requests').select('id, amount, refunded_at').eq('status', 'refunded'),
      supabase.from('payment_notifications').select('payment_channel, amount_paid').order('created_at', { ascending: false }).limit(500),
    ]);
    setAllPaid(paidRes.data ?? []);
    setRefunded(refundRes.data ?? []);
    setNotifications(notifRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-revenue')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_notifications' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const range = useMemo(() => {
    const now = new Date();
    if (period === 'today') return { from: startOfDay(now), to: now };
    if (period === 'week') return { from: startOfWeek(now, { weekStartsOn: 1 }), to: now };
    if (period === 'month') return { from: startOfMonth(now), to: now };
    if (period === 'year') return { from: startOfYear(now), to: now };
    if (period === 'custom' && dateRange?.from) return { from: dateRange.from, to: dateRange.to ?? now };
    return { from: subDays(now, 30), to: now };
  }, [period, dateRange]);

  useEffect(() => {
    const from = range.from.toISOString();
    const to = range.to.toISOString();
    setPeriodPaid(allPaid.filter(p => p.paid_at && p.paid_at >= from && p.paid_at <= to));
  }, [allPaid, range]);

  const allTimeGross = useMemo(() => allPaid.reduce((s, p) => s + Number(p.amount) + FEE, 0), [allPaid]);
  const allTimeFees = useMemo(() => allPaid.length * FEE, [allPaid]);
  const periodGross = useMemo(() => periodPaid.reduce((s, p) => s + Number(p.amount) + FEE, 0), [periodPaid]);
  const periodFees = useMemo(() => periodPaid.length * FEE, [periodPaid]);
  const totalRefunded = useMemo(() => refunded.reduce((s, p) => s + Number(p.amount), 0), [refunded]);

  const chartData = useMemo(() => {
    const byDate: Record<string, number> = {};
    periodPaid.forEach(p => {
      const day = format(new Date(p.paid_at), 'MMM dd');
      byDate[day] = (byDate[day] ?? 0) + Number(p.amount) + FEE;
    });
    return Object.entries(byDate).map(([date, amount]) => ({ date, amount }));
  }, [periodPaid]);

  const channelData = useMemo(() => {
    const map: Record<string, number> = {};
    notifications.forEach(n => {
      const ch = n.payment_channel === 'virtual_account' ? 'DVA' : 'Online';
      map[ch] = (map[ch] ?? 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [notifications]);

  return (
    <>
      <Seo title="Revenue & Financials | Super Admin" path="/super-admin/revenue" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {loading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />) : (
            <>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>All-Time Gross Revenue</CardDescription><CardTitle className="text-2xl">{NGN.format(allTimeGross)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{allPaid.length} payments</p></CardContent></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>All-Time Fees</CardDescription><CardTitle className="text-2xl">{NGN.format(allTimeFees)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">₦{FEE}/transaction</p></CardContent></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Net Revenue</CardDescription><CardTitle className="text-2xl text-primary">{NGN.format(allTimeGross - allTimeFees)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">After fees</p></CardContent></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Refunded</CardDescription><CardTitle className="text-2xl text-destructive">{NGN.format(totalRefunded)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{refunded.length} refunds</p></CardContent></Card>
            </>
          )}
        </section>

        <Card className="border-border bg-card">
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div><CardDescription>Period Revenue</CardDescription><CardTitle className="text-xl">Revenue Breakdown</CardTitle></div>
              <div className="flex items-center gap-2">
                <Tabs value={period} onValueChange={v => setPeriod(v as Period)}>
                  <TabsList className="h-8">
                    {(['today', 'week', 'month', 'year', 'custom'] as const).map(p => (
                      <TabsTrigger key={p} value={p} className="text-xs px-2 capitalize">{p}</TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                {period === 'custom' && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm">
                        <CalendarDays className="mr-1 h-3.5 w-3.5" />
                        {dateRange?.from ? format(dateRange.from, 'MMM dd') : 'Pick'} – {dateRange?.to ? format(dateRange.to, 'MMM dd') : '...'}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar mode="range" selected={dateRange} onSelect={setDateRange} numberOfMonths={1} className="p-3 pointer-events-auto" />
                    </PopoverContent>
                  </Popover>
                )}
                <Button variant="outline" size="sm" onClick={() => {
                  const doc = new jsPDF();
                  doc.setFontSize(16); doc.text('Revenue Report', 14, 18);
                  doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')} | Period: ${period}`, 14, 25);
                  autoTable(doc, { startY: 30, head: [['Metric', 'Value']], body: [
                    ['All-Time Gross', NGN.format(allTimeGross)], ['All-Time Fees', NGN.format(allTimeFees)],
                    ['Net Revenue', NGN.format(allTimeGross - allTimeFees)], ['Total Refunded', NGN.format(totalRefunded)],
                    ['Period Gross', NGN.format(periodGross)], ['Period Fees', NGN.format(periodFees)],
                    ['Period Net', NGN.format(periodGross - periodFees)], ['Period Payments', periodPaid.length.toString()],
                  ], styles: { fontSize: 9 } });
                  doc.save('revenue-report.pdf');
                  toast.success('PDF exported');
                }}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
                <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Gross</p><p className="mt-1 text-lg font-semibold">{NGN.format(periodGross)}</p></div>
              <div className="rounded-xl border border-border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Fees</p><p className="mt-1 text-lg font-semibold">{NGN.format(periodFees)}</p></div>
              <div className="rounded-xl border border-border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Net</p><p className="mt-1 text-lg font-semibold">{NGN.format(periodGross - periodFees)}</p></div>
              <div className="rounded-xl border border-border bg-muted/40 p-4"><p className="text-xs text-muted-foreground">Payments</p><p className="mt-1 text-lg font-semibold">{periodPaid.length}</p></div>
            </div>
            {chartData.length > 0 ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                    <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" tickFormatter={v => `₦${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => NGN.format(v)} />
                    <Bar dataKey="amount" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="py-8 text-center text-sm text-muted-foreground">No payments in this period</p>}
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader><CardDescription>Payment Channels</CardDescription><CardTitle className="text-lg">Channel Distribution</CardTitle></CardHeader>
          <CardContent>
            {channelData.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={channelData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                      {channelData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Legend />
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="py-8 text-center text-sm text-muted-foreground">No channel data</p>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
