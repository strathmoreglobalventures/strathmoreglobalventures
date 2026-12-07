import { csvCell } from "@/lib/csv";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Search, Users, Download, ChevronDown, ChevronRight, Building2, MapPin, Home,
  CheckCircle, XCircle, RefreshCw,
} from 'lucide-react';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';
import BulkQRDownload from '@/components/admin/BulkQRDownload';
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
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });

interface Customer {
  id: string; full_name: string; unique_id: number; email: string | null;
  mobile_number: string | null; whatsapp_number: string | null; housing_number_id: string;
  identity_verified_at: string | null; password_set_at: string | null;
  credit_balance: number; advance_balance: number; created_at: string;
  paystack_dva_account_number: string | null; paystack_dva_bank_name: string | null;
  title: string | null; business_name: string | null;
}

interface HN { id: string; number: string; street_id: string; housing_type: string; housing_subtype: string; }
interface Street { id: string; name: string; estate_id: string; }
interface Estate { id: string; name: string; }
interface Bill { customer_id: string; amount: number; paid_amount: number; billing_month: string; status: string; }

export default function AdminCustomers() {
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [hns, setHns] = useState<HN[]>([]);
  const [streets, setStreets] = useState<Street[]>([]);
  const [estates, setEstates] = useState<Estate[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [search, setSearch] = useState('');
  const [estateFilter, setEstateFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [expandedEstates, setExpandedEstates] = useState<Set<string>>(new Set());
  const [expandedStreets, setExpandedStreets] = useState<Set<string>>(new Set());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [cRes, hRes, sRes, eRes, bRes] = await Promise.all([
      supabase.from('customers').select('*'),
      supabase.from('housing_numbers').select('id, number, street_id, housing_type, housing_subtype'),
      supabase.from('streets').select('id, name, estate_id'),
      supabase.from('estates').select('id, name'),
      supabase.from('customer_bills').select('customer_id, amount, paid_amount, billing_month, status'),
    ]);
    setCustomers(cRes.data ?? []);
    setHns(hRes.data ?? []);
    setStreets(sRes.data ?? []);
    setEstates(eRes.data ?? []);
    setBills(bRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-customers')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customer_bills' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const hnMap = useMemo(() => new Map(hns.map(h => [h.id, h])), [hns]);
  const streetMap = useMemo(() => new Map(streets.map(s => [s.id, s])), [streets]);
  const estateMap = useMemo(() => new Map(estates.map(e => [e.id, e])), [estates]);

  const getAddress = (c: Customer) => {
    const hn = hnMap.get(c.housing_number_id);
    if (!hn) return { house: '—', street: '—', estate: '—', streetId: '', estateId: '' };
    const st = streetMap.get(hn.street_id);
    const est = st ? estateMap.get(st.estate_id) : null;
    return { house: hn.number, street: st?.name ?? '—', estate: est?.name ?? '—', streetId: st?.id ?? '', estateId: est?.id ?? '' };
  };

  const isActive = (c: Customer) => !!(c.identity_verified_at && c.password_set_at);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return customers.filter(c => {
      const addr = getAddress(c);
      if (estateFilter !== 'all' && addr.estateId !== estateFilter) return false;
      if (statusFilter === 'active' && !isActive(c)) return false;
      if (statusFilter === 'inactive' && isActive(c)) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.unique_id.toString().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.mobile_number && c.mobile_number.includes(q)) ||
        addr.house.toLowerCase().includes(q) ||
        addr.street.toLowerCase().includes(q)
      );
    });
  }, [customers, search, estateFilter, statusFilter, hns, streets, estates]);

  const customerDebt = useMemo(() => {
    const map = new Map<string, number>();
    bills.forEach(b => {
      const debt = Math.max(Number(b.amount) - Number(b.paid_amount), 0);
      map.set(b.customer_id, (map.get(b.customer_id) ?? 0) + debt);
    });
    return map;
  }, [bills]);

  // Group by estate > street
  const grouped = useMemo(() => {
    const result = new Map<string, Map<string, Customer[]>>();
    filtered.forEach(c => {
      const addr = getAddress(c);
      if (!result.has(addr.estateId)) result.set(addr.estateId, new Map());
      const estateGroup = result.get(addr.estateId)!;
      if (!estateGroup.has(addr.streetId)) estateGroup.set(addr.streetId, []);
      estateGroup.get(addr.streetId)!.push(c);
    });
    return result;
  }, [filtered]);

  const stats = useMemo(() => ({
    total: customers.length,
    active: customers.filter(isActive).length,
    withDebt: [...customerDebt.entries()].filter(([, d]) => d > 0).length,
  }), [customers, customerDebt]);

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Customer Report', 14, 18);
    doc.setFontSize(9);
    doc.text(`Generated: ${format(new Date(), 'PPpp')}`, 14, 25);
    autoTable(doc, {
      startY: 30,
      head: [['ID', 'Name', 'Estate', 'Street', 'House', 'Status', 'Debt']],
      body: filtered.map(c => {
        const addr = getAddress(c);
        return [
          c.unique_id.toString().padStart(5, '0'), c.full_name, addr.estate, addr.street, addr.house,
          isActive(c) ? 'Active' : 'Inactive', NGN.format(customerDebt.get(c.id) ?? 0),
        ];
      }),
      styles: { fontSize: 8 },
    });
    doc.save('customers-report.pdf');
    toast.success('PDF exported');
  };

  const exportCSV = () => {
    const rows = [['ID', 'Name', 'Email', 'Phone', 'Estate', 'Street', 'House', 'Status', 'Debt'].join(',')];
    filtered.forEach(c => {
      const addr = getAddress(c);
      rows.push([
        c.unique_id.toString().padStart(5, '0'), c.full_name, c.email ?? '', c.mobile_number ?? '',
        addr.estate, addr.street, addr.house, isActive(c) ? 'Active' : 'Inactive',
        (customerDebt.get(c.id) ?? 0).toString(),
      ].map(csvCell).join(','));
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'customers.csv'; a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  return (
    <>
      <Seo title="Customers | Super Admin" path="/super-admin/customers" noindex />
      <div className="space-y-6">
        {/* Stats */}
        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="border-border bg-card">
            <CardHeader className="pb-2"><CardDescription>Total</CardDescription><CardTitle className="text-3xl">{stats.total}</CardTitle></CardHeader>
          </Card>
          <Card className="border-border bg-card">
            <CardHeader className="pb-2"><CardDescription>Active (Onboarded)</CardDescription><CardTitle className="text-3xl text-primary">{stats.active}</CardTitle></CardHeader>
          </Card>
          <Card className="border-border bg-card">
            <CardHeader className="pb-2"><CardDescription>With Outstanding Debt</CardDescription><CardTitle className="text-3xl text-destructive">{stats.withDebt}</CardTitle></CardHeader>
          </Card>
        </section>

        {/* Filters */}
        <Card className="border-border bg-card">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search name, ID, email, phone..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
              </div>
              <Select value={estateFilter} onValueChange={setEstateFilter}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="All Estates" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={v => setStatusFilter(v as any)}>
                <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={exportPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
              <Button variant="outline" size="sm" onClick={exportCSV}><Download className="mr-1 h-3.5 w-3.5" /> CSV</Button>
              <BulkQRDownload customers={filtered.map(c => {
                const h = hns.find(hn => hn.id === c.housing_number_id);
                const s = h ? streets.find(st => st.id === h.street_id) : null;
                const e = s ? estates.find(es => es.id === s.estate_id) : null;
                const address = h ? `No ${h.number}${s ? `, ${s.name} street` : ''}${e ? `, ${e.name} estate` : ''}` : null;
                return { id: c.id, unique_id: c.unique_id, full_name: c.full_name, address };
              })} label={`Bulk QR (${filtered.length})`} />
              <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
            </div>
          </CardContent>
        </Card>

        {/* Results */}
        <p className="text-sm text-muted-foreground">{filtered.length} customer{filtered.length !== 1 ? 's' : ''} found</p>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">No customers match your filters</p>
        ) : (
          <PaginatedCustomersList
            filtered={filtered}
            getAddress={getAddress}
            expandedEstates={expandedEstates}
            setExpandedEstates={setExpandedEstates}
            expandedStreets={expandedStreets}
            setExpandedStreets={setExpandedStreets}
            estateMap={estateMap}
            streetMap={streetMap}
            hnMap={hnMap}
            customerDebt={customerDebt}
            isActive={isActive}
            setSelected={setSelected}
          />
        )}

        {/* Detail Sheet */}
        <Sheet open={!!selected} onOpenChange={open => !open && setSelected(null)}>
          <SheetContent className="w-full sm:max-w-md overflow-y-auto">
            <SheetHeader>
              <SheetTitle>{selected?.full_name}</SheetTitle>
              <SheetDescription>ID: {selected?.unique_id.toString().padStart(5, '0')}</SheetDescription>
            </SheetHeader>
            {selected && (() => {
              const addr = getAddress(selected);
              const debt = customerDebt.get(selected.id) ?? 0;
              const custBills = bills.filter(b => b.customer_id === selected.id);
              return (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-muted-foreground text-xs">Status</p><Badge variant={isActive(selected) ? 'default' : 'secondary'}>{isActive(selected) ? 'Active' : 'Inactive'}</Badge></div>
                    <div><p className="text-muted-foreground text-xs">Title</p><p>{selected.title || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Email</p><p className="truncate">{selected.email || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Phone</p><p>{selected.mobile_number || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">WhatsApp</p><p>{selected.whatsapp_number || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Business</p><p>{selected.business_name || '—'}</p></div>
                  </div>
                  <Separator />
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-muted-foreground text-xs">Estate</p><p>{addr.estate}</p></div>
                    <div><p className="text-muted-foreground text-xs">Street</p><p>{addr.street}</p></div>
                    <div><p className="text-muted-foreground text-xs">House</p><p>{addr.house}</p></div>
                    <div><p className="text-muted-foreground text-xs">Housing</p><p>{hnMap.get(selected.housing_number_id)?.housing_type ?? '—'} / {hnMap.get(selected.housing_number_id)?.housing_subtype ?? '—'}</p></div>
                  </div>
                  <Separator />
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-muted-foreground text-xs">Outstanding Debt</p><p className={debt > 0 ? 'text-destructive font-semibold' : ''}>{NGN.format(debt)}</p></div>
                    <div><p className="text-muted-foreground text-xs">Credit Balance</p><p>{NGN.format(selected.credit_balance)}</p></div>
                    <div><p className="text-muted-foreground text-xs">Advance Balance</p><p>{NGN.format(selected.advance_balance)}</p></div>
                    <div><p className="text-muted-foreground text-xs">DVA</p><p className="text-xs">{selected.paystack_dva_account_number ? `${selected.paystack_dva_bank_name} - ${selected.paystack_dva_account_number}` : '—'}</p></div>
                  </div>
                  <Separator />
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Recent Bills ({custBills.length})</p>
                    {custBills.length === 0 ? <p className="text-xs text-muted-foreground">No bills</p> : (
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {custBills.sort((a, b) => b.billing_month.localeCompare(a.billing_month)).slice(0, 12).map((b, i) => (
                          <div key={i} className="flex items-center justify-between rounded border border-border px-2 py-1.5 text-xs">
                            <span>{format(new Date(b.billing_month), 'MMM yyyy')}</span>
                            <Badge variant={b.status === 'paid' ? 'default' : 'destructive'} className="text-[10px]">{b.status}</Badge>
                            <span>{NGN.format(Number(b.amount))}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Joined: {format(new Date(selected.created_at), 'PPp')}</p>
                </div>
              );
            })()}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

function PaginatedCustomersList({ filtered, getAddress, expandedEstates, setExpandedEstates, expandedStreets, setExpandedStreets, estateMap, streetMap, hnMap, customerDebt, isActive, setSelected }: any) {
  // Group all filtered customers by estate first
  const allGrouped = useMemo(() => {
    const result = new Map<string, Map<string, any[]>>();
    filtered.forEach((c: any) => {
      const addr = getAddress(c);
      if (!result.has(addr.estateId)) result.set(addr.estateId, new Map());
      const eg = result.get(addr.estateId)!;
      if (!eg.has(addr.streetId)) eg.set(addr.streetId, []);
      eg.get(addr.streetId)!.push(c);
    });
    return result;
  }, [filtered, getAddress]);

  // Paginate estate groups (not individual customers)
  const estateEntries = useMemo(() =>
    [...allGrouped.entries()].sort(([a], [b]) => (estateMap.get(a)?.name ?? '').localeCompare(estateMap.get(b)?.name ?? '')),
    [allGrouped, estateMap]
  );
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(estateEntries);

  return (
    <>
      <div className="space-y-3">
        {pageItems.map(([estateId, streetGroup]: any) => {
          const estate = estateMap.get(estateId);
          const estateOpen = expandedEstates.has(estateId);
          const estateCount = [...streetGroup.values()].reduce((s: number, arr: any[]) => s + arr.length, 0);
          return (
            <Card key={estateId} className="border-border bg-card">
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors" onClick={() => {
                const next = new Set(expandedEstates);
                estateOpen ? next.delete(estateId) : next.add(estateId);
                setExpandedEstates(next);
              }}>
                {estateOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <Building2 className="h-4 w-4 text-primary" />
                <span className="font-semibold text-sm">{estate?.name ?? 'Unknown Estate'}</span>
                <Badge variant="secondary" className="ml-auto text-xs">{estateCount}</Badge>
              </button>
              {estateOpen && (
                <div className="px-4 pb-3 space-y-2">
                  {[...streetGroup.entries()].sort(([a]: any, [b]: any) => (streetMap.get(a)?.name ?? '').localeCompare(streetMap.get(b)?.name ?? '')).map(([streetId, custs]: any) => {
                    const street = streetMap.get(streetId);
                    const streetOpen = expandedStreets.has(streetId);
                    return (
                      <div key={streetId} className="ml-4">
                        <button className="flex w-full items-center gap-2 py-2 text-left hover:text-primary transition-colors" onClick={() => {
                          const next = new Set(expandedStreets);
                          streetOpen ? next.delete(streetId) : next.add(streetId);
                          setExpandedStreets(next);
                        }}>
                          {streetOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          <MapPin className="h-3.5 w-3.5 text-secondary" />
                          <span className="text-sm font-medium">{street?.name ?? 'Unknown Street'}</span>
                          <Badge variant="outline" className="ml-auto text-[10px]">{custs.length}</Badge>
                        </button>
                        {streetOpen && (
                          <InnerPaginatedCustomers items={custs.sort((a: any, b: any) => a.unique_id - b.unique_id)} hnMap={hnMap} customerDebt={customerDebt} isActive={isActive} setSelected={setSelected} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </div>
      {totalPages > 1 && <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />}
    </>
  );
}

function InnerPaginatedCustomers({ items, hnMap, customerDebt, isActive, setSelected }: any) {
  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(items);
  return (
    <div className="ml-6 mt-1 space-y-1">
      {pageItems.map((c: any) => {
        const hn = hnMap.get(c.housing_number_id);
        const debt = customerDebt.get(c.id) ?? 0;
        return (
          <button key={c.id} onClick={() => setSelected(c)}
            className="flex w-full items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-left hover:bg-muted/40 transition-colors">
            <Home className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs font-mono text-muted-foreground w-12">{c.unique_id.toString().padStart(5, '0')}</span>
            <span className="text-sm font-medium truncate flex-1">{c.full_name}</span>
            <span className="text-xs text-muted-foreground">H{hn?.number ?? '?'}</span>
            {isActive(c) ? (
              <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" />
            ) : (
              <XCircle className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
            {debt > 0 && <Badge variant="destructive" className="text-[10px] px-1.5">{NGN.format(debt)}</Badge>}
          </button>
        );
      })}
      {totalPages > 1 && <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />}
    </div>
  );
}
