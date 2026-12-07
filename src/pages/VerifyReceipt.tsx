import { useEffect, useState, FormEvent } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { format } from 'date-fns';
import { CheckCircle2, XCircle, Search, ShieldCheck, Loader2, MapPin, Calendar, Hash, CreditCard, User, Building2, RotateCcw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import Seo from '@/components/Seo';

interface ReceiptData {
  status: string;
  amount: number;
  transaction_fee: number;
  total_paid: number;
  paid_at: string | null;
  created_at: string;
  paystack_reference: string | null;
  billing_period: string;
  customer_display_name: string;
  customer_address: string | null;
  customer_phone_masked: string | null;
  customer_email_masked: string | null;
  customer_unique_id: string | null;
  receipt_id: string;
  payment_channel: string;
  allocation_months?: Array<{ month: string; label: string; amount: number; status?: string }> | null;
  remaining_months?: Array<{ month: string; label: string; outstanding: number }> | null;
}

const NGN = (n: number) => `\u20A6${(n ?? 0).toLocaleString()}`;

export default function VerifyReceipt() {
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState<boolean>(!!token);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<ReceiptData | null>(null);
  const [lookupId, setLookupId] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancel = false;
    (async () => {
      setLoading(true); setNotFound(false);
      const { data: rows, error } = await (supabase as any).rpc('get_receipt_verification', { _token: token });
      if (cancel) return;
      if (error || !rows || (Array.isArray(rows) && rows.length === 0)) {
        setNotFound(true); setData(null);
      } else {
        setData(Array.isArray(rows) ? rows[0] : rows);
      }
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [token]);

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const q = lookupId.trim().toUpperCase();
    if (!q) return;
    setLookupBusy(true); setLookupError(null);
    const { data: tok, error } = await (supabase as any).rpc('lookup_receipt_by_id', { _receipt_id: q });
    setLookupBusy(false);
    if (error || !tok) {
      setLookupError('No receipt found with that ID. Please check and try again.');
      return;
    }
    navigate(`/verify-receipt/${tok}`);
  };

  const isGenuine = data && (data.status === 'paid' || data.status === 'refunded');
  const isRefunded = data?.status === 'refunded';

  return (
    <>
      <Seo title="Verify Receipt | Strathmore Global Ventures" path="/verify-receipt" noindex />
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-emerald-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 py-6 px-4">
        <div className="mx-auto max-w-2xl">
          <div className="mb-6 flex items-center justify-center gap-2 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-6 w-6" />
            <div className="text-center">
              <h1 className="text-lg font-bold">Receipt Verification</h1>
              <p className="text-xs text-muted-foreground">Strathmore Global Ventures &middot; LAWMA PSP</p>
            </div>
          </div>

          {loading && (
            <Card><CardContent className="py-14 flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
              <p className="text-sm text-muted-foreground">Verifying receipt…</p>
            </CardContent></Card>
          )}

          {!loading && notFound && (
            <Card className="border-destructive/40">
              <CardContent className="py-10 flex flex-col items-center gap-3 text-center">
                <XCircle className="h-12 w-12 text-destructive" />
                <h2 className="text-xl font-bold text-destructive">Receipt Not Found</h2>
                <p className="text-sm text-muted-foreground max-w-sm">
                  The verification link is invalid or has been tampered with. This receipt cannot be confirmed as genuine.
                </p>
                <Link to="/verify-receipt"><Button variant="outline" size="sm" className="mt-2">Search by Receipt ID</Button></Link>
              </CardContent>
            </Card>
          )}

          {!loading && data && (
            <Card className={`border-2 shadow-lg ${isRefunded ? 'border-orange-400' : 'border-emerald-500'}`}>
              <CardHeader className={`text-center py-6 ${isRefunded ? 'bg-orange-50 dark:bg-orange-950/30' : 'bg-emerald-50 dark:bg-emerald-950/30'}`}>
                {isRefunded ? (
                  <>
                    <RotateCcw className="h-14 w-14 text-orange-600 mx-auto mb-2" />
                    <Badge className="bg-orange-600 hover:bg-orange-600 text-white text-base px-4 py-1">REFUNDED</Badge>
                    <p className="text-xs text-muted-foreground mt-2">This payment was refunded to the customer.</p>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto mb-2" />
                    <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-base px-4 py-1">VERIFIED &middot; GENUINE</Badge>
                    <p className="text-xs text-muted-foreground mt-2">This receipt is authentic and issued by Strathmore Global Ventures.</p>
                  </>
                )}
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <div className="rounded-lg bg-muted/40 p-4 text-center">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Amount Paid</p>
                  <p className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400">{NGN(data.total_paid)}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {NGN(data.amount)} bill + {NGN(data.transaction_fee)} transaction fee
                  </p>
                </div>

                <div className="grid gap-3 text-sm">
                  <Row icon={Hash} label="Receipt ID" value={data.receipt_id} mono />
                  <Row icon={User} label="Customer" value={data.customer_display_name} />
                  {data.customer_unique_id && <Row icon={Building2} label="Customer ID" value={data.customer_unique_id} mono />}
                  {data.customer_address && <Row icon={MapPin} label="Service Address" value={data.customer_address} />}
                  <Row icon={Calendar} label="Billing Period" value={data.billing_period} />
                  {data.paid_at && <Row icon={Calendar} label="Payment Date" value={format(new Date(data.paid_at), 'MMM d, yyyy • h:mm a')} />}
                  <Row icon={CreditCard} label="Channel" value={data.payment_channel} />
                  {data.paystack_reference && <Row icon={Hash} label="Transaction Ref" value={data.paystack_reference} mono small />}
                  {data.customer_phone_masked && <Row icon={User} label="Phone" value={data.customer_phone_masked} />}
                  {data.customer_email_masked && <Row icon={User} label="Email" value={data.customer_email_masked} />}
                </div>

                {Array.isArray(data.allocation_months) && data.allocation_months.length > 0 && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Month(s) This Payment Covered</p>
                    {data.allocation_months.map((m) => (
                      <div key={m.month} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{m.label}{m.status === 'partial' ? ' (part payment)' : ''}</span>
                        <span className="font-semibold">{NGN(Number(m.amount))}</span>
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(data.remaining_months) && data.remaining_months.length > 0 && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">Month(s) Still Outstanding</p>
                    {data.remaining_months.map((m) => (
                      <div key={m.month} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{m.label}</span>
                        <span className="font-semibold">{NGN(Number(m.outstanding))}</span>
                      </div>
                    ))}
                  </div>
                )}


                <div className="text-[10px] text-muted-foreground text-center pt-3 border-t">
                  Phone and email are partially masked for privacy. Full name and service address are shown for bank/KYC verification.
                </div>
              </CardContent>
            </Card>
          )}

          {!loading && !token && (
            <Card>
              <CardHeader className="text-center pb-3">
                <Search className="h-8 w-8 text-emerald-600 mx-auto mb-1" />
                <h2 className="text-base font-semibold">Verify a Receipt Manually</h2>
                <p className="text-xs text-muted-foreground">Enter the Receipt ID printed on the PDF (e.g. SGV-2026-A1B2C3)</p>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleLookup} className="flex gap-2">
                  <Input value={lookupId} onChange={(e) => setLookupId(e.target.value)} placeholder="SGV-2026-XXXXXX" className="uppercase" />
                  <Button type="submit" disabled={lookupBusy || !lookupId.trim()}>
                    {lookupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify'}
                  </Button>
                </form>
                {lookupError && <p className="text-xs text-destructive mt-2">{lookupError}</p>}
              </CardContent>
            </Card>
          )}

          <p className="text-center text-[11px] text-muted-foreground mt-6">
            &copy; {new Date().getFullYear()} Strathmore Global Ventures &middot; Official LAWMA PSP for Lagos
          </p>
        </div>
      </div>
    </>
  );
}

function Row({ icon: Icon, label, value, mono, small }: { icon: any; label: string; value: string; mono?: boolean; small?: boolean }) {
  return (
    <div className="flex items-start gap-3 border-b border-border/50 pb-2 last:border-0">
      <Icon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={`font-semibold break-words ${mono ? 'font-mono' : ''} ${small ? 'text-xs' : ''}`}>{value}</p>
      </div>
    </div>
  );
}
