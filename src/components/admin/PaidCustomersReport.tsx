import { escapeHtml } from '@/lib/escapeHtml';
import { csvCell } from "@/lib/csv";
import { useState, useEffect, useMemo, useCallback } from 'react';
import { format, startOfMonth, subMonths, addMonths } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Download,
  Printer,
  Users,
  Search,
  FileText,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface PaidCustomer {
  id: string;
  unique_id: number;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  bill_amount: number;
  paid_amount: number;
  billing_month: string;
  housing_number: string;
  street_name: string;
  estate_name: string;
}

interface GroupedData {
  [estate: string]: {
    [street: string]: PaidCustomer[];
  };
}

const PaidCustomersReport = () => {
  const [paidCustomers, setPaidCustomers] = useState<PaidCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => startOfMonth(new Date()));

  const selectedMonth = format(selectedDate, 'yyyy-MM-dd');
  const selectedMonthLabel = format(selectedDate, 'MMMM yyyy');

  const goToPrevMonth = () => setSelectedDate(prev => subMonths(prev, 1));
  const goToNextMonth = () => setSelectedDate(prev => addMonths(prev, 1));
  const isCurrentMonth = format(selectedDate, 'yyyy-MM') === format(new Date(), 'yyyy-MM');

  useEffect(() => {
    fetchPaidCustomers();
  }, [selectedMonth]);

  const fetchPaidCustomers = async () => {
    try {
      const { data: bills, error: billsError } = await supabase
        .from('customer_bills')
        .select('customer_id, amount, paid_amount, billing_month')
        .eq('billing_month', selectedMonth)
        .eq('status', 'paid');

      if (billsError) throw billsError;
      if (!bills || bills.length === 0) {
        setPaidCustomers([]);
        setLoading(false);
        return;
      }

      const customerIds = bills.map(b => b.customer_id);

      const { data: customers, error: custError } = await supabase
        .from('customers')
        .select(`
          id, unique_id, full_name, email, mobile_number, housing_number_id,
          housing_numbers!customers_housing_number_id_fkey (
            number,
            streets!housing_numbers_street_id_fkey (
              name,
              estates!streets_estate_id_fkey (name)
            )
          )
        `)
        .in('id', customerIds);

      if (custError) throw custError;

      const result: PaidCustomer[] = (customers || []).map(c => {
        const bill = bills.find(b => b.customer_id === c.id);
        const housing = c.housing_numbers as any;
        return {
          id: c.id,
          unique_id: c.unique_id,
          full_name: c.full_name,
          email: c.email,
          mobile_number: c.mobile_number,
          bill_amount: Number(bill?.amount || 0),
          paid_amount: Number(bill?.paid_amount || 0),
          billing_month: selectedMonth,
          housing_number: housing?.number || 'N/A',
          street_name: housing?.streets?.name || 'N/A',
          estate_name: housing?.streets?.estates?.name || 'N/A',
        };
      });

      result.sort((a, b) => {
        const estCmp = a.estate_name.localeCompare(b.estate_name);
        if (estCmp !== 0) return estCmp;
        const stCmp = a.street_name.localeCompare(b.street_name);
        if (stCmp !== 0) return stCmp;
        return a.unique_id - b.unique_id;
      });
      setPaidCustomers(result);
    } catch (error) {
      console.error('Error fetching paid customers:', error);
      toast.error('Failed to load paid customers');
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return paidCustomers;
    const term = searchTerm.toLowerCase();
    return paidCustomers.filter(c =>
      c.full_name.toLowerCase().includes(term) ||
      c.unique_id.toString().includes(term) ||
      c.estate_name.toLowerCase().includes(term) ||
      c.street_name.toLowerCase().includes(term)
    );
  }, [paidCustomers, searchTerm]);

  const grouped = useMemo((): GroupedData => {
    const g: GroupedData = {};
    for (const c of filtered) {
      if (!g[c.estate_name]) g[c.estate_name] = {};
      if (!g[c.estate_name][c.street_name]) g[c.estate_name][c.street_name] = [];
      g[c.estate_name][c.street_name].push(c);
    }
    return g;
  }, [filtered]);

  const totalCollected = filtered.reduce((sum, c) => sum + c.paid_amount, 0);

  const handleDownloadCSV = () => {
    const headers = ['S/N', 'Customer ID', 'Full Name', 'Estate', 'Street', 'House No', 'Phone', 'Amount (₦)'];
    let sn = 0;
    const rows: (string | number)[][] = [];
    for (const estate of Object.keys(grouped).sort()) {
      for (const street of Object.keys(grouped[estate]).sort()) {
        for (const c of grouped[estate][street]) {
          sn++;
          rows.push([sn, c.unique_id, c.full_name, estate, street, c.housing_number, c.mobile_number || '', c.paid_amount]);
        }
      }
    }

    const csv = [headers, ...rows].map(r => r.map(v => csvCell(v)).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paid-customers-${format(new Date(), 'yyyy-MM')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV downloaded');
  };

  const generatePrintContent = () => {
    let sn = 0;
    let tableRows = '';
    const estates = Object.keys(grouped).sort();

    for (const estate of estates) {
      const streets = Object.keys(grouped[estate]).sort();
      const estateCustomerCount = streets.reduce((sum, st) => sum + grouped[estate][st].length, 0);
      const estateTotal = streets.reduce((sum, st) => sum + grouped[estate][st].reduce((s, c) => s + c.paid_amount, 0), 0);

      tableRows += `<tr class="estate-header"><td colspan="6"><strong>🏘️ ${escapeHtml(estate)} estate</strong> — ${estateCustomerCount} customer${estateCustomerCount !== 1 ? 's' : ''} • ₦${estateTotal.toLocaleString()}</td></tr>`;

      for (const street of streets) {
        const streetCustomers = grouped[estate][street];
        const streetTotal = streetCustomers.reduce((s, c) => s + c.paid_amount, 0);

        tableRows += `<tr class="street-header"><td colspan="6">&nbsp;&nbsp;&nbsp;📍 ${escapeHtml(street)} Street — ${streetCustomers.length} customer${streetCustomers.length !== 1 ? 's' : ''} • ₦${streetTotal.toLocaleString()}</td></tr>`;

        for (const c of streetCustomers) {
          sn++;
          tableRows += `<tr>
            <td>${sn}</td>
            <td>${escapeHtml(c.unique_id)}</td>
            <td>${escapeHtml(c.full_name)}</td>
            <td>No. ${escapeHtml(c.housing_number)}</td>
            <td>${escapeHtml(c.mobile_number || '-')}</td>
            <td class="amount">₦${c.paid_amount.toLocaleString()}</td>
          </tr>`;
        }
      }
    }

    return `<!DOCTYPE html><html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Paid Customers Report - ${escapeHtml(selectedMonthLabel)}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Segoe UI', -apple-system, sans-serif; padding: 24px; color: #1a1a1a; font-size: 12px; line-height: 1.5; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
          @media print { body { padding: 12px; } @page { size: A4; margin: 10mm 12mm; } .no-print { display: none !important; } }
          .header { text-align: center; margin-bottom: 20px; background: linear-gradient(135deg, #14532d 0%, #166534 40%, #15803d 100%); color: #fff; padding: 24px; border-radius: 10px; position: relative; overflow: hidden; }
          .header::after { content: ''; position: absolute; top: -30%; right: -5%; width: 180px; height: 180px; background: radial-gradient(circle, rgba(255,255,255,0.08) 0%, transparent 70%); border-radius: 50%; }
          .header h1 { font-size: 18px; font-weight: 800; letter-spacing: 0.5px; position: relative; z-index: 1; }
          .header h2 { font-size: 12px; font-weight: 400; opacity: 0.85; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 4px; position: relative; z-index: 1; }
          .header .summary { margin-top: 10px; font-size: 14px; font-weight: 600; opacity: 0.95; position: relative; z-index: 1; }
          table { width: 100%; border-collapse: collapse; }
          th { background: #166534; color: #fff; padding: 9px 6px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
          td { padding: 6px; border-bottom: 1px solid #e5e7eb; }
          tr:nth-child(even):not(.estate-header):not(.street-header) { background: #f9fafb; }
          .estate-header td { background: linear-gradient(90deg, #dcfce7, #f0fdf4); border-bottom: 2px solid #86efac; font-size: 13px; padding: 10px 8px; font-weight: 700; color: #166534; }
          .street-header td { background: #f0fdf4; border-bottom: 1px solid #d1fae5; font-size: 12px; padding: 7px 8px; color: #374151; font-weight: 500; }
          .amount { text-align: right; font-weight: 700; color: #16a34a; }
          .footer { margin-top: 16px; padding: 14px 16px; background: linear-gradient(90deg, #f0fdf4, #dcfce7); border: 2px solid #16a34a; border-radius: 8px; display: flex; justify-content: space-between; font-size: 14px; font-weight: 800; color: #166534; }
          .brand { text-align: center; margin-top: 14px; font-size: 10px; color: #9ca3af; padding-top: 10px; border-top: 1px solid #e5e7eb; }
          .btn-print { display: inline-flex; align-items: center; gap: 8px; background: linear-gradient(135deg, #166534, #16a34a); color: #fff; border: none; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; margin-bottom: 16px; box-shadow: 0 4px 12px rgba(22,163,74,0.3); }
          .btn-print:hover { background: linear-gradient(135deg, #14532d, #15803d); }
        </style>
      </head>
      <body>
        <button class="btn-print no-print" onclick="window.print()">🖨️ Print / Save as PDF</button>
        <div class="header">
          <h2>Strathmore Global Ventures — LAWMA</h2>
          <h1>Paid Customers Report • ${escapeHtml(selectedMonthLabel)}</h1>
          <div class="summary">${filtered.length} Customers Fully Paid • Total Collected: ₦${totalCollected.toLocaleString()}</div>
        </div>
        <div style="border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;margin-top:4px;">
        <table>
          <thead>
            <tr>
              <th style="width:40px">S/N</th>
              <th style="width:70px">ID</th>
              <th>Customer Name</th>
              <th style="width:80px">House No.</th>
              <th style="width:100px">Phone</th>
              <th style="width:100px; text-align:right">Amount (₦)</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
        </div>
        <div class="footer">
          <span>Total Customers: ${filtered.length}</span>
          <span>Total Collected: ₦${totalCollected.toLocaleString()}</span>
        </div>
        <p class="brand">
          Generated on ${format(new Date(), 'MMMM dd, yyyy HH:mm')} • © ${new Date().getFullYear()} Strathmore Global Ventures · sgvnigeria.com
        </p>
      </body>
    </html>`;
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      toast.error('Pop-up blocked. Please allow pop-ups and try again.');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(generatePrintContent());
    printWindow.document.close();
    printWindow.onload = () => {
      setTimeout(() => printWindow.print(), 300);
    };
    // Fallback
    setTimeout(() => {
      try { printWindow.print(); } catch (e) {}
    }, 1000);
  };

  const handleDownloadPDF = () => {
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      toast.error('Pop-up blocked. Please allow pop-ups and try again.');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(generatePrintContent());
    printWindow.document.close();

    printWindow.onload = () => {
      setTimeout(() => {
        printWindow.print();
      }, 300);
    };

    // Fallback
    setTimeout(() => {
      try { printWindow.print(); } catch (e) {}
    }, 1000);

    toast.info('Use "Save as PDF" in the print dialog to download');
  };

  if (loading) {
    return (
      <Card className="glass border-border/50">
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3 w-64 mt-1" />
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <CheckCircle2 className="h-5 w-5 text-accent" />
              Paid Customers
            </CardTitle>
            <div className="flex items-center gap-2 mt-1.5">
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={goToPrevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-semibold min-w-[130px] text-center">{selectedMonthLabel}</span>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={goToNextMonth} disabled={isCurrentMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <CardDescription className="mt-1">
              {paidCustomers.length} customer{paidCustomers.length !== 1 ? 's' : ''} paid • ₦{totalCollected.toLocaleString()} collected
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-8 pr-3 w-[180px] text-sm rounded-md border border-border/50 bg-muted/30 focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handleDownloadCSV} disabled={filtered.length === 0}>
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handleDownloadPDF} disabled={filtered.length === 0}>
              <FileText className="h-3.5 w-3.5" />
              PDF
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 h-9" onClick={handlePrint} disabled={filtered.length === 0}>
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>{searchTerm ? 'No customers match your search' : 'No customers have paid for this month yet'}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.keys(grouped).sort().map(estate => (
              <div key={estate} className="rounded-xl border border-border/50 overflow-hidden">
                <div className="px-4 py-2.5 bg-accent/10 border-b border-border/30">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    🏘️ {estate} estate
                    <Badge variant="secondary" className="text-xs font-normal">
                      {Object.values(grouped[estate]).reduce((s, arr) => s + arr.length, 0)} paid
                    </Badge>
                  </h3>
                </div>
                {Object.keys(grouped[estate]).sort().map(street => {
                  const streetCustomers = grouped[estate][street];
                  return (
                    <div key={street}>
                      <div className="px-4 py-1.5 bg-muted/30 border-b border-border/20">
                        <p className="text-xs font-medium text-muted-foreground">📍 {street} Street — {streetCustomers.length} customer{streetCustomers.length !== 1 ? 's' : ''}</p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <tbody>
                            {streetCustomers.map(c => (
                              <tr key={c.id} className="border-b border-border/20 hover:bg-muted/20 transition-colors">
                                <td className="py-1.5 px-3 w-[70px]">
                                  <Badge variant="outline" className="font-mono text-xs">{c.unique_id}</Badge>
                                </td>
                                <td className="py-1.5 px-3 font-medium">{c.full_name}</td>
                                <td className="py-1.5 px-3 text-muted-foreground text-xs w-[80px]">No. {c.housing_number}</td>
                                <td className="py-1.5 px-3 text-muted-foreground text-xs hidden md:table-cell w-[110px]">{c.mobile_number || '-'}</td>
                                <td className="py-1.5 px-3 text-right font-semibold text-accent w-[100px]">
                                  ₦{c.paid_amount.toLocaleString()}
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
            <div className="flex justify-between items-center pt-2 border-t-2 border-border/50 font-bold text-sm">
              <span>Total ({filtered.length} customers)</span>
              <span className="text-accent text-base">₦{totalCollected.toLocaleString()}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PaidCustomersReport;
