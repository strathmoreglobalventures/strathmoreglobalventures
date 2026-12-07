import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';
import { TrendingDown, AlertCircle, RefreshCw, Download } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });

export default function AdminDebtAnalytics() {
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<any[]>([]);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [estates, setEstates] = useState<any[]>([]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [bRes, sRes, eRes] = await Promise.all([
      supabase.from('customer_bills').select('customer_id, amount, paid_amount, billing_month, status'),
      supabase.from('debt_snapshots').select('*').order('snapshot_month'),
      supabase.from('estates').select('id, name'),
    ]);
    setBills(bRes.data ?? []);
    setSnapshots(sRes.data ?? []);
    setEstates(eRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-debt-analytics')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_bills' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'debt_snapshots' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const totalOutstanding = useMemo(() => bills.reduce((s, b) => s + Math.max(Number(b.amount) - Number(b.paid_amount), 0), 0), [bills]);
  const unpaidBills = useMemo(() => bills.filter(b => Number(b.amount) > Number(b.paid_amount)).length, [bills]);
  const debtorCount = useMemo(() => new Set(bills.filter(b => Number(b.amount) > Number(b.paid_amount)).map(b => b.customer_id)).size, [bills]);

  // Debt by month chart
  const debtByMonth = useMemo(() => {
    const map: Record<string, number> = {};
    bills.forEach(b => {
      const debt = Math.max(Number(b.amount) - Number(b.paid_amount), 0);
      if (debt <= 0) return;
      const month = format(new Date(b.billing_month), 'MMM yy');
      map[month] = (map[month] ?? 0) + debt;
    });
    return Object.entries(map).map(([month, amount]) => ({ month, amount }));
  }, [bills]);

  // Snapshot trend
  const snapshotTrend = useMemo(() => {
    const map: Record<string, { debt: number; arrears: number }> = {};
    snapshots.forEach(s => {
      const month = format(new Date(s.snapshot_month), 'MMM yy');
      if (!map[month]) map[month] = { debt: 0, arrears: 0 };
      map[month].debt += Number(s.outstanding_debt);
      map[month].arrears += Number(s.arrears_amount);
    });
    return Object.entries(map).map(([month, data]) => ({ month, ...data }));
  }, [snapshots]);

  // Collection rate by month
  const collectionByMonth = useMemo(() => {
    const map: Record<string, { billed: number; paid: number }> = {};
    bills.forEach(b => {
      const month = format(new Date(b.billing_month), 'MMM yy');
      if (!map[month]) map[month] = { billed: 0, paid: 0 };
      map[month].billed += Number(b.amount);
      map[month].paid += Number(b.paid_amount);
    });
    return Object.entries(map).map(([month, data]) => ({
      month, rate: data.billed > 0 ? Math.round((data.paid / data.billed) * 100) : 0,
    }));
  }, [bills]);

  return (
    <>
      <Seo title="Debt & Arrears | Super Admin" path="/super-admin/debt-analytics" noindex />
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div />
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={async () => {
              const { default: jsPDF } = await import('jspdf');
              const { default: autoTable } = await import('jspdf-autotable');
              const doc = new jsPDF();
              doc.setFontSize(16); doc.text('Debt & Arrears Report', 14, 18);
              doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')}`, 14, 25);
              autoTable(doc, { startY: 30, head: [['Metric', 'Value']], body: [
                ['Total Outstanding', NGN.format(totalOutstanding)], ['Unpaid Bills', unpaidBills.toString()],
                ['Customers in Debt', debtorCount.toString()],
                ['Avg Debt/Customer', debtorCount ? NGN.format(totalOutstanding / debtorCount) : '₦0'],
              ], styles: { fontSize: 9 } });
              if (debtByMonth.length > 0) {
                autoTable(doc, { head: [['Month', 'Outstanding']], body: debtByMonth.map(d => [d.month, NGN.format(d.amount)]), styles: { fontSize: 8 } });
              }
              if (collectionByMonth.length > 0) {
                autoTable(doc, { head: [['Month', 'Collection Rate']], body: collectionByMonth.map(c => [c.month, `${c.rate}%`]), styles: { fontSize: 8 } });
              }
              doc.save('debt-analytics.pdf');
              toast.success('PDF exported');
            }}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
            <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </div>

        <section className="grid gap-4 sm:grid-cols-3">
          {loading ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />) : (
            <>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Outstanding</CardDescription><CardTitle className="text-2xl text-destructive">{NGN.format(totalOutstanding)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{unpaidBills} unpaid bills</p></CardContent></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Customers in Debt</CardDescription><CardTitle className="text-3xl text-destructive">{debtorCount}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Avg Debt per Customer</CardDescription><CardTitle className="text-2xl">{debtorCount ? NGN.format(totalOutstanding / debtorCount) : '₦0'}</CardTitle></CardHeader></Card>
            </>
          )}
        </section>

        <Card className="border-border bg-card">
          <CardHeader><CardDescription>Outstanding by billing month</CardDescription><CardTitle className="text-lg">Debt Distribution</CardTitle></CardHeader>
          <CardContent>
            {debtByMonth.length > 0 ? (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={debtByMonth}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                    <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" tickFormatter={v => `₦${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => NGN.format(v)} />
                    <Bar dataKey="amount" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="py-8 text-center text-sm text-muted-foreground">No debt data</p>}
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border bg-card">
            <CardHeader><CardDescription>Monthly collection efficiency</CardDescription><CardTitle className="text-lg">Collection Rate %</CardTitle></CardHeader>
            <CardContent>
              {collectionByMonth.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={collectionByMonth}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                      <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" domain={[0, 100]} />
                      <Tooltip formatter={(v: number) => `${v}%`} />
                      <Line type="monotone" dataKey="rate" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="py-8 text-center text-sm text-muted-foreground">No data</p>}
            </CardContent>
          </Card>

          <Card className="border-border bg-card">
            <CardHeader><CardDescription>Historical snapshots</CardDescription><CardTitle className="text-lg">Debt Trend</CardTitle></CardHeader>
            <CardContent>
              {snapshotTrend.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={snapshotTrend}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} className="fill-muted-foreground" />
                      <YAxis tick={{ fontSize: 11 }} className="fill-muted-foreground" tickFormatter={v => `₦${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v: number) => NGN.format(v)} />
                      <Line type="monotone" dataKey="debt" stroke="hsl(var(--destructive))" strokeWidth={2} name="Debt" />
                      <Line type="monotone" dataKey="arrears" stroke="hsl(var(--secondary))" strokeWidth={2} name="Arrears" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="py-8 text-center text-sm text-muted-foreground">No snapshot data yet</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
