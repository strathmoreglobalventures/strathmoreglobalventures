import { csvCell } from "@/lib/csv";
import { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Wallet, Download, Search, Users, CalendarDays } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { usePagination } from '@/hooks/usePagination';

interface AdvanceCreditor {
  id: string;
  unique_id: number;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  advance_balance: number;
  credit_balance: number;
  advance_months_covered: string[];
  housing_number: string;
  street_name: string;
  estate_name: string;
}

const AdvancePaymentCreditors = () => {
  const [creditors, setCreditors] = useState<AdvanceCreditor[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      const { data, error } = await supabase
        .from('customers')
        .select(`
          id, unique_id, full_name, email, mobile_number, whatsapp_number, advance_balance, credit_balance, advance_months_covered,
          housing_numbers!customers_housing_number_id_fkey (
            number,
            streets!housing_numbers_street_id_fkey (
              name,
              estates!streets_estate_id_fkey (name)
            )
          )
        `)
        .or('advance_balance.gt.0,credit_balance.gt.0');

      if (error) throw error;

      const result: AdvanceCreditor[] = (data || []).map(c => {
        const h = c.housing_numbers as any;
        const months = Array.isArray(c.advance_months_covered) ? c.advance_months_covered as string[] : [];
        return {
          id: c.id,
          unique_id: c.unique_id,
          full_name: c.full_name,
          email: c.email,
          mobile_number: c.mobile_number,
          whatsapp_number: c.whatsapp_number,
          advance_balance: Number(c.advance_balance || 0),
          credit_balance: Number((c as any).credit_balance || 0),
          advance_months_covered: months,
          housing_number: h?.number || 'N/A',
          street_name: h?.streets?.name || 'N/A',
          estate_name: h?.streets?.estates?.name || 'N/A',
        };
      }).sort((a, b) => (b.advance_balance + b.credit_balance) - (a.advance_balance + a.credit_balance));

      setCreditors(result);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load advance payment creditors');
    } finally {
      setLoading(false);
    }
  };


  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return creditors;
    const t = searchTerm.toLowerCase();
    return creditors.filter(c =>
      c.full_name.toLowerCase().includes(t) ||
      c.unique_id.toString().includes(t) ||
      c.estate_name.toLowerCase().includes(t)
    );
  }, [creditors, searchTerm]);

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(filtered);

  const totalAdvance = filtered.reduce((s, c) => s + c.advance_balance, 0);
  const totalCredit = filtered.reduce((s, c) => s + c.credit_balance, 0);
  const grandTotal = totalAdvance + totalCredit;

  const formatMonth = (m: string) => {
    try {
      const d = new Date(m + '-01');
      return format(d, 'MMM yyyy');
    } catch {
      return m;
    }
  };

  const handleDownloadCSV = () => {
    const headers = ['S/N', 'Customer ID', 'Full Name', 'Estate', 'Street', 'House No', 'Phone', 'Advance Balance (₦)', 'Credit Balance (₦)', 'Months Covered'];
    const rows = filtered.map((c, i) => [
      i + 1, c.unique_id, c.full_name, c.estate_name, c.street_name,
      c.housing_number, c.mobile_number || '', c.advance_balance, c.credit_balance,
      c.advance_months_covered.map(formatMonth).join('; ')
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => csvCell(v)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `advance-credit-customers-${format(new Date(), 'yyyy-MM')}.csv`;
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
              <Wallet className="h-5 w-5 text-blue-500" />
              Advance & Credit Balance Customers
            </CardTitle>
            <CardDescription className="mt-1">
              {creditors.length} customer{creditors.length !== 1 ? 's' : ''} • Advance: ₦{totalAdvance.toLocaleString()} • Credit: ₦{totalCredit.toLocaleString()}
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
            <p>{searchTerm ? 'No customers match your search' : 'No customers with advance or credit balances'}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pageItems.map((c) => (
              <div key={c.id} className="rounded-xl border border-border/50 p-4 hover:bg-muted/20 transition-colors">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="font-mono text-xs">{c.unique_id}</Badge>
                      <span className="font-semibold text-sm">{c.full_name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {c.estate_name} • {c.street_name} • No. {c.housing_number}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {c.mobile_number && <span>{c.mobile_number}</span>}
                      {c.whatsapp_number && <span> • {c.whatsapp_number}</span>}
                      {c.email && <span> • {c.email}</span>}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex flex-col gap-1 items-end">
                    {c.advance_balance > 0 && (
                      <Badge className="bg-blue-500/20 text-blue-700 dark:text-blue-400 font-bold text-xs">
                        Advance ₦{c.advance_balance.toLocaleString()}
                      </Badge>
                    )}
                    {c.credit_balance > 0 && (
                      <Badge className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-xs">
                        Credit ₦{c.credit_balance.toLocaleString()}
                      </Badge>
                    )}
                  </div>
                </div>
                {c.advance_months_covered.length > 0 && (
                  <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                    <CalendarDays className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-xs text-muted-foreground">Months covered:</span>
                    {c.advance_months_covered.map((m, i) => (
                      <Badge key={i} variant="secondary" className="text-xs py-0 px-1.5">
                        {formatMonth(m)}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {totalPages > 1 && (
              <TablePagination
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                startIndex={startIndex}
                endIndex={endIndex}
                onPage={setPage}
                hasNext={hasNext}
                hasPrev={hasPrev}
              />
            )}
            <div className="flex justify-between items-center pt-2 border-t-2 border-border/50 font-bold text-sm">
              <span>Total Customers: {filtered.length}</span>
              <span className="text-blue-600 dark:text-blue-400">Combined Balance: ₦{grandTotal.toLocaleString()}</span>
            </div>
          </div>
        )}

      </CardContent>
    </Card>
  );
};

export default AdvancePaymentCreditors;
