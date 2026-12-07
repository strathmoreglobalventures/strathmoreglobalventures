import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, MapPin, Home, ChevronDown, ChevronRight, Users, RefreshCw, Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';

export default function AdminEstates() {
  const [loading, setLoading] = useState(true);
  const [estates, setEstates] = useState<any[]>([]);
  const [streets, setStreets] = useState<any[]>([]);
  const [hns, setHns] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [expandedStreets, setExpandedStreets] = useState<Set<string>>(new Set());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [eRes, sRes, hRes, cRes] = await Promise.all([
      supabase.from('estates').select('*').order('name'),
      supabase.from('streets').select('*').order('name'),
      supabase.from('housing_numbers').select('*'),
      supabase.from('customers').select('id, full_name, unique_id, housing_number_id'),
    ]);
    setEstates(eRes.data ?? []);
    setStreets(sRes.data ?? []);
    setHns(hRes.data ?? []);
    setCustomers(cRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('rt-estates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estates' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'streets' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'housing_numbers' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const streetsByEstate = useMemo(() => {
    const map = new Map<string, any[]>();
    streets.forEach(s => {
      if (!map.has(s.estate_id)) map.set(s.estate_id, []);
      map.get(s.estate_id)!.push(s);
    });
    return map;
  }, [streets]);

  const hnsByStreet = useMemo(() => {
    const map = new Map<string, any[]>();
    hns.forEach(h => {
      if (!map.has(h.street_id)) map.set(h.street_id, []);
      map.get(h.street_id)!.push(h);
    });
    return map;
  }, [hns]);

  const customersByHn = useMemo(() => {
    const map = new Map<string, any[]>();
    customers.forEach(c => {
      if (!map.has(c.housing_number_id)) map.set(c.housing_number_id, []);
      map.get(c.housing_number_id)!.push(c);
    });
    return map;
  }, [customers]);

  return (
    <>
      <Seo title="Estates & Streets | Super Admin" path="/super-admin/estates" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-3">
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Estates</CardDescription><CardTitle className="text-3xl">{estates.length}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Streets</CardDescription><CardTitle className="text-3xl">{streets.length}</CardTitle></CardHeader></Card>
          <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Housing Units</CardDescription><CardTitle className="text-3xl">{hns.length}</CardTitle></CardHeader></Card>
        </section>

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Estate hierarchy</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => {
              const doc = new jsPDF();
              doc.setFontSize(16); doc.text('Estates & Streets Report', 14, 18);
              doc.setFontSize(9); doc.text(`Generated: ${format(new Date(), 'PPpp')} | ${estates.length} estates, ${streets.length} streets, ${hns.length} units`, 14, 25);
              const rows: string[][] = [];
              estates.forEach(e => {
                const eStreets = streets.filter(s => s.estate_id === e.id);
                eStreets.forEach(s => {
                  const sHns = hns.filter(h => h.street_id === s.id);
                  const custCount = sHns.reduce((n, h) => n + (customers.filter(c => c.housing_number_id === h.id).length), 0);
                  rows.push([e.name, s.name, sHns.length.toString(), custCount.toString()]);
                });
              });
              autoTable(doc, { startY: 30, head: [['Estate', 'Street', 'Units', 'Customers']], body: rows, styles: { fontSize: 8 } });
              doc.save('estates-report.pdf');
              toast.success('PDF exported');
            }}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
            <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
        ) : (
          <div className="space-y-3">
            {estates.map(estate => {
              const estateStreets = streetsByEstate.get(estate.id) ?? [];
              const totalHn = estateStreets.reduce((s, st) => s + (hnsByStreet.get(st.id)?.length ?? 0), 0);
              const totalCust = estateStreets.reduce((s, st) => {
                const stHns = hnsByStreet.get(st.id) ?? [];
                return s + stHns.reduce((ss, h) => ss + (customersByHn.get(h.id)?.length ?? 0), 0);
              }, 0);
              const open = expanded.has(estate.id);
              return (
                <Card key={estate.id} className="border-border bg-card">
                  <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors" onClick={() => {
                    const next = new Set(expanded); open ? next.delete(estate.id) : next.add(estate.id); setExpanded(next);
                  }}>
                    {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <Building2 className="h-4 w-4 text-primary" />
                    <span className="font-semibold text-sm">{estate.name}</span>
                    <div className="ml-auto flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]"><MapPin className="mr-1 h-3 w-3" />{estateStreets.length}</Badge>
                      <Badge variant="outline" className="text-[10px]"><Home className="mr-1 h-3 w-3" />{totalHn}</Badge>
                      <Badge variant="secondary" className="text-[10px]"><Users className="mr-1 h-3 w-3" />{totalCust}</Badge>
                    </div>
                  </button>
                  {open && (
                    <div className="px-4 pb-3 space-y-2">
                      {estateStreets.map(street => {
                        const stHns = hnsByStreet.get(street.id) ?? [];
                        const stOpen = expandedStreets.has(street.id);
                        return (
                          <div key={street.id} className="ml-4">
                            <button className="flex w-full items-center gap-2 py-2 text-left hover:text-primary transition-colors" onClick={() => {
                              const next = new Set(expandedStreets); stOpen ? next.delete(street.id) : next.add(street.id); setExpandedStreets(next);
                            }}>
                              {stOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              <MapPin className="h-3.5 w-3.5 text-secondary" />
                              <span className="text-sm font-medium">{street.name}</span>
                              <Badge variant="outline" className="ml-auto text-[10px]">{stHns.length} units</Badge>
                            </button>
                            {stOpen && (
                              <div className="ml-6 mt-1 space-y-1">
                                {stHns.sort((a: any, b: any) => a.number.localeCompare(b.number)).map((hn: any) => {
                                  const custs = customersByHn.get(hn.id) ?? [];
                                  return (
                                    <div key={hn.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
                                      <Home className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                      <span className="font-mono">{hn.number}</span>
                                      <span className="text-muted-foreground">{hn.housing_type} / {hn.housing_subtype}</span>
                                      <div className="ml-auto flex items-center gap-1">
                                        {custs.length > 0 ? custs.map((c: any) => (
                                          <Badge key={c.id} variant="secondary" className="text-[10px]">{c.full_name}</Badge>
                                        )) : <span className="text-muted-foreground">Vacant</span>}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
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
        )}
      </div>
    </>
  );
}
