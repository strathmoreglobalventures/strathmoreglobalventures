import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Loader2, Plus, Receipt, Trash2, Download, TrendingUp, TrendingDown, Wallet } from 'lucide-react';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { logAdminAction } from '@/lib/adminLogger';

interface Expense {
  id: string;
  amount: number;
  expense_date: string;
  narration: string;
  receipt_url: string | null;
  receipt_path: string | null;
  created_at: string;
}

const formatNaira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

export default function ExpenseTracker() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [monthRevenue, setMonthRevenue] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [narration, setNarration] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
  const monthEnd = format(endOfMonth(new Date()), 'yyyy-MM-dd');

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [expRes, payRes] = await Promise.all([
        supabase.from('expenses').select('*').order('expense_date', { ascending: false }).limit(200),
        supabase
          .from('payment_requests')
          .select('amount')
          .eq('status', 'paid')
          .gte('paid_at', `${monthStart}T00:00:00Z`)
          .lte('paid_at', `${monthEnd}T23:59:59Z`),
      ]);
      if (expRes.error) throw expRes.error;
      setExpenses((expRes.data || []) as Expense[]);
      const rev = (payRes.data || []).reduce((s: number, r: any) => s + Number(r.amount || 0), 0);
      setMonthRevenue(rev);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [monthStart, monthEnd]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.expense_date >= monthStart && e.expense_date <= monthEnd),
    [expenses, monthStart, monthEnd],
  );
  const monthExpenseTotal = monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const profit = monthRevenue - monthExpenseTotal;

  const resetForm = () => {
    setAmount(''); setNarration(''); setFile(null);
    setExpenseDate(format(new Date(), 'yyyy-MM-dd'));
  };

  const handleSubmit = async () => {
    const amt = Number(amount);
    if (!amt || amt <= 0) return toast.error('Enter a valid amount');
    if (!narration.trim()) return toast.error('Enter a narration');
    if (!expenseDate) return toast.error('Select the expense date');

    setSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;

      let receipt_path: string | null = null;
      let receipt_url: string | null = null;

      if (file) {
        if (file.size > 8 * 1024 * 1024) throw new Error('Receipt must be under 8MB');
        const ext = file.name.split('.').pop() || 'bin';
        const path = `${uid || 'anon'}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('expense-receipts')
          .upload(path, file, { upsert: false, contentType: file.type || undefined });
        if (upErr) throw upErr;
        receipt_path = path;
        const { data: signed } = await supabase.storage
          .from('expense-receipts')
          .createSignedUrl(path, 60 * 60 * 24 * 30); // 30d
        receipt_url = signed?.signedUrl || null;
      }

      const { error } = await supabase.from('expenses').insert({
        amount: amt,
        expense_date: expenseDate,
        narration: narration.trim(),
        receipt_path,
        receipt_url,
        created_by: uid || null,
      } as any);
      if (error) throw error;

      await logAdminAction({
        actionType: 'expense_added',
        entityType: 'expense',
        details: { amount: amt, expense_date: expenseDate, narration: narration.trim() },
      });

      toast.success('Expense recorded');
      resetForm();
      setOpen(false);
      fetchData();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!confirm('Delete this expense record? This cannot be undone.')) return;
    try {
      if (exp.receipt_path) {
        await supabase.storage.from('expense-receipts').remove([exp.receipt_path]);
      }
      const { error } = await supabase.from('expenses').delete().eq('id', exp.id);
      if (error) throw error;
      await logAdminAction({
        actionType: 'expense_deleted',
        entityType: 'expense',
        entityId: exp.id,
        details: { amount: exp.amount, narration: exp.narration },
      });
      toast.success('Expense deleted');
      fetchData();
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed');
    }
  };

  const openReceipt = async (exp: Expense) => {
    if (!exp.receipt_path) return;
    const { data, error } = await supabase.storage
      .from('expense-receipts')
      .createSignedUrl(exp.receipt_path, 300);
    if (error || !data?.signedUrl) return toast.error('Could not open receipt');
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Wallet className="h-3.5 w-3.5" /> This Month Payment
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatNaira(monthRevenue)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <TrendingDown className="h-3.5 w-3.5" /> This Month Expenses
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-500">{formatNaira(monthExpenseTotal)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <TrendingUp className="h-3.5 w-3.5" /> Estimated Profit
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${profit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
              {formatNaira(profit)}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h3 className="text-lg font-semibold">Expense Tracker</h3>
          <p className="text-xs text-muted-foreground">
            Monthly profit report is emailed to the super admin at 11:57 PM on the last day of every month.
          </p>
        </div>
        <Button onClick={() => setOpen(true)} className="gap-1">
          <Plus className="h-4 w-4" /> Add Expense
        </Button>
      </div>

      {/* List */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : expenses.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No expenses recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {expenses.map((e) => (
                <div key={e.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold">{formatNaira(Number(e.amount))}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {format(new Date(e.expense_date), 'MMM d, yyyy')}
                      </Badge>
                      {e.receipt_path && (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <Receipt className="h-3 w-3" /> Receipt
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mt-1 break-words">{e.narration}</p>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {e.receipt_path && (
                      <Button size="icon" variant="ghost" onClick={() => openReceipt(e)} title="Open receipt">
                        <Download className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-rose-500 hover:bg-rose-500/10"
                      onClick={() => handleDelete(e)}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Expense dialog */}
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) resetForm(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Expense</DialogTitle>
            <DialogDescription>Upload a receipt, amount, date and narration.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Amount (₦)</Label>
              <Input
                id="exp-amount" type="number" min="0" step="0.01"
                value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-date">Date of expense</Label>
              <Input id="exp-date" type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-narr">Narration</Label>
              <Textarea id="exp-narr" rows={3} value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="What was this expense for?" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-file">Receipt (optional, image or PDF, max 8MB)</Label>
              <Input
                id="exp-file" type="file" accept="image/*,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving…</> : 'Save expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
