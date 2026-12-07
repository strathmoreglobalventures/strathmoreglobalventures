import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, AlertTriangle, Loader2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface PasswordConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
  title: string;
  description: string;
  confirmText?: string;
  variant?: 'destructive' | 'primary';
  amount?: number;
  customerName?: string;
  /** Extra details recorded in the password audit log. */
  auditDetails?: Record<string, unknown>;
}

export const PasswordConfirmDialog = ({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmText = 'Confirm',
  variant = 'destructive',
  amount,
  customerName,
  auditDetails,
}: PasswordConfirmDialogProps) => {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (!password) {
      setError('Please enter your password');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Verify against the Admin login password on the server; the attempt is audit-logged.
      const { data, error: vErr } = await supabase.functions.invoke('verify-admin-password', {
        body: {
          password,
          action: title,
          details: { description, customer_name: customerName ?? null, amount: amount ?? null, ...(auditDetails ?? {}) },
        },
      });

      if (vErr || !data?.success) {
        setError('Incorrect password. Please try again.');
        setLoading(false);
        return;
      }

      // Password verified, proceed with action
      await onConfirm();
      setPassword('');
      onOpenChange(false);
    } catch (err) {
      console.error('Confirmation error:', err);
      toast.error('An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setPassword('');
    setError('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md glass-strong">
        <DialogHeader>
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
            className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-2 ${
              variant === 'primary' ? 'bg-primary/20' : 'bg-destructive/20'
            }`}
          >
            {variant === 'primary' 
              ? <ShieldCheck className="h-8 w-8 text-primary" />
              : <AlertTriangle className="h-8 w-8 text-destructive" />
            }
          </motion.div>
          <DialogTitle className="text-center text-xl font-display">{title}</DialogTitle>
          <DialogDescription className="text-center">{description}</DialogDescription>
        </DialogHeader>

        {amount !== undefined && customerName && (
          <motion.div
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.1 }}
            className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-center"
          >
            <p className="text-sm text-muted-foreground">Refund Amount</p>
            <p className="text-2xl font-bold font-display text-destructive">
              ₦{amount.toLocaleString()}
            </p>
            <p className="text-sm text-muted-foreground mt-1">to {customerName}</p>
          </motion.div>
        )}

        <motion.div
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="password" className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-muted-foreground" />
              Enter the admin login password to confirm
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
                className="h-12 pr-10"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            <AnimatePresence>
              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className="text-sm text-destructive"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        <DialogFooter className="flex gap-2 sm:gap-2">
          <Button variant="outline" onClick={handleClose} disabled={loading} className="flex-1">
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={loading || !password}
            className={`flex-1 ${variant === 'primary' ? 'bg-primary hover:bg-primary/90 text-primary-foreground' : 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'}`}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PasswordConfirmDialog;
