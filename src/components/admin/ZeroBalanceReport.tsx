import { csvCell } from "@/lib/csv";
import { useState, useEffect, useMemo } from 'react';
import { format, startOfMonth } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { ShieldCheck, Download, Search, Users } from 'lucide-react';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';

interface ZeroBalanceCustomer {
  id: string;
  unique_id: number;
  full_name: string;
  mobile_number: string | null;
  credit_balance: number;
  housing_number: string;
  street_name: string;
  estate_name: string;
}

const ZeroBalanceReport = () => {
  const [customers, setCustomers] = useState<ZeroBalanceCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  const currentMonthLabel = format(new Date(), 'MMMM yyyy');
  const currentMonth = format(startOfMonth(new Date()), 'yyyy-MM-dd');

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      // Get all unpaid bills
      const { data: unpaidBills } = await supabase
        .from('customer_bills')
        .select('customer_id')
        .neq('status', 'paid');

      const debtorIds = new Set((unpaidBills || []).map(b => b.customer_id));

      const { data: allCustomers, error } = await supabase
        .from('customers')
        .select(`
          id, unique_id, full_name, mobile_number, credit_balance,
          housing_numbers!customers_housing_number_id_fkey (
            number,
            streets!housing_numbers_street_id_fkey (
              name,
              estates!streets_estate_id_fkey (name)
            )
          )
        `);

      if (error) throw error;

      const result: ZeroBalanceCustomer[] = (allCustomers || [])
        .filter(c => !debtorIds.has(c.id))
        .map(c => {
          const h = c.housing_numbers as any;
          return {
            id: c.id,
            unique_id: c.unique_id,
            full_name: c.full_name,
            mobile_number: c.mobile_number,
            credit_balance: Number(c.credit_balance || 0),
            housing_number: h?.number || 'N/A',
            street_name: h?.streets?.name || 'N/A',
            estate_name: h?.streets?.estates?.name || 'N/A',
          };
        })
        .sort((a, b) => a.estate_name.localeCompare(b.estate_name) || a.street_name.localeCompare(b.street_name) || a.unique_id - b.unique_id);

      setCustomers(result);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load zero-balance report');
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return customers;
    const t = searchTerm.toLowerCase();
    return customers.filter(c =>
      c.full_name.toLowerCase().includes(t) ||
      c.unique_id.toString().includes(t) ||
      c.estate_name.toLowerCase().includes(t) ||
      c.street_name.toLowerCase().includes(t)
    );
  }, [customers, searchTerm]);

  const pagination = usePagination(filtered, 5);

  const grouped = useMemo(() => {
    const g: Record<string, Record<string, ZeroBalanceCustomer[]>> = {};
    for (const c of pagination.pageItems) {
      if (!g[c.estate_name]) g[c.estate_name] = {};
      if (!g[c.estate_name][c.street_name]) g[c.estate_name][c.street_name] = [];
      g[c.estate_name][c.street_name].push(c);
    }
    return g;
  }, [pagination.pageItems]);

  const handleDownloadCSV = () => {
    const headers = ['S/N', 'Customer ID', 'Full Name', 'Estate', 'Street', 'House No', 'Phone', 'Credit Balance (₦)'];
    let sn = 0;
    const rows: (string | number)[][] = [];
    for (const estate of Object.keys(grouped).sort()) {
      for (const street of Object.keys(grouped[estate]).sort()) {
        for (const c of grouped[estate][street]) {
          sn++;
          rows.push([sn, c.unique_id, c.full_name, estate, street, c.housing_number, c.mobile_number || '', c.credit_balance]);
        }
      }
    }
    const csv = [headers, ...rows].map(r => r.map(v => csvCell(v)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zero-balance-customers-${format(new Date(), 'yyyy-MM')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV downloaded');
  };

  if (loading) {
    return (
      <Card className="glass border-border/50">
        <CardHeader><Skeleton className="h-5 w-48" /></CardHeader>
        <CardContent><div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div></CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              Zero Balance Customers
            </CardTitle>
            <CardDescription className="mt-1">
              {customers.length} customer{customers.length !== 1 ? 's' : ''} with no outstanding balance
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input type="text" placeholder="Search..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-8 pr-3 w-[180px] text-sm rounded-md border border-border/50 bg-muted/30 focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handleDownloadCSV} disabled={filtered.length === 0}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>{searchTerm ? 'No customers match your search' : 'No zero-balance customers found'}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.keys(grouped).sort().map(estate => (
              <div key={estate} className="rounded-xl border border-border/50 overflow-hidden">
                <div className="px-4 py-2.5 bg-emerald-500/10 border-b border-border/30">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    🏘️ {estate} estate
                    <Badge variant="secondary" className="text-xs font-normal">
                      {Object.values(grouped[estate]).reduce((s, arr) => s + arr.length, 0)} customers
                    </Badge>
                  </h3>
                </div>
                {Object.keys(grouped[estate]).sort().map(street => {
                  const sc = grouped[estate][street];
                  return (
                    <div key={street}>
                      <div className="px-4 py-1.5 bg-muted/30 border-b border-border/20">
                        <p className="text-xs font-medium text-muted-foreground">📍 {street} — {sc.length} customer{sc.length !== 1 ? 's' : ''}</p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <tbody>
                            {sc.map(c => (
                              <tr key={c.id} className="border-b border-border/20 hover:bg-muted/20 transition-colors">
                                <td className="py-1.5 px-3 w-[70px]"><Badge variant="outline" className="font-mono text-xs">{c.unique_id}</Badge></td>
                                <td className="py-1.5 px-3 font-medium">{c.full_name}</td>
                                <td className="py-1.5 px-3 text-muted-foreground text-xs w-[80px]">No. {c.housing_number}</td>
                                <td className="py-1.5 px-3 text-xs hidden md:table-cell w-[110px]">{c.mobile_number || '-'}</td>
                                <td className="py-1.5 px-3 text-right w-[100px]">
                                  {c.credit_balance > 0 ? (
                                    <Badge className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs">+₦{c.credit_balance.toLocaleString()}</Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-xs">₦0</Badge>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <TablePagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          onPage={pagination.setPage}
          hasNext={pagination.hasNext}
          hasPrev={pagination.hasPrev}
        />
      </CardContent>
    </Card>
  );
};

export default ZeroBalanceReport;
