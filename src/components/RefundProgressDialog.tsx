import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CheckCircle2, XCircle, Loader2, ArrowRight, AlertTriangle, Wallet } from 'lucide-react';

interface RefundProgressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: 'processing' | 'verifying' | 'crediting' | 'completed' | 'error';
  amount?: number;
  customerName?: string;
  errorMessage?: string;
}

const steps = [
  { id: 'processing', label: 'Initiating Refund', description: 'Sending refund request to Paystack' },
  { id: 'verifying', label: 'Verifying Transaction', description: 'Confirming original payment details' },
  { id: 'crediting', label: 'Crediting Account', description: 'Transferring funds to customer' },
  { id: 'completed', label: 'Refund Complete', description: 'Customer has been credited' },
];

export const RefundProgressDialog = ({
  open,
  onOpenChange,
  status,
  amount,
  customerName,
  errorMessage,
}: RefundProgressDialogProps) => {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (status === 'processing') setCurrentStep(0);
    else if (status === 'verifying') setCurrentStep(1);
    else if (status === 'crediting') setCurrentStep(2);
    else if (status === 'completed') setCurrentStep(3);
  }, [status]);

  const getStepStatus = (stepIndex: number) => {
    if (status === 'error') {
      if (stepIndex < currentStep) return 'completed';
      if (stepIndex === currentStep) return 'error';
      return 'pending';
    }
    if (stepIndex < currentStep) return 'completed';
    if (stepIndex === currentStep) return 'active';
    return 'pending';
  };

  const progressPercentage = status === 'error' ? (currentStep / steps.length) * 100 : ((currentStep + 1) / steps.length) * 100;

  const isInsufficientBalance = errorMessage?.toLowerCase().includes('insufficient balance');
  const isRefundAlreadyExists = errorMessage?.toLowerCase().includes('refund already exist');

  return (
    <Dialog open={open} onOpenChange={status === 'completed' || status === 'error' ? onOpenChange : () => {}}>
      <DialogContent className="sm:max-w-lg glass-strong border-border/50">
        <DialogHeader>
          <DialogTitle className="text-center text-xl font-display">
            {status === 'error' ? 'Refund Failed' : status === 'completed' ? 'Refund Successful' : 'Processing Refund'}
          </DialogTitle>
        </DialogHeader>

        {amount !== undefined && customerName && (
          <motion.div
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.1 }}
            className={`p-4 rounded-xl text-center ${
              status === 'error' 
                ? 'bg-destructive/10 border border-destructive/20' 
                : status === 'completed'
                ? 'bg-accent/10 border border-accent/20'
                : 'bg-primary/10 border border-primary/20'
            }`}
          >
            <p className="text-sm text-muted-foreground">Refund Amount</p>
            <p className={`text-2xl font-bold font-display ${
              status === 'error' ? 'text-destructive' : status === 'completed' ? 'text-accent' : 'text-primary'
            }`}>
              ₦{amount.toLocaleString()}
            </p>
            <p className="text-sm text-muted-foreground mt-1">to {customerName}</p>
          </motion.div>
        )}

        {/* Error State with Helpful Message */}
        {status === 'error' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="space-y-4"
          >
            <div className="flex flex-col items-center p-6 rounded-xl bg-destructive/10 border border-destructive/20">
              {isRefundAlreadyExists ? (
                <>
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 200 }}
                    className="w-16 h-16 rounded-full bg-blue-500/20 flex items-center justify-center mb-4"
                  >
                    <CheckCircle2 className="h-8 w-8 text-blue-500" />
                  </motion.div>
                  <h3 className="text-lg font-semibold text-blue-500 mb-2">Refund Already Processed</h3>
                  <p className="text-sm text-muted-foreground text-center mb-4">
                    A refund has already been initiated for this transaction with Paystack.
                  </p>
                  <div className="w-full p-4 rounded-lg bg-muted/30 border border-border/50">
                    <p className="text-sm font-medium mb-2 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-blue-500" />
                      What this means:
                    </p>
                    <ul className="text-sm text-muted-foreground space-y-2 list-disc list-inside">
                      <li>The refund is already being processed by Paystack</li>
                      <li>The customer should receive their funds within 5-10 business days</li>
                      <li>No further action is needed from your side</li>
                    </ul>
                  </div>
                </>
              ) : isInsufficientBalance ? (
                <>
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 200 }}
                    className="w-16 h-16 rounded-full bg-warning/20 flex items-center justify-center mb-4"
                  >
                    <Wallet className="h-8 w-8 text-warning" />
                  </motion.div>
                  <h3 className="text-lg font-semibold text-warning mb-2">Insufficient Paystack Balance</h3>
                  <p className="text-sm text-muted-foreground text-center mb-4">
                    Your Paystack account doesn't have enough balance to process this refund.
                  </p>
                  <div className="w-full p-4 rounded-lg bg-muted/30 border border-border/50">
                    <p className="text-sm font-medium mb-2 flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-warning" />
                      How to fix this:
                    </p>
                    <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
                      <li>Log in to your Paystack dashboard</li>
                      <li>Add funds to your balance or wait for more payments</li>
                      <li>Return here and try the refund again</li>
                    </ol>
                  </div>
                </>
              ) : (
                <>
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 200 }}
                    className="w-16 h-16 rounded-full bg-destructive/20 flex items-center justify-center mb-4"
                  >
                    <XCircle className="h-8 w-8 text-destructive" />
                  </motion.div>
                  <p className="text-sm text-destructive text-center">{errorMessage || 'An error occurred while processing the refund'}</p>
                </>
              )}
            </div>

            <Button
              onClick={() => onOpenChange(false)}
              className="w-full"
              variant="outline"
            >
              Close
            </Button>
          </motion.div>
        )}

        {/* Progress Steps - Only show when not in error state */}
        {status !== 'error' && (
          <>
            {/* Progress Bar */}
            <div className="relative mt-4">
              <div className="h-2 bg-muted/50 rounded-full overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${
                    status === 'completed' ? 'bg-accent' : 'gradient-primary'
                  }`}
                  initial={{ width: '0%' }}
                  animate={{ width: `${progressPercentage}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                />
              </div>
              {/* Animated pulse on the progress edge */}
              {status !== 'completed' && (
                <motion.div
                  className="absolute top-0 h-2 w-4 bg-white/50 rounded-full blur-sm"
                  animate={{
                    left: [`${progressPercentage - 2}%`, `${progressPercentage}%`],
                    opacity: [0, 1, 0],
                  }}
                  transition={{ duration: 1, repeat: Infinity }}
                />
              )}
            </div>

            {/* Steps */}
            <div className="space-y-3 mt-6">
              {steps.map((step, index) => {
                const stepStatus = getStepStatus(index);
                return (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: index * 0.1 }}
                    className={`flex items-center gap-4 p-3 rounded-xl transition-all duration-300 ${
                      stepStatus === 'active'
                        ? 'bg-primary/10 border border-primary/30'
                        : stepStatus === 'completed'
                        ? 'bg-accent/10 border border-accent/30'
                        : 'bg-muted/20 border border-transparent'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 ${
                        stepStatus === 'active'
                          ? 'bg-primary text-white'
                          : stepStatus === 'completed'
                          ? 'bg-accent text-white'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {stepStatus === 'completed' ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : stepStatus === 'active' ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <span className="text-sm font-medium">{index + 1}</span>
                      )}
                    </div>
                    <div className="flex-1">
                      <p className={`font-medium ${stepStatus === 'pending' ? 'text-muted-foreground' : ''}`}>
                        {step.label}
                      </p>
                      <p className="text-sm text-muted-foreground">{step.description}</p>
                    </div>
                    {stepStatus === 'active' && (
                      <motion.div
                        animate={{ x: [0, 5, 0] }}
                        transition={{ duration: 1, repeat: Infinity }}
                      >
                        <ArrowRight className="h-5 w-5 text-primary" />
                      </motion.div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </>
        )}

        {/* Success State */}
        {status === 'completed' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center pt-4"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 200, delay: 0.2 }}
              className="w-20 h-20 rounded-full bg-accent/20 flex items-center justify-center mb-4"
            >
              <CheckCircle2 className="h-10 w-10 text-accent" />
            </motion.div>
            <p className="text-center text-muted-foreground mb-4">
              The refund has been successfully processed. The customer will receive the funds shortly.
            </p>
            <Button
              onClick={() => onOpenChange(false)}
              className="gradient-accent hover:opacity-90"
            >
              Done
            </Button>
          </motion.div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default RefundProgressDialog;
