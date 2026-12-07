import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { FileText, Search, RefreshCw, Download, ChevronDown, ChevronRight, Calendar } from 'lucide-react';
import { usePagination } from '@/hooks/usePagination';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import TablePagination from '@/components/TablePagination';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });

function PaginatedBillRuns({ runs }: { runs: any[] }) {
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(runs);
  return (
    <Card className="border-border bg-card">
      <CardHeader><CardDescription>History</CardDescription><CardTitle className="text-lg">Recent Bill Generation Runs</CardTitle></CardHeader>
      <CardContent>
        {runs.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No bill runs yet</p> : (
          <>
            <div className="space-y-2">
              {pageItems.map((r: any) => (
                <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span>{format(new Date(r.billing_month), 'MMMM yyyy')}</span>
                  <Badge variant="outline" className="text-[10px]">{r.status}</Badge>
                  <span className="text-xs text-muted-foreground">{r.bills_created} created · {r.bills_skipped} skipped</span>
                  <span className="ml-auto text-xs text-muted-foreground">{format(new Date(r.created_at), 'MMM dd, HH:mm')}</span>
                </div>
              ))}
            </div>
            <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminBills() {
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [billPage, setBillPage] = useState(0);
  const BILL_PAGE_SIZE = 5;

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [bRes, cRes, rRes] = await Promise.all([
      supabase.from('customer_bills').select('*').order('billing_month', { ascending: false }),
      supabase.from('customers').select('id, full_name, unique_id'),
      supabase.from('bill_generation_runs').select('*').order('created_at', { ascending: false }).limit(20),
    ]);
    setBills(bRes.data ?? []);
    setCustomers(cRes.data ?? []);
    setRuns(rRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-bills')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_bills' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bill_generation_runs' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const custMap = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
  const months = useMemo(() => [...new Set(bills.map(b => b.billing_month))].sort().reverse(), [bills]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return bills.filter(b => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (monthFilter !== 'all' && b.billing_month !== monthFilter) return false;
      if (!q) return true;
      const cust = custMap.get(b.customer_id);
      return (cust?.full_name?.toLowerCase().includes(q) || cust?.unique_id?.toString().includes(q));
    });
  }, [bills, search, statusFilter, monthFilter, custMap]);

  const stats = useMemo(() => ({
    total: filtered.length,
    paid: filtered.filter(b => b.status === 'paid').length,
    unpaid: filtered.filter(b => b.status !== 'paid').length,
    totalAmount: filtered.reduce((s, b) => s + Number(b.amount), 0),
    totalPaid: filtered.reduce((s, b) => s + Number(b.paid_amount), 0),
  }), [filtered]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16); doc.text('Bills Report', 14, 18);
    doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')}`, 14, 25);
    autoTable(doc, {
      startY: 30,
      head: [['ID', 'Customer', 'Month', 'Amount', 'Paid', 'Status']],
      body: filtered.slice(0, 500).map(b => {
        const cust = custMap.get(b.customer_id);
        return [cust?.unique_id?.toString().padStart(5, '0') ?? '—', cust?.full_name ?? '—',
          format(new Date(b.billing_month), 'MMM yyyy'), NGN.format(b.amount), NGN.format(b.paid_amount), b.status];
      }),
      styles: { fontSize: 8 },
    });
    doc.save('bills-report.pdf');
    toast.success('PDF exported');
  };


  return (
    <>
      <Seo title="Bill Management | Super Admin" path="/super-admin/bills" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {loading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />) : (
            <>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Bills</CardDescription><CardTitle className="text-3xl">{stats.total}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Paid</CardDescription><CardTitle className="text-3xl text-primary">{stats.paid}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Unpaid</CardDescription><CardTitle className="text-3xl text-destructive">{stats.unpaid}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Billed Amount</CardDescription><CardTitle className="text-2xl">{NGN.format(stats.totalAmount)}</CardTitle></CardHeader><CardContent><p className="text-xs text-muted-foreground">{NGN.format(stats.totalPaid)} collected</p></CardContent></Card>
            </>
          )}
        </section>

        <Card className="border-border bg-card">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search customer..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="unpaid">Unpaid</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                </SelectContent>
              </Select>
              <Select value={monthFilter} onValueChange={setMonthFilter}>
                <SelectTrigger className="w-[160px]"><SelectValue placeholder="All Months" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Months</SelectItem>
                  {months.map(m => <SelectItem key={m} value={m}>{format(new Date(m), 'MMM yyyy')}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={exportPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
              <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>

        {(() => {
          const totalPages = Math.max(1, Math.ceil(filtered.length / BILL_PAGE_SIZE));
          const safePage = Math.min(billPage, totalPages - 1);
          const start = safePage * BILL_PAGE_SIZE;
          const end = Math.min(start + BILL_PAGE_SIZE, filtered.length);
          const pageItems = filtered.slice(start, end);
          
          if (loading) return <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>;
          if (filtered.length === 0) return <p className="py-12 text-center text-muted-foreground">No bills match your filters</p>;
          return (
            <Card className="border-border bg-card">
              <CardContent className="pt-4">
                <div className="space-y-1">
                  {pageItems.map(b => {
                    const cust = custMap.get(b.customer_id);
                    const outstanding = Math.max(Number(b.amount) - Number(b.paid_amount), 0);
                    return (
                      <div key={b.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                        <span className="font-mono text-xs text-muted-foreground w-12">{cust?.unique_id?.toString().padStart(5, '0') ?? '—'}</span>
                        <span className="font-medium truncate flex-1">{cust?.full_name ?? 'Unknown'}</span>
                        <span className="text-xs text-muted-foreground">{format(new Date(b.billing_month), 'MMM yy')}</span>
                        <Badge variant={b.status === 'paid' ? 'default' : b.status === 'partial' ? 'secondary' : 'destructive'} className="text-[10px]">{b.status}</Badge>
                        <span className="text-sm font-semibold w-20 text-right">{NGN.format(b.amount)}</span>
                        {outstanding > 0 && <span className="text-xs text-destructive">-{NGN.format(outstanding)}</span>}
                      </div>
                    );
                  })}
                </div>
                <TablePagination page={safePage} totalPages={totalPages} totalItems={filtered.length} startIndex={start} endIndex={end} onPage={setBillPage} hasNext={safePage < totalPages - 1} hasPrev={safePage > 0} />
              </CardContent>
            </Card>
          );
        })()}

        {/* Recent Bill Runs */}
        <PaginatedBillRuns runs={runs} />
      </div>
    </>
  );
}
