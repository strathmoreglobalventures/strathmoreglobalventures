import { sanitizeFilterTerm } from '@/lib/escapeHtml';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Search, Filter, Download, CheckCheck, RefreshCw, Bell, X, Copy, ChevronDown, ChevronRight,
  Shield, Monitor, Globe, Clock,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import TablePagination from '@/components/TablePagination';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetClose } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { DateRange } from 'react-day-picker';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const PAGE_SIZE = 5;

type SortField = 'paid_at' | 'amount_paid';
type SortDir = 'asc' | 'desc';

interface PaymentNotif {
  id: string;
  payment_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  estate_name: string | null;
  street_name: string | null;
  amount_paid: number;
  transaction_fee: number;
  payment_channel: string;
  payment_ref: string | null;
  is_read: boolean;
  paid_at: string;
  created_at: string;
}

interface ActivityLog {
  id: string;
  admin_id: string;
  action_type: string;
  module: string;
  description: string;
  record_id: string | null;
  record_table: string | null;
  ip_address: string | null;
  device_info: any;
  before_state: any;
  after_state: any;
  created_at: string;
}

interface CustomerDetail {
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  unique_id: number;
}

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  UPDATE: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  DELETE: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  LOGIN: 'bg-muted text-muted-foreground',
  LOGOUT: 'bg-muted text-muted-foreground',
  PASSWORD_CHANGE: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
};

function copyToClipboard(text: string) {
  navigator.clipboard.writeText(text);
  toast.success('Copied to clipboard');
}

// ─── Payment Detail Drawer ────────────────────────────────────────────
function PaymentDetailDrawer({
  notif,
  open,
  onOpenChange,
  onMarkRead,
}: {
  notif: PaymentNotif | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onMarkRead: (id: string) => void;
}) {
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [billingCtx, setBillingCtx] = useState<{ month: string; billAmount: number; balance: number } | null>(null);
  const [loadingCtx, setLoadingCtx] = useState(false);

  useEffect(() => {
    if (!notif?.customer_id || !open) { setCustomer(null); setBillingCtx(null); return; }
    setLoadingCtx(true);
    const fetch = async () => {
      const [cRes, bRes] = await Promise.all([
        supabase.from('customers').select('full_name, email, mobile_number, whatsapp_number, unique_id').eq('id', notif.customer_id!).single(),
        notif.paid_at
          ? supabase.from('customer_bills').select('billing_month, amount, paid_amount')
              .eq('customer_id', notif.customer_id!)
              .gte('billing_month', format(new Date(notif.paid_at), 'yyyy-MM-01'))
              .order('billing_month', { ascending: true })
              .limit(1)
          : Promise.resolve({ data: null }),
      ]);
      if (cRes.data) setCustomer(cRes.data as any);
      if (bRes.data && bRes.data.length > 0) {
        const b = bRes.data[0] as any;
        setBillingCtx({
          month: format(new Date(b.billing_month), 'MMMM yyyy'),
          billAmount: Number(b.amount),
          balance: Number(b.paid_amount) - Number(b.amount),
        });
      } else {
        setBillingCtx(null);
      }
      setLoadingCtx(false);
    };
    fetch();
  }, [notif?.customer_id, notif?.paid_at, open]);

  if (!notif) return null;
  const net = Number(notif.amount_paid) - Number(notif.transaction_fee);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[420px] overflow-y-auto">
        <SheetHeader className="flex flex-row items-center justify-between pr-0">
          <SheetTitle>Payment Details</SheetTitle>
          <Badge variant={notif.is_read ? 'secondary' : 'default'} className="text-xs">
            {notif.is_read ? 'Read' : 'Unread'}
          </Badge>
        </SheetHeader>
        <Separator className="my-4" />

        {/* Customer Info */}
        <section className="space-y-2 mb-5">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Customer Info</h4>
          {loadingCtx ? <Skeleton className="h-20 rounded-lg" /> : customer ? (
            <div className="space-y-1.5 text-sm">
              <Row label="Full Name" value={customer.full_name} />
              <Row label="Phone" value={customer.mobile_number || customer.whatsapp_number || '—'} />
              <Row label="Email" value={customer.email || '—'} />
              <Row label="Estate" value={notif.estate_name || '—'} />
              <Row label="Street" value={notif.street_name || '—'} />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Customer ID</span>
                <span className="text-xs text-muted-foreground font-mono">{customer.unique_id}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Customer details unavailable</p>
          )}
        </section>

        {/* Payment Info */}
        <section className="space-y-2 mb-5">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Payment Info</h4>
          <p className="text-2xl font-bold text-foreground">{NGN.format(notif.amount_paid)}</p>
          <div className="space-y-1.5 text-sm">
            <Row label="Transaction Fee" value={NGN.format(notif.transaction_fee)} />
            <Row label="Net Amount" value={NGN.format(net)} />
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Channel</span>
              <Badge variant="outline" className="text-xs">{notif.payment_channel === 'virtual_account' ? 'Virtual Account' : 'Online'}</Badge>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Reference</span>
              {notif.payment_ref ? (
                <button onClick={() => copyToClipboard(notif.payment_ref!)} className="flex items-center gap-1 text-xs font-mono text-foreground hover:text-primary">
                  {notif.payment_ref.slice(0, 16)}{notif.payment_ref.length > 16 ? '…' : ''} <Copy className="h-3 w-3" />
                </button>
              ) : <span className="text-xs text-muted-foreground">—</span>}
            </div>
            <Row label="Date & Time" value={format(new Date(notif.paid_at), 'dd MMMM yyyy, HH:mm:ss')} />
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Payment ID</span>
              {notif.payment_id ? (
                <button onClick={() => copyToClipboard(notif.payment_id!)} className="flex items-center gap-1 text-[10px] font-mono text-muted-foreground hover:text-primary">
                  {notif.payment_id.slice(0, 8)}… <Copy className="h-3 w-3" />
                </button>
              ) : <span className="text-xs text-muted-foreground">—</span>}
            </div>
          </div>
        </section>

        {/* Billing Context */}
        {billingCtx && (
          <section className="space-y-2 mb-5">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Billing Context</h4>
            <div className="space-y-1.5 text-sm">
              <Row label="Billing Month" value={billingCtx.month} />
              <Row label="Bill Amount" value={NGN.format(billingCtx.billAmount)} />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Balance</span>
                <span className={cn('font-medium', billingCtx.balance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive')}>
                  {billingCtx.balance >= 0 ? `+${NGN.format(billingCtx.balance)} credit` : `${NGN.format(Math.abs(billingCtx.balance))} owing`}
                </span>
              </div>
            </div>
          </section>
        )}

        <Separator className="my-4" />
        <div className="flex gap-2">
          {!notif.is_read && (
            <Button size="sm" variant="outline" onClick={() => onMarkRead(notif.id)}>
              <CheckCheck className="mr-1 h-3.5 w-3.5" /> Mark as Read
            </Button>
          )}
          {notif.customer_id && (
            <Button size="sm" onClick={() => navigate(`/super-admin/customers/${notif.customer_id}`)}>
              View Customer Profile
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Activity Log Detail Drawer ───────────────────────────────────────
function ActivityDetailDrawer({
  log,
  open,
  onOpenChange,
}: {
  log: ActivityLog | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [beforeOpen, setBeforeOpen] = useState(false);
  const [afterOpen, setAfterOpen] = useState(false);

  useEffect(() => { setBeforeOpen(false); setAfterOpen(false); }, [log?.id]);

  if (!log) return null;
  const di = log.device_info || {};

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[480px] overflow-y-auto">
        <SheetHeader className="flex flex-row items-center justify-between pr-0">
          <SheetTitle>Activity Details</SheetTitle>
          <Badge className={cn('text-xs', ACTION_COLORS[log.action_type] || ACTION_COLORS.LOGIN)}>
            {log.action_type}
          </Badge>
        </SheetHeader>
        <Separator className="my-4" />

        <section className="space-y-2 mb-5">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Action Info</h4>
          <div className="space-y-1.5 text-sm">
            <Row label="Action Type" value={log.action_type} />
            <Row label="Module" value={log.module} />
            <Row label="Description" value={log.description} />
            <Row label="Record Table" value={log.record_table || '—'} />
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Record ID</span>
              {log.record_id ? (
                <button onClick={() => copyToClipboard(log.record_id!)} className="flex items-center gap-1 text-xs font-mono text-foreground hover:text-primary">
                  {log.record_id.slice(0, 12)}… <Copy className="h-3 w-3" />
                </button>
              ) : <span className="text-xs text-muted-foreground">—</span>}
            </div>
            <Row label="Timestamp" value={format(new Date(log.created_at), 'dd MMMM yyyy, HH:mm:ss')} />
          </div>
        </section>

        <section className="space-y-2 mb-5">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Device & Location</h4>
          <div className="space-y-1.5 text-sm">
            <Row label="IP Address" value={log.ip_address || '—'} />
            <Row label="Browser" value={di.browser || '—'} />
            <Row label="OS" value={di.os || '—'} />
            <Row label="Device Type" value={di.device_type || '—'} />
            <Row label="City" value={di.city || '—'} />
            <Row label="Region" value={di.region || '—'} />
            <Row label="Country" value={di.country || '—'} />
          </div>
        </section>

        {/* Before State */}
        <Collapsible open={beforeOpen} onOpenChange={setBeforeOpen} className="mb-3">
          <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm font-medium hover:bg-muted/60 transition-colors">
            {beforeOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Before State
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-1">
            {log.before_state ? (
              <pre className="rounded-lg border border-border bg-muted/20 p-3 text-xs overflow-x-auto max-h-64 text-foreground">
                {JSON.stringify(log.before_state, null, 2)}
              </pre>
            ) : (
              <p className="px-3 py-2 text-xs text-muted-foreground italic">No previous state — this was a CREATE action</p>
            )}
          </CollapsibleContent>
        </Collapsible>

        {/* After State */}
        <Collapsible open={afterOpen} onOpenChange={setAfterOpen} className="mb-5">
          <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm font-medium hover:bg-muted/60 transition-colors">
            {afterOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            After State
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-1">
            {log.after_state ? (
              <pre className="rounded-lg border border-border bg-muted/20 p-3 text-xs overflow-x-auto max-h-64 text-foreground">
                {JSON.stringify(log.after_state, null, 2)}
              </pre>
            ) : (
              <p className="px-3 py-2 text-xs text-muted-foreground italic">No new state — this was a DELETE action</p>
            )}
          </CollapsibleContent>
        </Collapsible>

        <Separator className="my-4" />
        <SheetClose asChild>
          <Button variant="outline" className="w-full">Close</Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground text-right max-w-[60%] break-words">{value}</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────
export default function AdminNotifications() {
  const [tab, setTab] = useState('payments');

  return (
    <>
      <Seo title="Notifications | Super Admin" path="/super-admin/notifications" noindex />
      <div className="space-y-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="payments">
              <Bell className="mr-1.5 h-3.5 w-3.5" />
              Payment Notifications
            </TabsTrigger>
            <TabsTrigger value="activity">
              <Shield className="mr-1.5 h-3.5 w-3.5" />
              Super Admin Activity Log
            </TabsTrigger>
          </TabsList>

          <TabsContent value="payments" className="mt-4">
            <PaymentNotificationsTab />
          </TabsContent>
          <TabsContent value="activity" className="mt-4">
            <ActivityLogTab />
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}

// ─── Payment Notifications Tab ────────────────────────────────────────
function PaymentNotificationsTab() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PaymentNotif[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [estateFilter, setEstateFilter] = useState('all');
  const [streetFilter, setStreetFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [sortField, setSortField] = useState<SortField>('paid_at');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [estates, setEstates] = useState<{ id: string; name: string }[]>([]);
  const [streets, setStreets] = useState<{ id: string; name: string; estate_id: string }[]>([]);
  const [stats, setStats] = useState({ total: 0, totalAmount: 0, online: 0, dva: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const [drawerNotif, setDrawerNotif] = useState<PaymentNotif | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const fetchLookups = async () => {
      const [e, s] = await Promise.all([
        supabase.from('estates').select('id, name').order('name'),
        supabase.from('streets').select('id, name, estate_id').order('name'),
      ]);
      setEstates(e.data ?? []);
      setStreets(s.data ?? []);
    };
    fetchLookups();
  }, []);

  const filteredStreets = useMemo(
    () => estateFilter === 'all' ? streets : streets.filter(s => s.estate_id === estateFilter),
    [streets, estateFilter],
  );

  const buildQuery = useCallback((selectCols: string, forCount = false): any => {
    let q: any = supabase.from('payment_notifications').select(selectCols, forCount ? { count: 'exact', head: true } : undefined);
    { const t = sanitizeFilterTerm(search); if (t) q = q.or(`customer_name.ilike.%${t}%,payment_ref.ilike.%${t}%`); }
    if (estateFilter !== 'all') {
      const en = estates.find(e => e.id === estateFilter)?.name;
      if (en) q = q.eq('estate_name', en);
    }
    if (streetFilter !== 'all') {
      const sn = streets.find(s => s.id === streetFilter)?.name;
      if (sn) q = q.eq('street_name', sn);
    }
    if (channelFilter !== 'all') q = q.eq('payment_channel', channelFilter);
    if (dateRange?.from) q = q.gte('paid_at', dateRange.from.toISOString());
    if (dateRange?.to) q = q.lte('paid_at', dateRange.to.toISOString());
    return q;
  }, [search, estateFilter, streetFilter, channelFilter, dateRange, estates, streets]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { count } = await buildQuery('id', true);
      setTotalCount(count ?? 0);
      const { data: allFiltered } = await buildQuery('amount_paid, transaction_fee, payment_channel');
      const items = (allFiltered ?? []) as any[];
      const online = items.filter((i: any) => i.payment_channel === 'online').length;
      const dva = items.filter((i: any) => i.payment_channel === 'virtual_account').length;
      setStats({ total: items.length, totalAmount: items.reduce((s: number, i: any) => s + Number(i.amount_paid ?? 0), 0), online, dva });
      const from = page * PAGE_SIZE;
      let dataQ = buildQuery('*');
      dataQ = dataQ.order(sortField, { ascending: sortDir === 'asc' }).range(from, from + PAGE_SIZE - 1);
      const { data: rows, error: rowErr } = await dataQ;
      if (rowErr) throw rowErr;
      setData((rows ?? []) as unknown as PaymentNotif[]);
      const { count: unread } = await supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false);
      setUnreadCount(unread ?? 0);
    } catch (err) {
      console.error(err);
      setError('Failed to load notifications');
    }
    setLoading(false);
  }, [buildQuery, page, sortField, sortDir]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(0); }, [search, estateFilter, streetFilter, channelFilter, dateRange]);
  useEffect(() => { setStreetFilter('all'); }, [estateFilter]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('notif-page-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'payment_notifications' }, (payload) => {
        const n = payload.new as PaymentNotif;
        toast.success(`New payment from ${n.customer_name || 'Customer'} — ${NGN.format(n.amount_paid)}`);
        setData(prev => [n, ...prev.slice(0, PAGE_SIZE - 1)]);
        setTotalCount(prev => prev + 1);
        setUnreadCount(prev => prev + 1);
        setStats(prev => ({
          total: prev.total + 1,
          totalAmount: prev.totalAmount + Number(n.amount_paid ?? 0),
          online: prev.online + (n.payment_channel === 'online' ? 1 : 0),
          dva: prev.dva + (n.payment_channel === 'virtual_account' ? 1 : 0),
        }));
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const markRead = async (id: string) => {
    await supabase.from('payment_notifications').update({ is_read: true }).eq('id', id);
    setData(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
    setUnreadCount(prev => Math.max(0, prev - 1));
    if (drawerNotif?.id === id) setDrawerNotif(prev => prev ? { ...prev, is_read: true } : prev);
  };

  const markAllRead = async () => {
    const { error } = await supabase.from('payment_notifications').update({ is_read: true }).eq('is_read', false);
    if (error) { toast.error('Failed to mark all as read'); return; }
    toast.success('All notifications marked as read');
    setData(prev => prev.map(n => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const resetFilters = () => { setSearch(''); setEstateFilter('all'); setStreetFilter('all'); setChannelFilter('all'); setDateRange(undefined); };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const filterDesc = useMemo(() => {
    const parts: string[] = [];
    if (search) parts.push(`Search: "${search}"`);
    if (estateFilter !== 'all') parts.push(`Estate: ${estates.find(e => e.id === estateFilter)?.name}`);
    if (streetFilter !== 'all') parts.push(`Street: ${streets.find(s => s.id === streetFilter)?.name}`);
    if (channelFilter !== 'all') parts.push(`Channel: ${channelFilter}`);
    if (dateRange?.from) parts.push(`From: ${format(dateRange.from, 'dd/MM/yyyy')}`);
    if (dateRange?.to) parts.push(`To: ${format(dateRange.to, 'dd/MM/yyyy')}`);
    return parts.length ? parts.join(' | ') : 'All notifications';
  }, [search, estateFilter, streetFilter, channelFilter, dateRange, estates, streets]);

  const fetchAllFiltered = async (): Promise<PaymentNotif[]> => {
    const all: PaymentNotif[] = [];
    let from = 0;
    const BATCH = 1000;
    let done = false;
    while (!done) {
      let q = buildQuery('*');
      q = q.order(sortField, { ascending: sortDir === 'asc' }).range(from, from + BATCH - 1);
      const { data: rows } = await q;
      const items = (rows ?? []) as unknown as PaymentNotif[];
      all.push(...items);
      if (items.length < BATCH) done = true;
      else from += BATCH;
    }
    return all;
  };


  const exportPDF = async () => {
    toast.info('Generating PDF…');
    const rows = await fetchAllFiltered();
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('Strathmore Global Ventures — Payment Notifications Report', 14, 16);
    doc.setFontSize(9);
    doc.text(`Generated: ${format(new Date(),'dd MMMM yyyy, HH:mm')}`, 14, 23);
    doc.text(`Filters: ${filterDesc}`, 14, 28);
    autoTable(doc, {
      startY: 34,
      head: [['Customer','Estate','Street','Amount','Fee','Net','Channel','Ref','Date']],
      body: rows.map(r => [r.customer_name||'—',r.estate_name||'—',r.street_name||'—',NGN.format(r.amount_paid),NGN.format(r.transaction_fee),NGN.format(Number(r.amount_paid)-Number(r.transaction_fee)),r.payment_channel==='virtual_account'?'DVA':'Online',r.payment_ref?.slice(0,12)||'—',format(new Date(r.paid_at),'dd/MM/yy HH:mm')]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30,30,30] },
      didDrawPage: () => { doc.setFontSize(7); doc.text(`Page ${doc.getNumberOfPages()} — ${format(new Date(),'dd/MM/yyyy HH:mm')}`,14,doc.internal.pageSize.height-8); },
    });
    doc.save(`payment-notifications-${format(new Date(),'yyyy-MM-dd')}.pdf`);
    toast.success('PDF downloaded');
  };

  const openDrawer = (row: PaymentNotif) => {
    setDrawerNotif(row);
    setDrawerOpen(true);
    if (!row.is_read) markRead(row.id);
  };

  return (
    <div className="space-y-4">
      <PaymentDetailDrawer notif={drawerNotif} open={drawerOpen} onOpenChange={setDrawerOpen} onMarkRead={markRead} />

      {/* Filters */}
      <Card className="border-border bg-card">
        <CardContent className="pt-3 pb-3">
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search name or reference…" className="pl-9 h-9" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={estateFilter} onValueChange={setEstateFilter}>
                <SelectTrigger className="flex-1 min-w-[120px] h-9 text-xs"><SelectValue placeholder="Estate" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Estates</SelectItem>
                  {estates.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={streetFilter} onValueChange={setStreetFilter}>
                <SelectTrigger className="flex-1 min-w-[120px] h-9 text-xs"><SelectValue placeholder="Street" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Streets</SelectItem>
                  {filteredStreets.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={channelFilter} onValueChange={setChannelFilter}>
                <SelectTrigger className="flex-1 min-w-[110px] h-9 text-xs"><SelectValue placeholder="Channel" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Channels</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="virtual_account">Virtual Account</SelectItem>
                </SelectContent>
              </Select>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 text-xs">
                    <Filter className="mr-1 h-3.5 w-3.5" />
                    {dateRange?.from ? `${format(dateRange.from,'MMM dd')} – ${dateRange.to ? format(dateRange.to,'MMM dd') : '…'}` : 'Dates'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar mode="range" selected={dateRange} onSelect={setDateRange} numberOfMonths={1} className={cn('p-3 pointer-events-auto')} />
                </PopoverContent>
              </Popover>
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={resetFilters}><X className="h-3.5 w-3.5" /></Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {loading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />) : (
          <>
            <div className="rounded-xl border border-border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Total</p>
              <p className="text-base font-bold text-foreground">{stats.total}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Amount</p>
              <p className="text-base font-bold text-foreground">{NGN.format(stats.totalAmount)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Online</p>
              <p className="text-base font-bold text-foreground">{stats.online}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">DVA</p>
              <p className="text-base font-bold text-foreground">{stats.dva}</p>
            </div>
          </>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline" size="sm" className="text-xs"><CheckCheck className="mr-1 h-3.5 w-3.5" /> Mark All Read</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Mark all as read?</AlertDialogTitle><AlertDialogDescription>This will mark {unreadCount} unread notification{unreadCount > 1 ? 's' : ''} as read.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={markAllRead}>Confirm</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
        <Button variant="outline" size="sm" className="text-xs" onClick={exportPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
      </div>

      {/* Payment List */}
      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={fetchData}><RefreshCw className="mr-2 h-4 w-4" /> Retry</Button>
        </div>
      ) : loading ? (
        <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : data.length === 0 ? (
        <div className="py-16 text-center">
          <Bell className="mx-auto h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">No payment notifications found</p>
        </div>
      ) : (
        <>
          {/* Mobile card layout */}
          <div className="space-y-2 md:hidden">
            {data.map(row => (
              <button
                key={row.id}
                onClick={() => openDrawer(row)}
                className={cn(
                  'w-full text-left rounded-xl border border-border bg-card p-3 transition-colors',
                  !row.is_read && 'border-l-2 border-l-blue-500 bg-blue-950/10'
                )}
                style={{ touchAction: 'manipulation' }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm truncate', !row.is_read ? 'font-semibold text-foreground' : 'text-foreground')}>
                      {row.customer_name || '—'}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {row.estate_name || '—'} · {row.street_name || '—'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-foreground">{NGN.format(row.amount_paid)}</p>
                    <div className="flex items-center gap-1 justify-end mt-0.5">
                      <Badge variant="outline" className="text-[9px] h-4 px-1">
                        {row.payment_channel === 'virtual_account' ? 'DVA' : 'Online'}
                      </Badge>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">{format(new Date(row.paid_at), 'dd MMM yyyy, HH:mm')}</p>
              </button>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"></TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Estate</TableHead>
                  <TableHead className="hidden lg:table-cell">Street</TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('amount_paid')}>Amount {sortField === 'amount_paid' ? (sortDir === 'asc' ? '↑' : '↓') : ''}</TableHead>
                  <TableHead className="hidden lg:table-cell">Fee</TableHead>
                  <TableHead className="hidden lg:table-cell">Net</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead className="hidden xl:table-cell">Reference</TableHead>
                  <TableHead className="cursor-pointer select-none" onClick={() => toggleSort('paid_at')}>Date {sortField === 'paid_at' ? (sortDir === 'asc' ? '↑' : '↓') : ''}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map(row => (
                  <TableRow key={row.id} className={cn('cursor-pointer transition-colors', !row.is_read && 'bg-blue-50/60 dark:bg-blue-950/20')} onClick={() => openDrawer(row)}>
                    <TableCell className="pr-0"><span className={cn('inline-block h-2.5 w-2.5 rounded-full', row.is_read ? 'bg-muted-foreground/20' : 'bg-blue-500')} /></TableCell>
                    <TableCell className={cn('text-sm', !row.is_read && 'font-semibold')}>{row.customer_name || '—'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{row.estate_name || '—'}</TableCell>
                    <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{row.street_name || '—'}</TableCell>
                    <TableCell className="font-medium text-sm">{NGN.format(row.amount_paid)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{NGN.format(row.transaction_fee)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-sm font-medium">{NGN.format(Number(row.amount_paid) - Number(row.transaction_fee))}</TableCell>
                    <TableCell><Badge variant="outline" className="text-[10px]">{row.payment_channel === 'virtual_account' ? 'DVA' : 'Online'}</Badge></TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <TooltipProvider><Tooltip><TooltipTrigger asChild><span className="text-xs text-muted-foreground cursor-default">{row.payment_ref ? row.payment_ref.slice(0, 10) + '…' : '—'}</span></TooltipTrigger><TooltipContent>{row.payment_ref || 'N/A'}</TooltipContent></Tooltip></TooltipProvider>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{format(new Date(row.paid_at), 'dd/MM/yy HH:mm')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TablePagination
            page={page}
            totalPages={totalPages}
            totalItems={totalCount}
            startIndex={page * PAGE_SIZE}
            endIndex={Math.min((page + 1) * PAGE_SIZE, totalCount)}
            onPage={setPage}
            hasNext={page < totalPages - 1}
            hasPrev={page > 0}
          />
        </>
      )}
    </div>
  );
}

// ─── Activity Log Tab ─────────────────────────────────────────────────
function ActivityLogTab() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ActivityLog[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [modules, setModules] = useState<string[]>([]);
  const [drawerLog, setDrawerLog] = useState<ActivityLog | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Fetch distinct modules
  useEffect(() => {
    supabase.from('admin_activity_logs').select('module').then(({ data }) => {
      if (data) {
        const unique = [...new Set((data as any[]).map(d => d.module))].sort();
        setModules(unique);
      }
    });
  }, []);

  const buildQuery = useCallback((selectCols: string, forCount = false): any => {
    let q: any = supabase.from('admin_activity_logs').select(selectCols, forCount ? { count: 'exact', head: true } : undefined);
    { const t = sanitizeFilterTerm(search); if (t) q = q.or(`description.ilike.%${t}%`); }
    if (actionFilter !== 'all') q = q.eq('action_type', actionFilter);
    if (moduleFilter !== 'all') q = q.eq('module', moduleFilter);
    if (dateRange?.from) q = q.gte('created_at', dateRange.from.toISOString());
    if (dateRange?.to) q = q.lte('created_at', dateRange.to.toISOString());
    return q;
  }, [search, actionFilter, moduleFilter, dateRange]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { count } = await buildQuery('id', true);
      setTotalCount(count ?? 0);
      const from = page * PAGE_SIZE;
      let q = buildQuery('*');
      q = q.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1);
      const { data: rows, error: e } = await q;
      if (e) throw e;
      setData((rows ?? []) as ActivityLog[]);
    } catch (err) {
      console.error(err);
      setError('Failed to load activity logs');
    }
    setLoading(false);
  }, [buildQuery, page]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(0); }, [search, actionFilter, moduleFilter, dateRange]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('activity-log-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_activity_logs' }, (payload) => {
        setData(prev => [payload.new as ActivityLog, ...prev.slice(0, PAGE_SIZE - 1)]);
        setTotalCount(prev => prev + 1);
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const resetFilters = () => { setSearch(''); setActionFilter('all'); setModuleFilter('all'); setDateRange(undefined); };
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const filterDesc = useMemo(() => {
    const parts: string[] = [];
    if (search) parts.push(`Search: "${search}"`);
    if (actionFilter !== 'all') parts.push(`Action: ${actionFilter}`);
    if (moduleFilter !== 'all') parts.push(`Module: ${moduleFilter}`);
    if (dateRange?.from) parts.push(`From: ${format(dateRange.from, 'dd/MM/yyyy')}`);
    if (dateRange?.to) parts.push(`To: ${format(dateRange.to, 'dd/MM/yyyy')}`);
    return parts.length ? parts.join(' | ') : 'All activity logs';
  }, [search, actionFilter, moduleFilter, dateRange]);

  const fetchAllFiltered = async (): Promise<ActivityLog[]> => {
    const all: ActivityLog[] = [];
    let from = 0;
    const BATCH = 1000;
    let done = false;
    while (!done) {
      let q = buildQuery('*');
      q = q.order('created_at', { ascending: false }).range(from, from + BATCH - 1);
      const { data: rows } = await q;
      const items = (rows ?? []) as ActivityLog[];
      all.push(...items);
      if (items.length < BATCH) done = true;
      else from += BATCH;
    }
    return all;
  };


  const exportPDF = async () => {
    toast.info('Generating PDF…');
    const rows = await fetchAllFiltered();
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text('Strathmore Global Ventures — Super Admin Activity Log', 14, 16);
    doc.setFontSize(9);
    doc.text(`Generated: ${format(new Date(),'dd MMMM yyyy, HH:mm')}`, 14, 23);
    doc.text(`Filters: ${filterDesc}`, 14, 28);
    autoTable(doc, {
      startY: 34,
      head: [['Action','Module','Description','Record ID','IP','Date']],
      body: rows.map(r => [r.action_type, r.module, r.description.slice(0,60), r.record_id?.slice(0,12)||'—', r.ip_address||'—', format(new Date(r.created_at),'dd/MM/yy HH:mm')]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30,30,30] },
      didDrawPage: () => { doc.setFontSize(7); doc.text(`Page ${doc.getNumberOfPages()} — ${format(new Date(),'dd/MM/yyyy HH:mm')}`,14,doc.internal.pageSize.height-8); },
    });
    doc.save(`activity-log-${format(new Date(),'yyyy-MM-dd')}.pdf`);
    toast.success('PDF downloaded');
  };

  return (
    <div className="space-y-4">
      <ActivityDetailDrawer log={drawerLog} open={drawerOpen} onOpenChange={setDrawerOpen} />

      {/* Filters */}
      <Card className="border-border bg-card">
        <CardContent className="pt-4 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search description or record ID…" className="pl-9 h-9" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="w-[160px] h-9"><SelectValue placeholder="Action Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Actions</SelectItem>
                {['CREATE','UPDATE','DELETE','LOGIN','LOGOUT','PASSWORD_CHANGE'].map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={moduleFilter} onValueChange={setModuleFilter}>
              <SelectTrigger className="w-[150px] h-9"><SelectValue placeholder="Module" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Modules</SelectItem>
                {modules.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-9">
                  <Filter className="mr-1 h-3.5 w-3.5" />
                  {dateRange?.from ? `${format(dateRange.from,'MMM dd')} – ${dateRange.to ? format(dateRange.to,'MMM dd') : '…'}` : 'Date Range'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar mode="range" selected={dateRange} onSelect={setDateRange} numberOfMonths={1} className={cn('p-3 pointer-events-auto')} />
              </PopoverContent>
            </Popover>
            <Button variant="ghost" size="sm" className="h-9" onClick={resetFilters}><X className="mr-1 h-3.5 w-3.5" /> Reset</Button>
          </div>
        </CardContent>
      </Card>

      {/* Export */}
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={exportPDF}><Download className="mr-1.5 h-3.5 w-3.5" /> PDF</Button>
      </div>

      {/* Table */}
      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" onClick={fetchData}><RefreshCw className="mr-2 h-4 w-4" /> Retry</Button>
        </div>
      ) : loading ? (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}</div>
      ) : data.length === 0 ? (
        <div className="py-16 text-center">
          <Shield className="mx-auto h-10 w-10 text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">No activity logs found</p>
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Module</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="hidden md:table-cell">Record ID</TableHead>
                  <TableHead className="hidden lg:table-cell">IP Address</TableHead>
                  <TableHead>Date & Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map(row => (
                  <TableRow key={row.id} className="cursor-pointer transition-colors hover:bg-muted/50" onClick={() => { setDrawerLog(row); setDrawerOpen(true); }}>
                    <TableCell>
                      <Badge className={cn('text-[10px] px-1.5 py-0.5 font-mono', ACTION_COLORS[row.action_type] || ACTION_COLORS.LOGIN)}>
                        {row.action_type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">{row.module}</TableCell>
                    <TableCell className="text-sm max-w-[300px] truncate">{row.description}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      <TooltipProvider><Tooltip><TooltipTrigger asChild><span className="text-xs text-muted-foreground font-mono cursor-default">{row.record_id ? row.record_id.slice(0,10)+'…' : '—'}</span></TooltipTrigger><TooltipContent>{row.record_id || 'N/A'}</TooltipContent></Tooltip></TooltipProvider>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{row.ip_address || '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{format(new Date(row.created_at), 'dd/MM/yy HH:mm')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TablePagination
            page={page}
            totalPages={totalPages}
            totalItems={totalCount}
            startIndex={page * PAGE_SIZE}
            endIndex={Math.min((page + 1) * PAGE_SIZE, totalCount)}
            onPage={setPage}
            hasNext={page < totalPages - 1}
            hasPrev={page > 0}
          />
        </>
      )}
    </div>
  );
}
