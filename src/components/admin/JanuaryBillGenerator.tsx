import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CalendarPlus, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface Props {
  customerId: string;
  customerName: string;
  onGenerated?: () => void;
}

export default function JanuaryBillGenerator({ customerId, customerName, onGenerated }: Props) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!password) {
      toast.error('Password required');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-single-customer-bill', {
        body: { customerId, billingMonth: '2026-01', password },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed');
      toast.success(`January 2026 bill generated for ${customerName}`);
      setOpen(false);
      setPassword('');
      onGenerated?.();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to generate bill');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-amber-600 hover:bg-amber-500/10"
            onClick={() => setOpen(true)}
          >
            <CalendarPlus className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>Generate January 2026 bill for this customer</p>
        </TooltipContent>
      </Tooltip>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setPassword(''); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Generate January 2026 Bill</DialogTitle>
            <DialogDescription>
              This will create a January 2026 bill only for <strong>{customerName}</strong>. Enter the admin login password to continue.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="jan-bill-password">Password</Label>
            <Input
              id="jan-bill-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={loading}>Cancel</Button>
            <Button onClick={submit} disabled={loading}>
              {loading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Generating...</> : 'Generate bill'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
