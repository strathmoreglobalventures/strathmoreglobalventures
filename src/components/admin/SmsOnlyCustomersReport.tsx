import { useEffect, useState, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Copy, Phone, Smartphone, AlertTriangle, Search, MessageSquare, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

interface SmsCustomer {
  id: string;
  unique_id: number;
  full_name: string;
  business_name: string | null;
  email: string | null;
  whatsapp_number: string | null;
  mobile_number: string | null;
  contact_person_mobile: string | null;
  contact_person_whatsapp: string | null;
  paystack_dva_account_number: string | null;
  paystack_dva_bank_name: string | null;
  paystack_dva_account_name: string | null;
  estate_name?: string;
  street_name?: string;
  housing_number?: string;
  total_unpaid: number;
}

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 });
const PAGE_SIZE = 5;

const formatDvaName = (name: string | null, fullName: string | null) => {
  const base = (name || fullName || '').toUpperCase();
  if (!base) return '';
  return base.startsWith('STRATHMOREGLO/')
    ? base
    : `STRATHMOREGLO/${base.replace(/^STRATHMOREGLO\/?/i, '').trim()}`;
};

const buildSmsMessage = (c: SmsCustomer) => {
  const name = c.business_name || c.full_name;
  const id = String(c.unique_id).padStart(5, '0');
  let msg = `LAWMA Waste Bill - Strathmore Global Ventures\n\n`;
  msg += `Dear ${name}, Customer ID: ${id}\n\n`;
  msg += `Your outstanding waste bill is ${NGN.format(c.total_unpaid)}.\n`;
  msg += `A N200 processing fee applies to all payments.\n\n`;
  if (c.paystack_dva_account_number) {
    msg += `Pay via Dedicated Account:\n`;
    msg += `Bank: ${c.paystack_dva_bank_name}\n`;
    msg += `Account No: ${c.paystack_dva_account_number}\n`;
    msg += `Account Name: ${formatDvaName(c.paystack_dva_account_name, name)}\n\n`;
  }
  msg += `Pay online at sgvnigeria.com\n\n`;
  msg += `Enquiries: 08060799568, 08023123672`;
  return msg;
};

const SmsOnlyCustomersReport = () => {
  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<SmsCustomer[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        // Fetch all customers and filter client-side for "no email AND no whatsapp"
        // (PostgREST .or() doesn't compose two OR groups with AND between them cleanly)
        const { data: rawCustomers, error: cErr } = await supabase
          .from('customers')
          .select(`
            id, unique_id, full_name, business_name, email,
            whatsapp_number, mobile_number,
            contact_person_mobile, contact_person_whatsapp,
            paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name,
            housing_number_id,
            housing_numbers(number, streets(name, estates(name)))
          `);

        if (cErr) throw cErr;

        // Strict filter: no primary email AND no primary WhatsApp AND no contact-person WhatsApp
        const candidates = (rawCustomers || []).filter((c: any) => {
          const noEmail = !c.email || String(c.email).trim() === '';
          const noWa = !c.whatsapp_number || String(c.whatsapp_number).trim() === '';
          const noContactWa = !c.contact_person_whatsapp || String(c.contact_person_whatsapp).trim() === '';
          return noEmail && noWa && noContactWa;
        });

        if (candidates.length === 0) {
          setCustomers([]);
          return;
        }

        const ids = candidates.map((c: any) => c.id);

        const { data: bills } = await supabase
          .from('customer_bills')
          .select('customer_id, amount, paid_amount, status')
          .in('customer_id', ids)
          .neq('status', 'paid');

        const unpaidMap: Record<string, number> = {};
        (bills || []).forEach((b: any) => {
          const owed = Number(b.amount) - Number(b.paid_amount);
          if (owed > 0) unpaidMap[b.customer_id] = (unpaidMap[b.customer_id] || 0) + owed;
        });

        const enriched: SmsCustomer[] = candidates
          .filter((c: any) => (unpaidMap[c.id] || 0) > 0)
          .map((c: any) => ({
            id: c.id,
            unique_id: c.unique_id,
            full_name: c.full_name,
            business_name: c.business_name,
            email: c.email,
            whatsapp_number: c.whatsapp_number,
            mobile_number: c.mobile_number,
            contact_person_mobile: c.contact_person_mobile,
            contact_person_whatsapp: c.contact_person_whatsapp,
            paystack_dva_account_number: c.paystack_dva_account_number,
            paystack_dva_bank_name: c.paystack_dva_bank_name,
            paystack_dva_account_name: c.paystack_dva_account_name,
            estate_name: c.housing_numbers?.streets?.estates?.name,
            street_name: c.housing_numbers?.streets?.name,
            housing_number: c.housing_numbers?.number,
            total_unpaid: unpaidMap[c.id],
          }))
          .sort((a, b) => b.total_unpaid - a.total_unpaid);

        setCustomers(enriched);
      } catch (err: any) {
        console.error('Failed to load SMS-only customers:', err);
        toast.error('Failed to load SMS-only customers report');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(c =>
      c.full_name?.toLowerCase().includes(q) ||
      c.business_name?.toLowerCase().includes(q) ||
      String(c.unique_id).includes(q) ||
      c.mobile_number?.toLowerCase().includes(q) ||
      c.estate_name?.toLowerCase().includes(q) ||
      c.street_name?.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageData = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [totalPages, page]);

  const copyMessage = async (c: SmsCustomer) => {
    const msg = buildSmsMessage(c);
    try {
      await navigator.clipboard.writeText(msg);
      toast.success('SMS message copied — paste into your SMS app');
    } catch {
      toast.error('Could not copy. Long-press the message to copy manually.');
    }
  };

  const totalOutstanding = customers.reduce((s, c) => s + c.total_unpaid, 0);

  return (
    <Card className="border-warning/40 bg-warning/5">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <AlertTriangle className="h-5 w-5 text-warning" />
              SMS-Only Customers (Notify Manually)
            </CardTitle>
            <CardDescription className="mt-1">
              Customers with unpaid bills who have <strong>no email and no WhatsApp number</strong>.
              Copy the bill message below and send it to them via SMS using their mobile number.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="bg-warning/10 text-warning border-warning/40">
              {customers.length} customer{customers.length === 1 ? '' : 's'}
            </Badge>
            {totalOutstanding > 0 && (
              <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/40">
                {NGN.format(totalOutstanding)} owed
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-lg" />)}
          </div>
        ) : customers.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            <p>All customers with unpaid bills have an email or WhatsApp number on file.</p>
          </div>
        ) : (
          <>
            <div className="relative mb-3">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, ID, mobile, estate, street…"
                className="pl-8 h-9"
              />
            </div>

            <div className="space-y-3">
              {pageData.map((c) => {
                const sendablePhone = c.mobile_number || c.contact_person_mobile || '';
                const cleanedPhone = sendablePhone.replace(/[^0-9+]/g, '');
                const smsHref = cleanedPhone ? `sms:${cleanedPhone}?body=${encodeURIComponent(buildSmsMessage(c))}` : null;

                return (
                  <div key={c.id} className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {String(c.unique_id).padStart(5, '0')}
                          </Badge>
                          <p className="font-semibold text-sm">{c.business_name || c.full_name}</p>
                        </div>
                        {c.business_name && (
                          <p className="text-xs text-muted-foreground mt-0.5">Contact: {c.full_name}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground mt-1">
                          {[c.estate_name, c.street_name, c.housing_number && `House ${c.housing_number}`]
                            .filter(Boolean).join(' • ') || 'Address unavailable'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">Outstanding</p>
                        <p className="text-sm font-bold text-destructive">{NGN.format(c.total_unpaid)}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-muted-foreground" />
                        <span className="text-muted-foreground">Mobile:</span>
                        <span className="font-mono">{c.mobile_number || '—'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Smartphone className="h-3 w-3 text-muted-foreground" />
                        <span className="text-muted-foreground">Contact mobile:</span>
                        <span className="font-mono">{c.contact_person_mobile || '—'}</span>
                      </div>
                    </div>

                    <div className="rounded-md bg-muted/50 border border-border p-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1 font-semibold">
                        SMS message to send
                      </p>
                      <pre className="whitespace-pre-wrap text-[11px] font-sans text-foreground leading-relaxed max-h-40 overflow-auto">
{buildSmsMessage(c)}
                      </pre>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <Button
                        size="sm"
                        variant="default"
                        className="h-8 text-xs gap-1.5"
                        onClick={() => copyMessage(c)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy SMS
                      </Button>
                      {smsHref ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5"
                          asChild
                        >
                          <a href={smsHref}>
                            <MessageSquare className="h-3.5 w-3.5" />
                            Open SMS app
                          </a>
                        </Button>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-destructive border-destructive/40">
                          No mobile number on file
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
                <p className="text-xs text-muted-foreground">
                  Page {page} of {totalPages} ({filtered.length} result{filtered.length === 1 ? '' : 's'})
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={page === 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={page >= totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default SmsOnlyCustomersReport;
