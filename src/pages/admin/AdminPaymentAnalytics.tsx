import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, LineChart, Line } from 'recharts';
import { CreditCard, RefreshCw, Download } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const FEE = 200;
const COLORS = ['hsl(var(--primary))', 'hsl(var(--secondary))', 'hsl(var(--accent))', 'hsl(var(--destructive))'];

export default function AdminPaymentAnalytics() {
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [pRes, nRes] = await Promise.all([
      supabase.from('payment_requests').select('id, amount, status, paid_at, created_at').eq('status', 'paid'),
      supabase.from('payment_notifications').select('payment_channel, amount_paid, paid_at, transaction_fee'),
    ]);
    setPayments(pRes.data ?? []);
    setNotifications(nRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-payment-analytics')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_requests' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_notifications' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const totalPayments = payments.length;
  const totalVolume = useMemo(() => payments.reduce((s, p) => s + Number(p.amount) + FEE, 0), [payments]);
  const avgPayment = totalPayments > 0 ? totalVolume / totalPayments : 0;

  // Channel distribution
  const channelData = useMemo(() => {
    const map: Record<string, { count: number; amount: number }> = {};
    notifications.forEach(n => {
      const ch = n.payment_channel === 'virtual_account' ? 'DVA' : 'Online';
      if (!map[ch]) map[ch] = { count: 0, amount: 0 };
      map[ch].count++;
      map[ch].amount += Number(n.amount_paid);
    });
    return Object.entries(map).map(([name, data]) => ({ name, ...data }));
  }, [notifications]);

  // Monthly payment trend (last 12 months)
  const monthlyTrend = useMemo(() => {
    const months: string[] = [];
    for (let i = 11; i >= 0; i--) months.push(format(subMonths(new Date(), i), 'MMM yy'));
    const map: Record<string, { count: number; amount: number }> = {};
    months.forEach(m => { map[m] = { count: 0, amount: 0 }; });
    payments.forEach(p => {
      if (!p.paid_at) return;
      const month = format(new Date(p.paid_at), 'MMM yy');
      if (map[month]) {
        map[month].count++;
        map[month].amount += Number(p.amount) + FEE;
      }
    });
    return months.map(month => ({ month, ...map[month] }));
  }, [payments]);

  // Payment amount distribution
  const amountDistribution = useMemo(() => {
    const buckets = [
      { label: '₦0-5k', min: 0, max: 5000 },
      { label: '₦5k-10k', min: 5000, max: 10000 },
      { label: '₦10k-20k', min: 10000, max: 20000 },
      { label: '₦20k-50k', min: 20000, max: 50000 },
      { label: '₦50k+', min: 50000, max: Infinity },
    ];
    return buckets.map(b => ({
      range: b.label,
      count: payments.filter(p => Number(p.amount) >= b.min && Number(p.amount) < b.max).length,
    }));
  }, [payments]);

  return (
    <>
      <Seo title="Payment Analytics | Super Admin" path="/super-admin/payment-analytics" noindex />
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={async () => {
              const { default: jsPDF } = await import('jspdf');
              const { default: autoTable } = await import('jspdf-autotable');
              const doc = new jsPDF();
              doc.setFontSize(16); doc.text('Payment Analytics Report', 14, 18);
              doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')}`, 14, 25);
              autoTable(doc, { startY: 30, head: [['Metric', 'Value']], body: [
                ['Total Payments', totalPayments.toString()], ['Total Volume', NGN.format(totalVolume)],
                ['Average Payment', NGN.format(avgPayment)],
              ], styles: { fontSize: 9 } });
              if (monthlyTrend.length > 0) {
                autoTable(doc, { head: [['Month', 'Count', 'Amount']], body: monthlyTrend.map(m => [m.month, m.count.toString(), NGN.format(m.amount)]), styles: { fontSize: 8 } });
              }
              doc.save('payment-analytics.pdf');
              toast.success('PDF exported');
            }}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
            <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </div>

        <section className="grid gap-4 sm:grid-cols-3">
          {loading ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />) : (
            <>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Payments</CardDescription><CardTitle className="text-3xl">{totalPayments}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Volume</CardDescription><CardTitle className="text-2xl text-primary">{NGN.format(totalVolume)}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Average Payment</CardDescription><CardTitle className="text-2xl">{NGN.format(avgPayment)}</CardTitle></CardHeader></Card>
            </>
          )}
        </section>

        <Card className="border-border bg-card">
          <CardHeader><CardDescription>Last 12 months</CardDescription><CardTitle className="text-lg">Payment Volume Trend</CardTitle></CardHeader>
          <CardContent>
            {monthlyTrend.length > 0 ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} className="fill-muted-foreground" />
                    <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" tickFormatter={v => `₦${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => NGN.format(v)} />
                    <Bar dataKey="amount" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="py-8 text-center text-sm text-muted-foreground">No data</p>}
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border bg-card">
            <CardHeader><CardDescription>Payment channels</CardDescription><CardTitle className="text-lg">Channel Distribution</CardTitle></CardHeader>
            <CardContent>
              {channelData.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={channelData} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                        {channelData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Legend />
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="py-8 text-center text-sm text-muted-foreground">No data</p>}
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardHeader><CardDescription>Payment sizes</CardDescription><CardTitle className="text-lg">Amount Distribution</CardTitle></CardHeader>
            <CardContent>
              {amountDistribution.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={amountDistribution}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="range" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                      <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                      <Tooltip />
                      <Bar dataKey="count" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="py-8 text-center text-sm text-muted-foreground">No data</p>}
            </CardContent>
          </Card>
        </div>

        <Card className="border-border bg-card">
          <CardHeader><CardDescription>Monthly</CardDescription><CardTitle className="text-lg">Payment Count Trend</CardTitle></CardHeader>
          <CardContent>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} className="fill-muted-foreground" />
                  <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
