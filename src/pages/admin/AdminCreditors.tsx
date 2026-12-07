import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, Building2, ChevronDown, ChevronRight, Download, Search, RefreshCw } from 'lucide-react';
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

export default function AdminCreditors() {
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<any[]>([]);
  const [hns, setHns] = useState<any[]>([]);
  const [streets, setStreets] = useState<any[]>([]);
  const [estates, setEstates] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [estateFilter, setEstateFilter] = useState('all');
  const [expandedEstates, setExpandedEstates] = useState<Set<string>>(new Set());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [cRes, hRes, sRes, eRes] = await Promise.all([
      supabase.from('customers').select('id, full_name, unique_id, housing_number_id, credit_balance, advance_balance'),
      supabase.from('housing_numbers').select('id, number, street_id'),
      supabase.from('streets').select('id, name, estate_id'),
      supabase.from('estates').select('id, name'),
    ]);
    setCustomers(cRes.data ?? []);
    setHns(hRes.data ?? []);
    setStreets(sRes.data ?? []);
    setEstates(eRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-creditors')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const hnMap = useMemo(() => new Map(hns.map(h => [h.id, h])), [hns]);
  const streetMap = useMemo(() => new Map(streets.map(s => [s.id, s])), [streets]);
  const estateMap = useMemo(() => new Map(estates.map(e => [e.id, e])), [estates]);

  const creditors = useMemo(() => {
    return customers.filter(c => Number(c.credit_balance) > 0 || Number(c.advance_balance) > 0).map(c => {
      const hn = hnMap.get(c.housing_number_id);
      const st = hn ? streetMap.get(hn.street_id) : null;
      const est = st ? estateMap.get(st.estate_id) : null;
      return { ...c, house: hn?.number ?? '—', street: st?.name ?? '—', estate: est?.name ?? '—', estateId: est?.id ?? '', totalCredit: Number(c.credit_balance) + Number(c.advance_balance) };
    });
  }, [customers, hnMap, streetMap, estateMap]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return creditors.filter(c => {
      if (estateFilter !== 'all' && c.estateId !== estateFilter) return false;
      if (!q) return true;
      return c.full_name.toLowerCase().includes(q) || c.unique_id.toString().includes(q);
    });
  }, [creditors, search, estateFilter]);

  const totalCredit = useMemo(() => filtered.reduce((s, c) => s + c.totalCredit, 0), [filtered]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    filtered.forEach(c => { if (!map.has(c.estateId)) map.set(c.estateId, []); map.get(c.estateId)!.push(c); });
    return map;
  }, [filtered]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16); doc.text('Creditors Report', 14, 18);
    doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')} | Total: ${NGN.format(totalCredit)}`, 14, 25);
    autoTable(doc, {
      startY: 30, head: [['ID', 'Name', 'Estate', 'Street', 'House', 'Credit', 'Advance', 'Total']],
      body: filtered.sort((a, b) => b.totalCredit - a.totalCredit).map(c => [
        c.unique_id.toString().padStart(5, '0'), c.full_name, c.estate, c.street, c.house,
        NGN.format(c.credit_balance), NGN.format(c.advance_balance), NGN.format(c.totalCredit),
      ]),
      styles: { fontSize: 8 },
    });
    doc.save('creditors-report.pdf');
    toast.success('PDF exported');
  };


  return (
    <>
      <Seo title="Creditors | Super Admin" path="/super-admin/creditors" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Creditors</CardDescription><CardTitle className="text-3xl text-primary">{creditors.length}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Credit Balance</CardDescription><CardTitle className="text-2xl text-primary">{NGN.format(totalCredit)}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Avg Credit/Customer</CardDescription><CardTitle className="text-2xl">{creditors.length ? NGN.format(totalCredit / creditors.length) : '₦0'}</CardTitle></CardHeader></Card>
        </section>

        <Card className="border-border bg-card">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search creditor..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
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
          <p className="py-12 text-center text-muted-foreground">No creditors found</p>
        ) : (
          <PaginatedCreditorsList filtered={filtered} grouped={grouped} expandedEstates={expandedEstates} setExpandedEstates={setExpandedEstates} estateMap={estateMap} />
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

function PaginatedCreditorsList({ filtered, grouped, expandedEstates, setExpandedEstates, estateMap }: any) {
  // Group all creditors by estate, then paginate estate entries
  const allGrouped = useMemo(() => {
    const map = new Map<string, any[]>();
    filtered.forEach((c: any) => {
      if (!map.has(c.estateId)) map.set(c.estateId, []);
      map.get(c.estateId)!.push(c);
    });
    return map;
  }, [filtered]);

  const estateEntries = useMemo(() => [...allGrouped.entries()], [allGrouped]);
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(estateEntries);

  return (
    <div className="space-y-3">
      {pageItems.map(([estateId, creditorsList]: any) => {
        const open = expandedEstates.has(estateId);
        const estateTotal = creditorsList.reduce((s: number, c: any) => s + c.totalCredit, 0);
        return (
          <Card key={estateId} className="border-border bg-card">
            <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors" onClick={() => {
              const next = new Set(expandedEstates); open ? next.delete(estateId) : next.add(estateId); setExpandedEstates(next);
            }}>
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <Building2 className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm">{estateMap.get(estateId)?.name ?? 'Unknown'}</span>
              <Badge variant="default" className="ml-auto text-xs">{creditorsList.length} · {NGN.format(estateTotal)}</Badge>
            </button>
            {open && (
              <InnerPaginatedList items={creditorsList.sort((a: any, b: any) => b.totalCredit - a.totalCredit)} renderItem={(c: any) => (
                <div key={c.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground w-12">{c.unique_id.toString().padStart(5, '0')}</span>
                  <span className="font-medium truncate flex-1">{c.full_name}</span>
                  <span className="text-xs text-muted-foreground">{c.street} H{c.house}</span>
                  <span className="text-[10px] text-muted-foreground">Credit: {NGN.format(c.credit_balance)}</span>
                  <span className="text-[10px] text-muted-foreground">Adv: {NGN.format(c.advance_balance)}</span>
                  <span className="font-semibold text-primary text-sm">{NGN.format(c.totalCredit)}</span>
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
