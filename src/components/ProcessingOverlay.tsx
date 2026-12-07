import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, CreditCard, CheckCircle2, XCircle, Clock } from 'lucide-react';

type PaymentStatus = 'processing' | 'success' | 'failed' | 'pending';

interface ProcessingOverlayProps {
  isVisible: boolean;
  message?: string;
  status?: PaymentStatus;
  subMessage?: string;
}

const ProcessingOverlay = ({ 
  isVisible, 
  message = "Processing...", 
  status = 'processing',
  subMessage 
}: ProcessingOverlayProps) => {
  const getStatusConfig = () => {
    switch (status) {
      case 'success':
        return {
          icon: CheckCircle2,
          iconColor: 'text-accent',
          bgGlow: 'from-accent/20 to-accent/5',
          spinnerColor: 'border-accent',
          title: 'Payment Successful!',
          subtitle: subMessage || 'Your payment has been processed',
        };
      case 'failed':
        return {
          icon: XCircle,
          iconColor: 'text-destructive',
          bgGlow: 'from-destructive/20 to-destructive/5',
          spinnerColor: 'border-destructive',
          title: 'Payment Failed',
          subtitle: subMessage || 'Please try again',
        };
      case 'pending':
        return {
          icon: Clock,
          iconColor: 'text-warning',
          bgGlow: 'from-warning/20 to-warning/5',
          spinnerColor: 'border-warning',
          title: 'Payment Pending',
          subtitle: subMessage || 'Waiting for confirmation',
        };
      default:
        return {
          icon: CreditCard,
          iconColor: 'text-primary',
          bgGlow: 'from-primary/20 to-primary/5',
          spinnerColor: 'border-primary',
          title: message,
          subtitle: subMessage || 'Please wait while we process your request',
        };
    }
  };

  const config = getStatusConfig();
  const Icon = config.icon;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed inset-0 z-[100] flex items-center justify-center"
        >
          {/* Backdrop with blur */}
          <motion.div
            initial={{ backdropFilter: 'blur(0px)' }}
            animate={{ backdropFilter: 'blur(8px)' }}
            exit={{ backdropFilter: 'blur(0px)' }}
            className="absolute inset-0 bg-background/80"
          />
          
          {/* Content */}
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative z-10"
          >
            {/* Glow effect */}
            <motion.div
              animate={{
                scale: [1, 1.2, 1],
                opacity: [0.5, 0.8, 0.5],
              }}
              transition={{
                duration: 2,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className={`absolute inset-0 -m-8 rounded-full bg-gradient-radial ${config.bgGlow} blur-2xl`}
            />
            
            <div className="relative glass-strong rounded-2xl p-8 border border-border/50 shadow-2xl max-w-sm mx-4">
              {/* Icon with animation */}
              <div className="flex justify-center mb-6">
                <div className="relative">
                  {status === 'processing' && (
                    <>
                      {/* Spinning ring */}
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                        className={`absolute inset-0 w-20 h-20 rounded-full border-4 border-transparent ${config.spinnerColor} border-t-4`}
                        style={{ borderTopColor: 'currentColor' }}
                      />
                      {/* Pulsing background */}
                      <motion.div
                        animate={{ scale: [1, 1.1, 1] }}
                        transition={{ duration: 1.5, repeat: Infinity }}
                        className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center"
                      >
                        <Icon className={`h-10 w-10 ${config.iconColor}`} />
                      </motion.div>
                    </>
                  )}
                  
                  {status === 'success' && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', damping: 15, stiffness: 200 }}
                      className="w-20 h-20 rounded-full bg-accent/20 flex items-center justify-center"
                    >
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ delay: 0.2 }}
                      >
                        <Icon className={`h-10 w-10 ${config.iconColor}`} />
                      </motion.div>
                    </motion.div>
                  )}
                  
                  {status === 'failed' && (
                    <motion.div
                      initial={{ scale: 0, rotate: -180 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', damping: 15, stiffness: 200 }}
                      className="w-20 h-20 rounded-full bg-destructive/20 flex items-center justify-center"
                    >
                      <Icon className={`h-10 w-10 ${config.iconColor}`} />
                    </motion.div>
                  )}
                  
                  {status === 'pending' && (
                    <motion.div
                      animate={{ rotate: [0, 10, -10, 0] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="w-20 h-20 rounded-full bg-warning/20 flex items-center justify-center"
                    >
                      <Icon className={`h-10 w-10 ${config.iconColor}`} />
                    </motion.div>
                  )}
                </div>
              </div>
              
              {/* Text */}
              <div className="text-center">
                <motion.h3
                  key={config.title}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-xl font-bold font-display mb-2"
                >
                  {config.title}
                </motion.h3>
                <motion.p
                  key={config.subtitle}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.1 }}
                  className="text-sm text-muted-foreground"
                >
                  {config.subtitle}
                </motion.p>
              </div>
              
              {/* Progress dots for processing */}
              {status === 'processing' && (
                <div className="flex justify-center gap-1 mt-4">
                  {[0, 1, 2].map((i) => (
                    <motion.div
                      key={i}
                      animate={{
                        scale: [1, 1.3, 1],
                        opacity: [0.5, 1, 0.5],
                      }}
                      transition={{
                        duration: 1,
                        repeat: Infinity,
                        delay: i * 0.2,
                      }}
                      className="w-2 h-2 rounded-full bg-primary"
                    />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ProcessingOverlay;
