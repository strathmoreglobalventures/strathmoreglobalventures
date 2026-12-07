import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Beaker, FileDown, Lock, Eye, EyeOff } from 'lucide-react';
import PaymentReceipt from '@/components/PaymentReceipt';
import type { Customer } from '@/components/admin/CustomerManager';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

interface Props {
  devCustomer: Customer | null;
  /** Render compact inline trigger (icon button) instead of the standalone card. */
  compact?: boolean;
}


const nowIsoMinute = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const DevTestReceiptCard = ({ devCustomer, compact = false }: Props) => {
  // Password gate
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwd, setPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Form & preview
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receiptPayload, setReceiptPayload] = useState<any>(null);

  // Form fields
  const [customerName, setCustomerName] = useState(devCustomer?.full_name || 'Mr Developer Test');
  const [customerId, setCustomerId] = useState<string>(devCustomer?.unique_id?.toString() || '10113');
  const [customerEmail, setCustomerEmail] = useState(devCustomer?.email || '');
  const [customerAddress, setCustomerAddress] = useState('No 1, Test street, Test estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.');
  const [creditedAmount, setCreditedAmount] = useState<string>('5000');
  const [status, setStatus] = useState<'paid' | 'pending' | 'refunded'>('paid');
  const [reference, setReference] = useState<string>(`TEST_${Date.now()}`);
  const [channelHint, setChannelHint] = useState<'dva' | 'checkout' | 'direct' | 'advance' | 'custom'>('dva');
  const [customRefPrefix, setCustomRefPrefix] = useState<string>('');
  const [paidAt, setPaidAt] = useState<string>(nowIsoMinute());
  const [createdAt, setCreatedAt] = useState<string>(nowIsoMinute());
  const [refundedAt, setRefundedAt] = useState<string>('');
  const [balanceBefore, setBalanceBefore] = useState<string>('5000');
  const [balanceAfter, setBalanceAfter] = useState<string>('0');
  const [creditBalance, setCreditBalance] = useState<string>('0');
  const [lastPaymentDate, setLastPaymentDate] = useState<string>('');

  const buildReference = (): string => {
    if (channelHint === 'custom') return customRefPrefix || reference;
    const prefix =
      channelHint === 'dva' ? 'DVA_' :
      channelHint === 'checkout' ? 'BILL_' :
      channelHint === 'advance' ? 'ADV_' :
      'pay_';
    return reference.startsWith(prefix) ? reference : `${prefix}${reference}`;
  };

  const requestOpen = () => {
    setPwd('');
    setPwdError('');
    setShowPwd(false);
    setPwdOpen(true);
  };

  const verifyPassword = async () => {
    const { data, error } = await supabase.functions.invoke('verify-admin-password', {
      body: { password: pwd, action: 'Open test receipt generator', details: { customer_unique_id: customerId } },
    });
    if (error || !data?.success) {
      setPwdError('Incorrect password.');
      return;
    }
    setPwdOpen(false);
    setPwd('');
    setOpen(true);
  };

  const handleGenerate = () => {
    const payload = {
      payment: {
        id: crypto.randomUUID(),
        amount: Number(creditedAmount) || 0,
        status,
        created_at: new Date(createdAt).toISOString(),
        paid_at: status === 'paid' && paidAt ? new Date(paidAt).toISOString() : null,
        refunded_at: status === 'refunded' && refundedAt ? new Date(refundedAt).toISOString() : null,
        paystack_reference: buildReference(),
      },
      customerName,
      customerEmail: customerEmail || undefined,
      customerId: Number(customerId) || undefined,
      customerAddress: customerAddress || undefined,
      balanceBefore: balanceBefore !== '' ? Number(balanceBefore) : undefined,
      balanceAfter: balanceAfter !== '' ? Number(balanceAfter) : undefined,
      lastPaymentDate: lastPaymentDate ? new Date(lastPaymentDate).toISOString() : null,
      creditBalance: creditBalance !== '' ? Number(creditBalance) : 0,
    };
    setReceiptPayload(payload);
    setOpen(false);
    setPreviewOpen(true);
    toast.success('Test receipt generated.');
  };

  return (
    <>
      {compact ? (
        <Button
          size="sm"
          variant="outline"
          onClick={requestOpen}
          className="gap-1.5 h-7 text-[11px] border-amber-500/50 text-amber-600 hover:bg-amber-500/10 hover:text-amber-600"
          title="Generate Test Receipt (developer-only)"
        >
          <Beaker className="h-3.5 w-3.5" />
          Test Receipt
        </Button>
      ) : (
        <Button
          size="sm"
          onClick={requestOpen}
          className="gap-1.5 bg-amber-500 hover:bg-amber-500/90 text-amber-950"
        >
          <FileDown className="h-3.5 w-3.5" />
          Generate Test Receipt
        </Button>
      )}

      {/* Password gate */}
      <Dialog open={pwdOpen} onOpenChange={(v) => { if (!v) { setPwd(''); setPwdError(''); } setPwdOpen(v); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-amber-500" />
              Developer Access Required
            </DialogTitle>
            <DialogDescription>
              Enter the admin login password to access the test receipt generator.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="dev-pwd">Password</Label>
            <div className="relative">
              <Input
                id="dev-pwd"
                type={showPwd ? 'text' : 'password'}
                value={pwd}
                onChange={(e) => { setPwd(e.target.value); setPwdError(''); }}
                onKeyDown={(e) => e.key === 'Enter' && verifyPassword()}
                placeholder="••••••••"
                autoFocus
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {pwdError && <p className="text-xs text-destructive">{pwdError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwdOpen(false)}>Cancel</Button>
            <Button onClick={verifyPassword} disabled={!pwd} className="bg-amber-500 hover:bg-amber-500/90 text-amber-950">
              Unlock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Form Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Beaker className="h-5 w-5 text-amber-500" />
              Generate Test Receipt
            </DialogTitle>
            <DialogDescription>
              Fill in any details. This generates a downloadable receipt for testing only — no real data is saved.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Customer Name</Label>
              <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Customer ID</Label>
              <Input value={customerId} onChange={(e) => setCustomerId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="optional" />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="refunded">Refunded</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Address</Label>
              <Textarea value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} rows={2} />
            </div>
            <div className="space-y-1.5">
              <Label>Amount Credited (₦) — fee of ₦200 is added automatically</Label>
              <Input type="number" value={creditedAmount} onChange={(e) => setCreditedAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Channel</Label>
              <Select value={channelHint} onValueChange={(v: any) => setChannelHint(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dva">Virtual Account (DVA_)</SelectItem>
                  <SelectItem value="checkout">Paystack Checkout (BILL_)</SelectItem>
                  <SelectItem value="direct">Paystack Direct (pay_)</SelectItem>
                  <SelectItem value="advance">Advance Payment (ADV_)</SelectItem>
                  <SelectItem value="custom">Custom Reference</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>{channelHint === 'custom' ? 'Custom Reference' : 'Reference Suffix'}</Label>
              <Input
                value={channelHint === 'custom' ? customRefPrefix : reference}
                onChange={(e) => channelHint === 'custom' ? setCustomRefPrefix(e.target.value) : setReference(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Created At</Label>
              <Input type="datetime-local" value={createdAt} onChange={(e) => setCreatedAt(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Paid At</Label>
              <Input type="datetime-local" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} disabled={status !== 'paid'} />
            </div>
            {status === 'refunded' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Refunded At</Label>
                <Input type="datetime-local" value={refundedAt} onChange={(e) => setRefundedAt(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Balance Before (₦)</Label>
              <Input type="number" value={balanceBefore} onChange={(e) => setBalanceBefore(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Balance After (₦)</Label>
              <Input type="number" value={balanceAfter} onChange={(e) => setBalanceAfter(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Credit Balance (₦)</Label>
              <Input type="number" value={creditBalance} onChange={(e) => setCreditBalance(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Previous Payment Date</Label>
              <Input type="datetime-local" value={lastPaymentDate} onChange={(e) => setLastPaymentDate(e.target.value)} />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleGenerate} className="bg-amber-500 hover:bg-amber-500/90 text-amber-950 gap-1.5">
              <FileDown className="h-4 w-4" />
              Preview & Download
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {receiptPayload && (
        <PaymentReceipt
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          payment={receiptPayload.payment}
          customerName={receiptPayload.customerName}
          customerEmail={receiptPayload.customerEmail}
          customerId={receiptPayload.customerId}
          customerAddress={receiptPayload.customerAddress}
          balanceBefore={receiptPayload.balanceBefore}
          balanceAfter={receiptPayload.balanceAfter}
          lastPaymentDate={receiptPayload.lastPaymentDate}
          creditBalance={receiptPayload.creditBalance}
        />
      )}
    </>
  );
};

export default DevTestReceiptCard;
