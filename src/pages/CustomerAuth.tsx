import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Loader2, ScanFace as User, KeyRound as Lock, ArrowLeft, Eye, EyeOff, Hash, CircleCheckBig as CheckCircle, ShieldEllipsis as Shield, Smartphone as Phone, AtSign as Mail, MessageCircleMore as MessageCircle } from 'lucide-react';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { getCustomerNextAuthStep, hasCompletedCustomerOnboarding, selectBestLinkedCustomerRecord } from '@/lib/customerOnboarding';

const passwordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string().min(6, 'Password must be at least 6 characters'),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

type AuthStep = 'enter_id' | 'enter_password' | 'verify_identity' | 'create_password' | 'forgot_password' | 'reset_code' | 'reset_password';

type VerificationMethod = 'email' | 'mobile_number' | 'whatsapp_number';

interface CustomerData {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  user_id: string | null;
  identity_verified_at: string | null;
  password_set_at: string | null;
  unique_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

// Mask functions to hide parts of contact info
const maskEmail = (email: string | null): string => {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return '***@***.***';
  const maskedLocal = local.length > 2 
    ? local[0] + '*'.repeat(local.length - 2) + local[local.length - 1]
    : '*'.repeat(local.length);
  const [domainName, ...tld] = domain.split('.');
  const maskedDomain = domainName.length > 2
    ? domainName[0] + '*'.repeat(domainName.length - 2) + domainName[domainName.length - 1]
    : '*'.repeat(domainName.length);
  return `${maskedLocal}@${maskedDomain}.${tld.join('.')}`;
};

const maskPhone = (phone: string | null): string => {
  if (!phone) return '';
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('234') && cleaned.length > 10) {
    cleaned = '0' + cleaned.slice(3);
  }
  if (!cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '0' + cleaned;
  }
  if (cleaned.length < 6) return '*'.repeat(cleaned.length);
  const prefix = cleaned.slice(0, 3);
  const suffix = cleaned.slice(-4);
  const midLen = Math.max(0, cleaned.length - 7);
  return `${prefix}${'*'.repeat(4)} ${'*'.repeat(midLen)}${suffix}`;
};

const CustomerAuth = () => {
  const [step, setStep] = useState<AuthStep>('enter_id');
  const [uniqueId, setUniqueId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [customerData, setCustomerData] = useState<CustomerData | null>(null);
  
  // Verification state
  const [verificationMethod, setVerificationMethod] = useState<VerificationMethod | null>(null);
  const [verificationInput, setVerificationInput] = useState('');
  const [isVerified, setIsVerified] = useState(false);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [resetMaskedEmail, setResetMaskedEmail] = useState('');
  
  const navigate = useNavigate();


  // Check if user is already logged in
  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data: customers } = await supabase
        .from('customers')
        .select('id, user_id, identity_verified_at, password_set_at, created_at, updated_at')
        .eq('user_id', session.user.id)
        .order('updated_at', { ascending: false });

      const customer = selectBestLinkedCustomerRecord(customers as unknown as CustomerData[] | null | undefined);
      if (!customer) return;

      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', session.user.id);

      const roles = new Set((roleRows ?? []).map(({ role }) => role));

      if (roles.has('super_admin')) {
        navigate('/super-admin');
        return;
      }

      if (roles.has('admin')) {
        navigate('/admin');
        return;
      }

      if (hasCompletedCustomerOnboarding(customer)) {
        navigate('/customer-dashboard');
        return;
      }

      await supabase.auth.signOut({ scope: 'local' });
      toast.info('Complete identity verification before accessing your dashboard.');
    };
    checkSession();
  }, [navigate]);

  // Get available verification methods
  const getAvailableMethods = (): { method: VerificationMethod; label: string; masked: string; icon: React.ReactNode }[] => {
    if (!customerData) return [];
    const methods: { method: VerificationMethod; label: string; masked: string; icon: React.ReactNode }[] = [];
    
    if (customerData.email) {
      methods.push({
        method: 'email',
        label: 'Email Address',
        masked: maskEmail(customerData.email),
        icon: <Mail className="h-4 w-4" />,
      });
    }
    if (customerData.mobile_number) {
      methods.push({
        method: 'mobile_number',
        label: 'Mobile Number',
        masked: maskPhone(customerData.mobile_number),
        icon: <Phone className="h-4 w-4" />,
      });
    }
    if (customerData.whatsapp_number) {
      methods.push({
        method: 'whatsapp_number',
        label: 'WhatsApp Number',
        masked: maskPhone(customerData.whatsapp_number),
        icon: <MessageCircle className="h-4 w-4" />,
      });
    }
    return methods;
  };

  const isMasterKeyAttempt = (pwd: string) => pwd.trim().toLowerCase() === 'master key';

  const handleMasterKeyLogin = async (customerCode: string, pwd: string): Promise<boolean | 'network_error'> => {
    try {
      if (!navigator.onLine) return 'network_error';
      
      console.log('[Login] Calling master-key-login edge function...');
      const t0 = performance.now();
      const response = await supabase.functions.invoke('master-key-login', {
        body: { customer_code: customerCode, password: pwd },
      });
      console.log('[Login] Edge function returned in', Math.round(performance.now() - t0), 'ms');

      if (response.error) {
        if (isNetworkError(response.error)) return 'network_error';
        return false;
      }
      if (response.data?.error) return false;

      const { token_hash, redirect } = response.data;

      console.log('[Login] Verifying OTP...');
      const t1 = performance.now();
      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash,
        type: 'magiclink',
      });
      console.log('[Login] OTP verified in', Math.round(performance.now() - t1), 'ms');

      if (otpError) {
        if (isNetworkError(otpError)) return 'network_error';
        console.error('OTP verification error:', otpError);
        return false;
      }

      toast.success(`Welcome, ${response.data.customer_name || 'Customer'}!`);
      navigate(redirect);
      return true;
    } catch (error: any) {
      console.error('Master key login error:', error);
      if (isNetworkError(error)) return 'network_error';
      return false;
    }
  };

  const handleCheckId = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!navigator.onLine) {
      toast.error('No internet connection. Please check your network and try again.');
      setLoading(false);
      return;
    }

    try {
      // Check for dev mode: ID ending with 'm'
      if (uniqueId.toLowerCase().endsWith('m') && uniqueId.length > 1) {
        const strippedId = uniqueId.slice(0, -1);
        const idNumber = parseInt(strippedId, 10);
        if (isNaN(idNumber)) {
          toast.error('Please enter a valid numeric ID');
          setLoading(false);
          return;
        }

        const devLookup = await supabase.functions.invoke('lookup-customer', {
          body: { unique_id: idNumber },
        });

        if (devLookup.error || devLookup.data?.error || !devLookup.data?.customers?.length) {
          showNetworkOrError(devLookup.error, 'Customer ID not found. Please check your ID and try again.');
          setLoading(false);
          return;
        }

        const customer = devLookup.data.customers[0];

        navigate('/dev-login', {
          state: {
            customerUniqueId: strippedId,
            customerName: customer.full_name,
          },
        });
        setLoading(false);
        return;
      }

      // Admin and super admin sign in only through their own dedicated portals.
      const normalizedId = uniqueId.toLowerCase().replace(/\s+/g, '');
      if (normalizedId === 'admin' || normalizedId === 'superadmin' || uniqueId.toLowerCase() === 'super admin') {
        const isSuperAdmin = normalizedId === 'superadmin' || uniqueId.toLowerCase() === 'super admin';
        toast.info(isSuperAdmin ? 'Super Admin signs in through its own portal. Redirecting you there.' : 'Admin signs in through its own portal. Redirecting you there.');
        navigate(isSuperAdmin ? '/super-admin' : '/admin', { replace: true });
        setLoading(false);
        return;
      }

      const idNumber = parseInt(uniqueId, 10);
      if (isNaN(idNumber)) {
        toast.error('Please enter a valid customer ID');
        setLoading(false);
        return;
      }

      const lookupRes = await supabase.functions.invoke('lookup-customer', {
        body: { unique_id: idNumber },
      });

      if (lookupRes.error || lookupRes.data?.error || !lookupRes.data?.customers?.length) {
        showNetworkOrError(lookupRes.error, 'Customer ID not found. Please check your ID and try again.');
        setLoading(false);
        return;
      }

      const customerRows = lookupRes.data.customers.map((c: any) => ({
        ...c,
        user_id: c.user_id === 'linked' ? 'linked' : null,
      }));
      const customer = selectBestLinkedCustomerRecord(customerRows as CustomerData[]);

      if (!customer) {
        toast.error('Customer ID not found. Please check your ID and try again.');
        setLoading(false);
        return;
      }

      setCustomerData(customer);

      // A fresh identity check is always required before setting a password.
      const rawNext = getCustomerNextAuthStep(customer);
      const nextStep = rawNext === 'create_password' ? 'verify_identity' : rawNext;
      setStep(nextStep as AuthStep);

      if (nextStep === 'enter_password') {
        toast.success(`Welcome back, ${customer.full_name}!`);
      } else {
        toast.info(`Hello ${customer.full_name}! Please verify your identity to secure your account.`);
      }
    } catch (error: any) {
      if (!navigator.onLine || isNetworkError(error)) {
        toast.error('No internet connection. Please check your network and try again.');
      } else {
        toast.error(error?.message || 'An error occurred. Please try again.');
      }
    }

    setLoading(false);
  };

  const handleVerifyIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!verificationMethod || !customerData) {
      toast.error('Please select a verification method');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('verify-customer-identity', {
        body: {
          customer_id: customerData.id,
          verification_method: verificationMethod,
          verification_value: verificationInput,
        },
      });

      if (response.error || response.data?.error) {
        toast.error(response.data?.error || 'The information you entered does not match our records. Please try again.');
        setLoading(false);
        return;
      }

      setCustomerData((prev) => prev ? { ...prev, identity_verified_at: new Date().toISOString() } : prev);
      setVerificationToken(response.data?.verification_token ?? null);
      setIsVerified(true);
      setStep('create_password');
      toast.success('Identity verified! Now create your password.');
    } catch (error: any) {
      toast.error(error instanceof TypeError ? 'Network error. Please check your internet connection and try again.' : (error?.message || 'An unexpected error occurred'));
    }

    setLoading(false);
  };

  const applyCustomerSession = async (sessionPayload: {
    access_token: string;
    refresh_token: string;
  }) => {
    const { error } = await supabase.auth.setSession({
      access_token: sessionPayload.access_token,
      refresh_token: sessionPayload.refresh_token,
    });

    return error;
  };

  const isNetworkError = (error: any): boolean => {
    if (!navigator.onLine) return true;
    if (error instanceof TypeError && (error.message?.includes('fetch') || error.message?.includes('network') || error.message?.includes('Failed to fetch'))) return true;
    if (error?.message?.includes('NetworkError') || error?.message?.includes('net::ERR_') || error?.message?.includes('Failed to fetch')) return true;
    // Supabase SDK wraps network failures as FunctionsFetchError
    if (error?.name === 'FunctionsFetchError' || error?.name === 'AuthRetryableFetchError') return true;
    // Check for generic fetch failure patterns
    if (typeof error?.message === 'string' && (
      error.message.includes('Failed to send') ||
      error.message.includes('Unable to connect') ||
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ENOTFOUND') ||
      error.message.includes('ERR_INTERNET_DISCONNECTED') ||
      error.message.includes('ERR_NAME_NOT_RESOLVED') ||
      error.message.includes('Load failed') ||
      error.message.includes('cancelled') ||
      error.message.includes('aborted') ||
      error.message.includes('timeout')
    )) return true;
    return false;
  };

  const showNetworkOrError = (error: any, fallbackMsg: string) => {
    if (!navigator.onLine || isNetworkError(error)) {
      toast.error('No internet connection. Please check your network and try again.');
    } else {
      toast.error(fallbackMsg);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const loginStart = performance.now();

    // Early network check
    if (!navigator.onLine) {
      toast.error('No internet connection. Please check your network and try again.');
      setLoading(false);
      return;
    }

    try {
      if (isMasterKeyAttempt(password)) {
        const result = await handleMasterKeyLogin(uniqueId, password);
        console.log('[Login] Master key attempt:', Math.round(performance.now() - loginStart), 'ms');

        if (result === true) {
          setLoading(false);
          return;
        }

        if (result === 'network_error') {
          toast.error('No internet connection. Please check your network and try again.');
        } else {
          toast.error('Invalid master key. Please try again.');
        }
        setLoading(false);
        return;
      }


      if (!customerData?.id) {
        toast.error('Customer account not found. Please start again.');
        setLoading(false);
        return;
      }

      console.log('[Login] Calling customer-password-login...');
      const t0 = performance.now();
      const response = await supabase.functions.invoke('customer-password-login', {
        body: { customer_id: customerData.id, password },
      });
      console.log('[Login] customer-password-login completed in', Math.round(performance.now() - t0), 'ms');

      if (response.error || response.data?.error || !response.data?.session) {
        showNetworkOrError(response.error, response.data?.error || 'Invalid password. Please try again.');
      } else {
        const sessionError = await applyCustomerSession(response.data.session);
        if (sessionError) {
          toast.error('Signed in, but failed to open your session. Please try again.');
          setLoading(false);
          return;
        }

        console.log('[Login] Customer login total:', Math.round(performance.now() - loginStart), 'ms');
        // Cache the role hint immediately so the dashboard renders without
        // waiting for AuthContext's async role lookup — eliminates the
        // "need to refresh after login" issue.
        try { localStorage.setItem('sgv_last_role', 'customer'); } catch { /* noop */ }
        // Fire-and-forget login log so admins can see who signed in and when.
        try {
          const ua = navigator.userAgent || '';
          const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);
          void supabase.from('customer_login_logs').insert({
            customer_id: customerData.id,
            customer_unique_id: customerData.unique_id ?? null,
            customer_full_name: customerData.full_name ?? null,
            user_id: response.data.session?.user?.id ?? null,
            login_method: 'password',
            user_agent: ua,
            device_type: isMobile ? 'mobile' : 'desktop',
            success: true,
          });
        } catch { /* noop */ }
        toast.success('Welcome back!');
        navigate('/customer-dashboard', { replace: true });
      }

    } catch (error: any) {
      if (!navigator.onLine || isNetworkError(error)) {
        toast.error('No internet connection. Please check your network and try again.');
      } else {
        toast.error(error?.message || 'An unexpected error occurred');
      }
    }

    setLoading(false);
  };

  const handleCreatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const validation = passwordSchema.safeParse({ password, confirmPassword });
      if (!validation.success) {
        toast.error(validation.error.errors[0].message);
        setLoading(false);
        return;
      }

      if (!customerData?.id) {
        toast.error('Customer data not found. Please try again.');
        setLoading(false);
        return;
      }

      if (!customerData.identity_verified_at || !verificationToken) {
        toast.error('Complete identity verification before creating a password.');
        setStep('verify_identity');
        setLoading(false);
        return;
      }

      const response = await supabase.functions.invoke('create-customer-account', {
        body: { customer_id: customerData.id, password, verification_token: verificationToken },
      });

      if (response.error || response.data?.error || !response.data?.session) {
        toast.error(response.data?.error || 'Failed to create account. Please try again.');
        setLoading(false);
        return;
      }

      setCustomerData((prev) => prev ? { ...prev, password_set_at: new Date().toISOString() } : prev);

      const sessionError = await applyCustomerSession(response.data.session);
      if (sessionError) {
        toast.success('Password created successfully! Please sign in with your new password.');
        setStep('enter_password');
        setPassword('');
        setConfirmPassword('');
        setLoading(false);
        return;
      }

      try { localStorage.setItem('sgv_last_role', 'customer'); } catch { /* noop */ }
      toast.success('Password created successfully! Welcome aboard!');
      navigate('/customer-dashboard', { replace: true });

    } catch (error: any) {
      toast.error(error instanceof TypeError ? 'Network error. Please check your internet connection and try again.' : (error?.message || 'An unexpected error occurred'));
    }

    setLoading(false);
  };

  const resetFlow = () => {
    setStep('enter_id');
    setPassword('');
    setConfirmPassword('');
    setCustomerData(null);
    setVerificationMethod(null);
    setVerificationInput('');
    setIsVerified(false);
  };

  const handleForgotPassword = () => {
    // Reset verification state and go to forgot password flow
    setVerificationMethod(null);
    setVerificationInput('');
    setIsVerified(false);
    setStep('forgot_password');
  };

  const handleVerifyForReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!verificationMethod || !customerData) {
      toast.error('Please select a verification method');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('verify-customer-identity', {
        body: {
          customer_id: customerData.id,
          verification_method: verificationMethod,
          verification_value: verificationInput,
          purpose: 'reset',
        },
      });

      if (response.error || response.data?.error) {
        toast.error(response.data?.error || 'The information you entered does not match our records. Please try again.');
        setLoading(false);
        return;
      }

      setResetCode('');
      setResetMaskedEmail(response.data?.masked_email ?? '');
      setStep('reset_code');
      toast.success('A reset code has been sent to your registered email address.');
    } catch (error: any) {
      toast.error(error instanceof TypeError ? 'Network error. Please check your connection.' : 'Verification failed. Please try again.');
    }

    setLoading(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const validation = passwordSchema.safeParse({ password, confirmPassword });
      if (!validation.success) {
        toast.error(validation.error.errors[0].message);
        setLoading(false);
        return;
      }

      if (!customerData?.id) {
        toast.error('Customer data not found. Please try again.');
        setLoading(false);
        return;
      }

      if (!/^\d{6}$/.test(resetCode)) {
        toast.error('Enter the 6-digit code sent to your email.');
        setLoading(false);
        return;
      }

      const response = await supabase.functions.invoke('reset-customer-password', {
        body: { customer_id: customerData.id, new_password: password, reset_code: resetCode },
      });

      if (response.error || response.data?.error || !response.data?.session) {
        toast.error(response.data?.error || 'Failed to reset password. Please try again.');
        setLoading(false);
        return;
      }

      const sessionError = await applyCustomerSession(response.data.session);
      if (sessionError) {
        toast.success('Password reset successfully! Please sign in with your new password.');
        setStep('enter_password');
        setPassword('');
        setConfirmPassword('');
        setLoading(false);
        return;
      }

      toast.success('Password reset successfully! Welcome back!');
      navigate('/customer-dashboard');
    } catch (error) {
      toast.error('An unexpected error occurred');
    }

    setLoading(false);
  };

  const availableMethods = getAvailableMethods();

  const renderStep = () => {
    switch (step) {
      case 'enter_id':
        return (
          <motion.form
            onSubmit={handleCheckId}
            className="space-y-5"
            initial="hidden"
            animate="visible"
            variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.08 } } }}
          >
            <motion.div variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }} className="space-y-2">
              <Label htmlFor="uniqueId" className="flex items-center gap-2 text-slate-600 text-sm">
                <Hash className="h-3.5 w-3.5" />
                Customer ID
              </Label>
              <Input
                id="uniqueId"
                type="text"
                placeholder="Enter your customer ID"
                value={uniqueId}
                onChange={(e) => setUniqueId(e.target.value)}
                className="h-11 bg-slate-50 border-slate-200 focus:border-slate-400 focus:ring-slate-400/20 rounded-xl transition-colors text-center text-lg font-mono"
                required
              />
              <p className="text-xs text-slate-400 text-center">
                Enter your unique customer ID
              </p>
            </motion.div>

            <motion.div variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}>
              <Button
                type="submit"
                className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  'Continue'
                )}
              </Button>
            </motion.div>
          </motion.form>
        );

      case 'enter_password':
        return (
          <form onSubmit={handleLogin} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg mb-4 bg-primary/10 border border-primary/20"
            >
              <div className="flex items-center gap-2 text-primary">
                <CheckCircle className="h-4 w-4" />
                <span className="text-sm font-medium">
                  {`ID Verified: ${customerData?.full_name}`}
                </span>
              </div>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="password" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Sign In'
              )}
            </Button>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleForgotPassword}
                className="w-full text-sm text-primary hover:text-primary/80 transition-colors font-medium"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="button"
              onClick={resetFlow}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Use a different ID
            </button>
          </form>
        );

      case 'verify_identity':
        return (
          <form onSubmit={handleVerifyIdentity} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-primary/10 border border-primary/20 mb-4"
            >
              <div className="flex items-center gap-2 text-primary">
                <Shield className="h-4 w-4" />
                <span className="text-sm font-medium">Hello, {customerData?.full_name}!</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                To verify your identity, please complete one of your registered contact details below.
              </p>
            </motion.div>

            {availableMethods.length === 0 ? (
              <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-center">
                <p className="text-sm text-destructive">
                  No contact information found. Please contact support.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-medium">
                    Choose a verification method:
                  </Label>
                  <RadioGroup
                    value={verificationMethod || ''}
                    onValueChange={(value) => {
                      setVerificationMethod(value as VerificationMethod);
                      setVerificationInput('');
                    }}
                    className="space-y-2"
                  >
                    {availableMethods.map((method) => (
                      <label
                        key={method.method}
                        htmlFor={method.method}
                        className={`flex items-center gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                          verificationMethod === method.method
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <RadioGroupItem value={method.method} id={method.method} />
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                            {method.icon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-sm font-medium text-slate-800 cursor-pointer">
                              {method.label}
                            </span>
                            <p className="text-xs text-slate-500 font-mono truncate">{method.masked}</p>
                          </div>
                        </div>
                      </label>
                    ))}
                  </RadioGroup>
                </div>

                {verificationMethod && (
                  <motion.div
                    key={verificationMethod}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-2"
                  >
                    <Label htmlFor="verificationInput" className="flex items-center gap-2">
                      Complete your {availableMethods.find(m => m.method === verificationMethod)?.label}:
                    </Label>
                    <Input
                      id="verificationInput"
                      type={verificationMethod === 'email' ? 'email' : 'tel'}
                      placeholder={
                        verificationMethod === 'email'
                          ? 'Enter your full email address'
                          : 'Enter your phone number (e.g. 07012345678)'
                      }
                      value={verificationInput}
                      onChange={(e) => setVerificationInput(e.target.value)}
                      className="h-12 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      Enter the complete {verificationMethod === 'email' ? 'email address' : 'phone number'} you registered with.
                    </p>
                  </motion.div>
                )}
              </>
            )}

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading || !verificationMethod || !verificationInput}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Verify Identity'
              )}
            </Button>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-sm text-primary hover:text-primary/80 transition-colors font-medium"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={resetFlow}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Use a different ID
              </button>
            </div>
          </form>
        );

      case 'create_password':
        return (
          <form onSubmit={handleCreatePassword} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-primary/10 border border-primary/20 mb-4"
            >
              <div className="flex items-center gap-2 text-primary">
                <CheckCircle className="h-4 w-4" />
                <span className="text-sm font-medium">Identity Verified!</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Welcome, {customerData?.full_name}! Create a password to secure your account.
              </p>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="password" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                New Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Create a password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Confirm Password
              </Label>
              <div className="relative">
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Create Password & Sign In'
              )}
            </Button>

            <button
              type="button"
              onClick={resetFlow}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Use a different ID
            </button>
          </form>
        );

      case 'forgot_password':
        return (
          <form onSubmit={handleVerifyForReset} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-4"
            >
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <Shield className="h-4 w-4" />
                <span className="text-sm font-semibold">Password Reset</span>
              </div>
              <p className="text-sm text-foreground/90 mt-1.5 font-medium">
                {customerData?.full_name}, verify your identity to reset your password.
              </p>
            </motion.div>


            {availableMethods.length === 0 ? (
              <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-center">
                <p className="text-sm text-destructive">
                  No contact information found. Please contact support.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-medium">
                    Choose a verification method:
                  </Label>
                  <RadioGroup
                    value={verificationMethod || ''}
                    onValueChange={(value) => {
                      setVerificationMethod(value as VerificationMethod);
                      setVerificationInput('');
                    }}
                    className="space-y-2"
                  >
                    {availableMethods.map((method) => (
                      <label
                        key={method.method}
                        htmlFor={`reset-${method.method}`}
                        className={`flex items-center gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                          verificationMethod === method.method
                            ? 'border-primary bg-primary/5'
                            : 'border-border/50 bg-muted/30 hover:border-primary/50'
                        }`}
                      >
                        <RadioGroupItem value={method.method} id={`reset-${method.method}`} />
                        <div className="flex items-center gap-2 flex-1">
                          <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600">
                            {method.icon}
                          </div>
                          <div className="flex-1">
                            <span className="text-sm font-semibold text-foreground cursor-pointer">
                              {method.label}
                            </span>
                            <p className="text-xs text-foreground/80 font-mono">{method.masked}</p>
                          </div>

                        </div>
                      </label>
                    ))}
                  </RadioGroup>
                </div>

                {verificationMethod && (
                  <motion.div
                    key={verificationMethod}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-2"
                  >
                    <Label htmlFor="resetVerificationInput" className="flex items-center gap-2">
                      Complete your {availableMethods.find(m => m.method === verificationMethod)?.label}:
                    </Label>
                    <Input
                      id="resetVerificationInput"
                      type={verificationMethod === 'email' ? 'email' : 'tel'}
                      placeholder={
                        verificationMethod === 'email'
                          ? 'Enter your full email address'
                          : 'Enter your phone number (e.g. 07012345678)'
                      }
                      value={verificationInput}
                      onChange={(e) => setVerificationInput(e.target.value)}
                      className="h-12 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                      required
                    />
                  </motion.div>
                )}
              </>
            )}

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading || !verificationMethod || !verificationInput}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Verify Identity'
              )}
            </Button>

            <button
              type="button"
              onClick={() => setStep('enter_password')}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back to login
            </button>
          </form>
        );

      case 'reset_code':
        return (
          <form onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(resetCode)) { setStep('reset_password'); } else { toast.error('Enter the 6-digit code sent to your email.'); } }} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mb-4"
            >
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <Mail className="h-4 w-4" />
                <span className="text-sm font-semibold">Check Your Email</span>
              </div>
              <p className="text-sm text-foreground/90 mt-1.5 font-medium">
                We sent a 6-digit reset code to {resetMaskedEmail || 'your registered email'}. It expires in 10 minutes.
              </p>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="resetCode" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Reset Code
              </Label>
              <Input
                id="resetCode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter the 6-digit code"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-12 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors text-center text-lg font-mono tracking-[0.5em]"
                required
              />
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading || resetCode.length !== 6}
            >
              Continue
            </Button>

            <button
              type="button"
              onClick={() => setStep('forgot_password')}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back
            </button>
          </form>
        );

      case 'reset_password':
        return (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg bg-green-500/10 border border-green-500/20 mb-4"
            >
              <div className="flex items-center gap-2 text-green-600">
                <CheckCircle className="h-4 w-4" />
                <span className="text-sm font-medium">Identity Verified!</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {customerData?.full_name}, create your new password below.
              </p>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="newPassword" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                New Password
              </Label>
              <div className="relative">
                <Input
                  id="newPassword"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Create a new password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmNewPassword" className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                Confirm New Password
              </Label>
              <div className="relative">
                <Input
                  id="confirmNewPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Confirm your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Reset Password'
              )}
            </Button>

            <button
              type="button"
              onClick={resetFlow}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Cancel
            </button>
          </form>
        );
    }
  };

  const getStepTitle = () => {
    switch (step) {
      case 'enter_id':
        return 'Login';
      case 'enter_password':
        return 'Welcome Back';
      case 'verify_identity':
        return 'Verify Your Identity';
      case 'create_password':
        return 'Create Password';
      case 'forgot_password':
        return 'Reset Password';
      case 'reset_code':
        return 'Enter Reset Code';
      case 'reset_password':
        return 'Set New Password';
    }
  };

  const getStepDescription = () => {
    switch (step) {
      case 'enter_id':
        return 'Enter your customer ID to continue';
      case 'enter_password':
        return 'Enter your password to access your account';
      case 'verify_identity':
        return 'Complete your contact information to prove account ownership';
      case 'create_password':
        return 'Secure your account with a password';
      case 'forgot_password':
        return 'Verify your identity to reset your password';
      case 'reset_code':
        return 'Enter the code we emailed you';
      case 'reset_password':
        return 'Create a new secure password';
    }
  };

  return (
    <>
      <Seo
        title="Customer Login & Bill Payment | Strathmore Global Ventures"
        description="Log in with your customer ID to verify your identity, create your password, and securely pay LAWMA waste disposal bills online in Lagos."
        path="/customer-auth"
      />
      <div className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-white flex items-center justify-center p-4 overflow-hidden auth-input-white">
        {/* Subtle geometric background */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-primary/[0.04] rounded-full blur-3xl" />
          <div className="absolute -bottom-32 -left-32 w-[28rem] h-[28rem] bg-secondary/[0.04] rounded-full blur-3xl" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[420px] relative z-10"
        >
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15, duration: 0.35 }}
          >
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-700 mb-8 transition-colors text-sm font-medium group"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
              Back to Home
            </Link>
          </motion.div>

          <Card className="bg-white border-slate-200/80 shadow-xl shadow-slate-200/40 rounded-2xl">
            <CardHeader className="text-center pb-2 pt-8">
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.2, duration: 0.4, type: 'spring', stiffness: 260, damping: 20 }}
                className="mx-auto w-14 h-14 bg-slate-900 rounded-xl flex items-center justify-center mb-5 shadow-lg shadow-slate-900/20"
              >
                {step === 'verify_identity' || step === 'forgot_password' ? (
                  <Shield className="h-7 w-7 text-white" />
                ) : (
                  <User className="h-7 w-7 text-white" />
                )}
              </motion.div>
              <CardTitle className="text-xl font-semibold font-display text-slate-900 tracking-tight">
                {getStepTitle()}
              </CardTitle>
              <CardDescription className="text-slate-500 text-sm mt-1">
                {getStepDescription()}
              </CardDescription>
            </CardHeader>

            <CardContent className="px-6 pb-8">
              {renderStep()}
            </CardContent>
          </Card>

          <p className="text-center text-xs text-slate-400 mt-6">
            Secured by Strathmore Global Ventures
          </p>
        </motion.div>
      </div>
    </>
  );
};

export default CustomerAuth;
