import { useCallback, useRef } from 'react';

const PAYSTACK_PUBLIC_KEY = 'pk_live_ff661277258475bfd3767a2680ab99a5e9ae5dff';

interface PaystackInlineOptions {
  email: string;
  amount: number; // in kobo
  reference: string;
  accessCode?: string; // from backend initialize
  onSuccess: (reference: string) => void;
  onClose: () => void;
  metadata?: Record<string, unknown>;
}

// Dynamically load Paystack inline script
let paystackScriptLoaded = false;
let paystackScriptPromise: Promise<void> | null = null;

function loadPaystackScript(): Promise<void> {
  if (paystackScriptLoaded) return Promise.resolve();
  if (paystackScriptPromise) return paystackScriptPromise;

  paystackScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v2/inline.js';
    script.async = true;
    script.onload = () => {
      paystackScriptLoaded = true;
      resolve();
    };
    script.onerror = () => reject(new Error('Failed to load Paystack'));
    document.head.appendChild(script);
  });

  return paystackScriptPromise;
}

// Defer preloading the script until the browser is idle — keeps it off the critical path
if (typeof window !== 'undefined') {
  const schedule = (cb: () => void) =>
    typeof (window as any).requestIdleCallback === 'function'
      ? (window as any).requestIdleCallback(cb, { timeout: 3000 })
      : setTimeout(cb, 1500);
  schedule(() => { loadPaystackScript().catch(() => {}); });
}

export function usePaystackInline() {
  const popupRef = useRef<any>(null);

  const openPaystack = useCallback(async (options: PaystackInlineOptions) => {
    await loadPaystackScript();

    const PaystackPop = (window as any).PaystackPop;
    if (!PaystackPop) {
      throw new Error('Paystack SDK not available');
    }

    popupRef.current = new PaystackPop();

    const callbacks = {
      onSuccess: (transaction: any) => {
        options.onSuccess(transaction.reference || options.reference);
      },
      onCancel: () => {
        options.onClose();
      },
    };

    // Prefer access_code (server-initialized) for security; fallback to key-based
    if (options.accessCode) {
      popupRef.current.resumeTransaction({
        accessCode: options.accessCode,
        ...callbacks,
      });
    } else {
      popupRef.current.newTransaction({
        key: PAYSTACK_PUBLIC_KEY,
        email: options.email,
        amount: options.amount,
        ref: options.reference,
        metadata: options.metadata || {},
        ...callbacks,
      });
    }
  }, []);

  return { openPaystack };
}
