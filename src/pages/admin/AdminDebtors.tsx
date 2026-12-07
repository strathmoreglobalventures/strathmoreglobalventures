import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Building2, ChevronDown, ChevronRight, Download, MapPin, Search, RefreshCw } from 'lucide-react';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });

export default function AdminDebtors() {
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<any[]>([]);
  const [bills, setBills] = useState<any[]>([]);
  const [hns, setHns] = useState<any[]>([]);
  const [streets, setStreets] = useState<any[]>([]);
  const [estates, setEstates] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [estateFilter, setEstateFilter] = useState('all');
  const [expandedEstates, setExpandedEstates] = useState<Set<string>>(new Set());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [cRes, bRes, hRes, sRes, eRes] = await Promise.all([
      supabase.from('customers').select('id, full_name, unique_id, housing_number_id, whatsapp_number'),
      supabase.from('customer_bills').select('customer_id, amount, paid_amount, billing_month, status'),
      supabase.from('housing_numbers').select('id, number, street_id'),
      supabase.from('streets').select('id, name, estate_id'),
      supabase.from('estates').select('id, name'),
    ]);
    setCustomers(cRes.data ?? []);
    setBills(bRes.data ?? []);
    setHns(hRes.data ?? []);
    setStreets(sRes.data ?? []);
    setEstates(eRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-debtors')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_bills' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const hnMap = useMemo(() => new Map(hns.map(h => [h.id, h])), [hns]);
  const streetMap = useMemo(() => new Map(streets.map(s => [s.id, s])), [streets]);
  const estateMap = useMemo(() => new Map(estates.map(e => [e.id, e])), [estates]);

  const debtors = useMemo(() => {
    const debtMap = new Map<string, { total: number; months: string[] }>();
    bills.forEach(b => {
      const debt = Math.max(Number(b.amount) - Number(b.paid_amount), 0);
      if (debt <= 0) return;
      const entry = debtMap.get(b.customer_id) ?? { total: 0, months: [] };
      entry.total += debt;
      entry.months.push(b.billing_month);
      debtMap.set(b.customer_id, entry);
    });

    return customers.filter(c => debtMap.has(c.id)).map(c => {
      const hn = hnMap.get(c.housing_number_id);
      const st = hn ? streetMap.get(hn.street_id) : null;
      const est = st ? estateMap.get(st.estate_id) : null;
      const debt = debtMap.get(c.id)!;
      return { ...c, house: hn?.number ?? '—', street: st?.name ?? '—', estate: est?.name ?? '—', estateId: est?.id ?? '', debt: debt.total, debtMonths: debt.months.length };
    });
  }, [customers, bills, hnMap, streetMap, estateMap]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return debtors.filter(d => {
      if (estateFilter !== 'all' && d.estateId !== estateFilter) return false;
      if (!q) return true;
      return d.full_name.toLowerCase().includes(q) || d.unique_id.toString().includes(q);
    });
  }, [debtors, search, estateFilter]);

  const totalDebt = useMemo(() => filtered.reduce((s, d) => s + d.debt, 0), [filtered]);

  // Group by estate
  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    filtered.forEach(d => {
      if (!map.has(d.estateId)) map.set(d.estateId, []);
      map.get(d.estateId)!.push(d);
    });
    return map;
  }, [filtered]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16); doc.text('Debtors Report', 14, 18);
    doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')} | Total: ${NGN.format(totalDebt)}`, 14, 25);
    autoTable(doc, {
      startY: 30, head: [['ID', 'Name', 'Estate', 'Street', 'House', 'Months Owed', 'Total Debt']],
      body: filtered.sort((a, b) => b.debt - a.debt).map(d => [
        d.unique_id.toString().padStart(5, '0'), d.full_name, d.estate, d.street, d.house, d.debtMonths.toString(), NGN.format(d.debt),
      ]),
      styles: { fontSize: 8 },
    });
    doc.save('debtors-report.pdf');
    toast.success('PDF exported');
  };


  return (
    <>
      <Seo title="Debtors | Super Admin" path="/super-admin/debtors" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Debtors</CardDescription><CardTitle className="text-3xl text-destructive">{debtors.length}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Outstanding</CardDescription><CardTitle className="text-2xl text-destructive">{NGN.format(totalDebt)}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Avg Debt/Customer</CardDescription><CardTitle className="text-2xl">{debtors.length ? NGN.format(totalDebt / debtors.length) : '₦0'}</CardTitle></CardHeader></Card>
        </section>

        <Card className="border-border bg-card">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search debtor..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
              </div>
              <Select value={estateFilter} onValueChange={setEstateFilter}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="All Estates" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={exportPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
              <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>

        {loading ? <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div> : filtered.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">No debtors found</p>
        ) : (
          <PaginatedDebtorsList filtered={filtered} grouped={grouped} expandedEstates={expandedEstates} setExpandedEstates={setExpandedEstates} estateMap={estateMap} />
        )}
      </div>
    </>
  );
}

function InnerPaginatedList({ items, renderItem }: { items: any[]; renderItem: (item: any) => React.ReactNode }) {
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(items);
  return (
    <div className="px-4 pb-3 space-y-1">
      {pageItems.map(renderItem)}
      {totalPages > 1 && <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />}
    </div>
  );
}

function PaginatedDebtorsList({ filtered, grouped, expandedEstates, setExpandedEstates, estateMap }: any) {
  // Group all debtors by estate first, then paginate estate entries
  const allGrouped = useMemo(() => {
    const map = new Map<string, any[]>();
    filtered.forEach((d: any) => {
      if (!map.has(d.estateId)) map.set(d.estateId, []);
      map.get(d.estateId)!.push(d);
    });
    return map;
  }, [filtered]);

  const estateEntries = useMemo(() =>
    [...allGrouped.entries()].sort(([, a]: any, [, b]: any) =>
      b.reduce((s: number, d: any) => s + d.debt, 0) - a.reduce((s: number, d: any) => s + d.debt, 0)
    ),
    [allGrouped]
  );

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(estateEntries);

  return (
    <div className="space-y-3">
      {pageItems.map(([estateId, debtorsList]: any) => {
        const open = expandedEstates.has(estateId);
        const estateTotal = debtorsList.reduce((s: number, d: any) => s + d.debt, 0);
        return (
          <Card key={estateId} className="border-border bg-card">
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors" onClick={() => {
              const next = new Set(expandedEstates); open ? next.delete(estateId) : next.add(estateId); setExpandedEstates(next);
            }}>
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <Building2 className="h-4 w-4 text-destructive" />
              <span className="font-semibold text-sm">{estateMap.get(estateId)?.name ?? 'Unknown'}</span>
              <Badge variant="destructive" className="ml-auto text-xs">{debtorsList.length} · {NGN.format(estateTotal)}</Badge>
            </button>
            {open && (
              <InnerPaginatedList items={debtorsList.sort((a: any, b: any) => b.debt - a.debt)} renderItem={(d: any) => (
                <div key={d.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground w-12">{d.unique_id.toString().padStart(5, '0')}</span>
                  <span className="font-medium truncate flex-1">{d.full_name}</span>
                  <span className="text-xs text-muted-foreground">{d.street} H{d.house}</span>
                  <Badge variant="outline" className="text-[10px]">{d.debtMonths} month{d.debtMonths !== 1 ? 's' : ''}</Badge>
                  <span className="font-semibold text-destructive text-sm">{NGN.format(d.debt)}</span>
                </div>
              )} />
            )}
          </Card>
        );
      })}
      {totalPages > 1 && <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />}
    </div>
  );
}
