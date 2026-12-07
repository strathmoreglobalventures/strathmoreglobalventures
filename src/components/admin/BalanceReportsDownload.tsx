import { useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FileDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { DEV_TEST_CUSTOMER_UNIQUE_ID } from '@/lib/devTestAccount';

type ReportType = 'debtors' | 'creditors' | 'advance';

const TITLES: Record<ReportType, string> = {
  debtors: 'Debtors Report',
  creditors: 'Creditors Report',
  advance: 'Advance Payment Customers Report',
};

const NGN = (v: number) => `NGN ${Math.round(v).toLocaleString('en-NG')}`;
const monthLabel = (ym: string) => {
  try { return format(new Date(`${ym.slice(0, 7)}-01T00:00:00`), 'MMM yyyy'); } catch { return ym; }
};

async function fetchAllBills() {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('customer_bills')
      .select('customer_id, billing_month, amount, paid_amount, status')
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

function monthOptions() {
  const opts: string[] = [];
  const start = new Date(2026, 1, 1);
  const end = new Date();
  end.setMonth(end.getMonth() + 12);
  for (let d = new Date(start); d <= end; d.setMonth(d.getMonth() + 1)) {
    opts.push(format(d, 'yyyy-MM'));
  }
  return opts.reverse();
}

export default function BalanceReportsDownload() {
  const [type, setType] = useState<ReportType | null>(null);
  const [period, setPeriod] = useState('all');
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    if (!type) return;
    setBusy(true);
    try {
      const [cRes, hRes, sRes, eRes, bills] = await Promise.all([
        supabase.from('customers').select('id, unique_id, full_name, business_name, housing_number_id, credit_balance, advance_balance, advance_months_covered'),
        supabase.from('housing_numbers').select('id, number, street_id'),
        supabase.from('streets').select('id, name, estate_id'),
        supabase.from('estates').select('id, name'),
        fetchAllBills(),
      ]);
      if (cRes.error || hRes.error || sRes.error || eRes.error) throw new Error('load failed');
      const hn = new Map((hRes.data ?? []).map((h) => [h.id, h]));
      const st = new Map((sRes.data ?? []).map((s) => [s.id, s]));
      const es = new Map((eRes.data ?? []).map((e) => [e.id, e]));

      const billsBy = new Map<string, any[]>();
      bills.forEach((b) => { if (!billsBy.has(b.customer_id)) billsBy.set(b.customer_id, []); billsBy.get(b.customer_id)!.push(b); });
      const sel = period === 'all' ? null : period;

      type Row = { estate: string; street: string; house: string; id: string; name: string; months: string; amount: number; extra?: string };
      const rows: Row[] = [];

      for (const c of cRes.data ?? []) {
        if (Number(c.unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID) continue;
        const h = hn.get(c.housing_number_id);
        const s = h ? st.get(h.street_id) : null;
        const e = s ? es.get(s.estate_id) : null;
        const base = {
          estate: e?.name ?? 'Unassigned', street: s?.name ?? 'Unassigned', house: h?.number ?? '-',
          id: String(c.unique_id).padStart(5, '0'), name: c.business_name || c.full_name,
        };
        const cb = (billsBy.get(c.id) ?? []).sort((a, b) => a.billing_month.localeCompare(b.billing_month));
        const covered: string[] = Array.isArray(c.advance_months_covered) ? (c.advance_months_covered as string[]) : [];

        if (type === 'debtors') {
          const owed = cb.filter((b) => Number(b.amount) - Number(b.paid_amount) > 0 && b.status !== 'paid'
            && (!sel || b.billing_month.slice(0, 7) === sel));
          if (!owed.length) continue;
          const total = owed.reduce((t, b) => t + Number(b.amount) - Number(b.paid_amount), 0);
          rows.push({ ...base, months: owed.map((b) => monthLabel(b.billing_month)).join(', '), amount: total, extra: String(owed.length) });
        } else if (type === 'creditors') {
          const credit = Number(c.credit_balance || 0);
          if (credit <= 0) continue;
          const paid = cb.filter((b) => b.status === 'paid' || Number(b.paid_amount) >= Number(b.amount));
          if (sel && !paid.some((b) => b.billing_month.slice(0, 7) === sel) && !covered.includes(sel)) continue;
          const paidMonths = [...new Set([...paid.map((b) => b.billing_month.slice(0, 7)), ...covered])].sort();
          rows.push({ ...base, months: paidMonths.map(monthLabel).join(', ') || '-', amount: credit });
        } else {
          const adv = Number(c.advance_balance || 0);
          if (adv <= 0 && !covered.length) continue;
          if (sel && !covered.includes(sel)) continue;
          rows.push({ ...base, months: [...covered].sort().map(monthLabel).join(', ') || '-', amount: adv, extra: String(covered.length) });
        }
      }

      if (!rows.length) { toast.info('No customers match this report and period'); return; }

      rows.sort((a, b) => a.estate.localeCompare(b.estate) || a.street.localeCompare(b.street)
        || a.house.localeCompare(b.house, undefined, { numeric: true }) || a.id.localeCompare(b.id));

      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const doc = new jsPDF({ orientation: 'landscape' });
      const periodText = sel ? monthLabel(sel) : 'All months';
      const grand = rows.reduce((t, r) => t + r.amount, 0);
      doc.setFontSize(15); doc.text(`Strathmore Global Ventures - ${TITLES[type]}`, 14, 15);
      doc.setFontSize(9);
      doc.text(`Period: ${periodText}   |   Customers: ${rows.length}   |   Total: ${NGN(grand)}   |   Generated: ${format(new Date(), 'dd MMM yyyy, HH:mm')}`, 14, 22);

      const monthsHead = type === 'debtors' ? 'Month(s) Owed' : type === 'creditors' ? 'Month(s) Paid / Covered' : 'Month(s) Covered';
      const amtHead = type === 'debtors' ? 'Amount Owed' : type === 'creditors' ? 'Credit Balance' : 'Advance Balance';
      const head = [['House', 'Customer ID', 'Name', monthsHead, ...(type === 'creditors' ? [] : ['No. of Months']), amtHead]];

      let y = 28;
      const estates = [...new Set(rows.map((r) => r.estate))];
      for (const estate of estates) {
        const eRows = rows.filter((r) => r.estate === estate);
        const eTotal = eRows.reduce((t, r) => t + r.amount, 0);
        if (y > 180) { doc.addPage(); y = 15; }
        doc.setFontSize(12); doc.setFont('helvetica', 'bold');
        doc.text(`${estate}  (${eRows.length} customers, ${NGN(eTotal)})`, 14, y);
        doc.setFont('helvetica', 'normal');
        y += 4;
        const streetsList = [...new Set(eRows.map((r) => r.street))];
        for (const street of streetsList) {
          const sRows = eRows.filter((r) => r.street === street);
          const sTotal = sRows.reduce((t, r) => t + r.amount, 0);
          if (y > 185) { doc.addPage(); y = 15; }
          doc.setFontSize(10);
          doc.text(`${street}  -  ${sRows.length} customers, ${NGN(sTotal)}`, 18, y + 3);
          autoTable(doc, {
            startY: y + 5,
            margin: { left: 18 },
            head,
            body: sRows.map((r) => [r.house, r.id, r.name, r.months, ...(type === 'creditors' ? [] : [r.extra ?? '']), NGN(r.amount)]),
            styles: { fontSize: 8, cellPadding: 1.5 },
            headStyles: { fillColor: [15, 118, 110] },
            columnStyles: { 3: { cellWidth: 110 } },
          });
          y = (doc as any).lastAutoTable.finalY + 6;
        }
        y += 2;
      }
      const name = `${type}-report-${sel ?? 'all-months'}.pdf`;
      doc.save(name);
      toast.success('PDF downloaded');
      setType(null);
    } catch (err) {
      console.error(err);
      toast.error('Could not generate the report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <FileDown className="h-5 w-5 text-primary" /> Download Balance Reports (PDF)
        </CardTitle>
        <CardDescription>Organized by estate and street. Contact details are never included.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-3">
        <Button variant="outline" onClick={() => { setPeriod('all'); setType('debtors'); }}>Debtors</Button>
        <Button variant="outline" onClick={() => { setPeriod('all'); setType('creditors'); }}>Creditors</Button>
        <Button variant="outline" onClick={() => { setPeriod('all'); setType('advance'); }}>Advance Payment Customers</Button>
      </CardContent>

      <Dialog open={!!type} onOpenChange={(o) => { if (!o && !busy) setType(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{type ? TITLES[type] : ''}</DialogTitle>
            <DialogDescription>Choose a particular month or all months.</DialogDescription>
          </DialogHeader>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="all">All months</SelectItem>
              {monthOptions().map((m) => <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>)}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setType(null)} disabled={busy}>Cancel</Button>
            <Button onClick={generate} disabled={busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
              Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
