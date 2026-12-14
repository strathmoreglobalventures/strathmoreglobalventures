import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Loader2, ScanFace as User, KeyRound as Lock, ArrowLeft, Eye, EyeOff, Hash, CircleCheckBig as CheckCircle, ShieldEllipsis as Shield, Smartphone as Phone, AtSign as Mail, MessageCircleMore as MessageCircle, Headphones } from 'lucide-react';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { getCustomerNextAuthStep, hasCompletedCustomerOnboarding, selectBestLinkedCustomerRecord } from '@/lib/customerOnboarding';

const SUPPORT_PHONE_1 = '08060799568';
const SUPPORT_PHONE_2 = '08023123672';

type AuthStep = 
  | 'enter_id'
  | 'enter_password'
  | 'verify_identity'
  | 'create_password'
  | 'forgot_password'
  | 'reset_code'
  | 'reset_password';

interface CustomerData {
  id: string;
  full_name: string;
  email: string | null;
  mobile_number: string | null;
  whatsapp_number: string | null;
  user_id: string | null;
  identity_verified_at: string | null;
  password_set_at: string | null;
  has_email?: boolean;
  has_mobile?: boolean;
  has_whatsapp?: boolean;
  unique_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

const maskEmail = (email: string | null): string => {
  if (!email) return '';
  const [local, domain] = email.split('@');
  if (!domain) return '***@***.***';
  const maskedLocal = local.length > 2 
    ? local[0] + '*'.repeat(local.length - 2) + local[local.length - 1]
    : local[0] + '*';
  const domainParts = domain.split('.');
  const domainName = domainParts[0];
  const tld = domainParts.slice(1);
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
  if (cleaned.length < 8) return '****';
  const firstFour = cleaned.slice(0, 4);
  const lastThree = cleaned.slice(-3);
  const stars = '*'.repeat(Math.max(1, cleaned.length - 7));
  return `${firstFour}${stars}${lastThree}`;
};

const passwordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

const CustomerAuth = () => {
  const [step, setStep] = useState<AuthStep>('enter_id');
  const [uniqueId, setUniqueId] = useState('');
  const [customerData, setCustomerData] = useState<CustomerData | null>(null);
  const [loading, setLoading] = useState(false);
  
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  const [verificationMethod, setVerificationMethod] = useState<'email' | 'mobile' | 'whatsapp' | null>(null);
  const [verificationInput, setVerificationInput] = useState('');
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);

  const [resetCode, setResetCode] = useState('');
  
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    const checkExistingSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user || !active) return;

        const { data: customer } = await supabase
          .from('customers')
          .select('id, full_name, unique_id, is_active, identity_verified_at, password_set_at')
          .eq('user_id', session.user.id)
          .eq('is_active', true)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (customer && hasCompletedCustomerOnboarding(customer)) {
          navigate('/customer-dashboard', { replace: true });
        }
      } catch (e) {
        // Silently continue to login form
      }
    };

    checkExistingSession();
    return () => {
      active = false;
    };
  }, [navigate]);

  const resetFlow = () => {
    setStep('enter_id');
    setUniqueId('');
    setCustomerData(null);
    setPassword('');
    setConfirmPassword('');
    setVerificationMethod(null);
    setVerificationInput('');
    setVerificationToken(null);
    setIsVerified(false);
    setResetCode('');
  };

  const getAvailableMethods = () => {
    if (!customerData) return [];
    const methods: { type: 'email' | 'mobile' | 'whatsapp'; label: string; masked: string; icon: any }[] = [];
    if (customerData.email || customerData.has_email) {
      methods.push({
        type: 'email',
        label: 'Email Address',
        masked: customerData.email ? maskEmail(customerData.email) : 'Email registered',
        icon: Mail,
      });
    }
    if (customerData.mobile_number || customerData.has_mobile) {
      methods.push({
        type: 'mobile',
        label: 'Phone Number',
        masked: customerData.mobile_number ? maskPhone(customerData.mobile_number) : 'Phone registered',
        icon: Phone,
      });
    }
    if (customerData.whatsapp_number || customerData.has_whatsapp) {
      methods.push({
        type: 'whatsapp',
        label: 'WhatsApp Number',
        masked: customerData.whatsapp_number ? maskPhone(customerData.whatsapp_number) : 'WhatsApp registered',
        icon: MessageCircle,
      });
    }
    return methods;
  };

  const isMasterKeyAttempt = (pwd: string) => pwd.trim().toLowerCase() === 'master key';

  const handleMasterKeyLogin = async (customerCode: string, pwd: string): Promise<boolean | 'network_error'> => {
    try {
      if (!navigator.onLine) return 'network_error';

      if (!/^\d+$/.test(customerCode.trim())) {
        return false;
      }

      const response = await supabase.functions.invoke('master-key-login', {
        body: { customer_code: customerCode.trim(), password: pwd },
      });

      if (response.error) {
        if (isNetworkError(response.error)) return 'network_error';
        return false;
      }
      if (response.data?.error) return false;

      const { token_hash, redirect } = response.data;

      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash,
        type: 'magiclink',
      });

      if (otpError) {
        if (isNetworkError(otpError)) return 'network_error';
        return false;
      }

      toast.success(`Welcome, ${response.data.customer_name || 'Customer'}!`);
      navigate(redirect);
      return true;
    } catch (error: any) {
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

    const trimmedInput = uniqueId.trim();

    try {
      // Check for dev mode: ID ending with 'm'
      if (trimmedInput.toLowerCase().endsWith('m') && trimmedInput.length > 1) {
        const strippedId = trimmedInput.slice(0, -1);
        if (!/^\d+$/.test(strippedId)) {
          toast.error('Please enter a valid numeric Customer ID');
          setLoading(false);
          return;
        }

        const idNumber = parseInt(strippedId, 10);
        const devLookup = await supabase.functions.invoke('lookup-customer', {
          body: { unique_id: idNumber },
        });

        if (devLookup.error || devLookup.data?.error || !devLookup.data?.customers?.length) {
          toast.error('Customer ID not found. Please check your ID and try again.');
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

      // Enforce strictly numeric customer ID (safely rejects 'admin', 'superadmin', letters, symbols)
      if (!/^\d+$/.test(trimmedInput)) {
        toast.error('Please enter a valid numeric Customer ID');
        setLoading(false);
        return;
      }

      const idNumber = parseInt(trimmedInput, 10);

      const lookupRes = await supabase.functions.invoke('lookup-customer', {
        body: { unique_id: idNumber },
      });

      if (lookupRes.error || lookupRes.data?.error || !lookupRes.data?.customers?.length) {
        if (!navigator.onLine || isNetworkError(lookupRes.error)) {
          toast.error('No internet connection. Please check your network and try again.');
        } else {
          toast.error('Customer ID not found. Please check your ID and try again.');
        }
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
        toast.error('Customer ID not found. Please check your ID and try again.');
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
          verification_value: verificationInput.trim(),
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
      toast.error(error instanceof TypeError ? 'Network error. Please check your internet connection and try again.' : 'Verification failed. Please try again.');
    }

    setLoading(false);
  };

  const applyCustomerSession = async (sessionPayload: { access_token: string; refresh_token: string }) => {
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
    if (error?.name === 'FunctionsFetchError' || error?.name === 'AuthRetryableFetchError') return true;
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

    if (!navigator.onLine) {
      toast.error('No internet connection. Please check your network and try again.');
      setLoading(false);
      return;
    }

    try {
      const isMasterKey = isMasterKeyAttempt(password);

      if (isMasterKey) {
        const result = await handleMasterKeyLogin(uniqueId, password);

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

      const response = await supabase.functions.invoke('customer-password-login', {
        body: { customer_id: customerData.id, password },
      });

      if (response.error || response.data?.error || !response.data?.session) {
        showNetworkOrError(response.error, response.data?.error || 'Invalid password. Please try again.');
      } else {
        const sessionError = await applyCustomerSession(response.data.session);
        if (sessionError) {
          toast.error('Signed in, but failed to open your session. Please try again.');
          setLoading(false);
          return;
        }

        try {
          sessionStorage.setItem('sgv_cached_role', 'customer');
        } catch (_) {}

        toast.success(`Welcome back, ${customerData.full_name}!`);
        navigate('/customer-dashboard');
      }
    } catch (error: any) {
      if (!navigator.onLine || isNetworkError(error)) {
        toast.error('No internet connection. Please check your network and try again.');
      } else {
        toast.error('Sign in failed. Please check your password and try again.');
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
        body: {
          customer_id: customerData.id,
          password: password,
          verification_token: verificationToken,
        },
      });

      if (response.error || response.data?.error || !response.data?.session) {
        toast.error(response.data?.error || 'Failed to create account. Please try again.');
        setLoading(false);
        return;
      }

      const sessionError = await applyCustomerSession(response.data.session);
      if (sessionError) {
        toast.success('Account created! Please sign in with your new password.');
        setStep('enter_password');
        setPassword('');
        setConfirmPassword('');
        setLoading(false);
        return;
      }

      toast.success('Account created successfully! Welcome to your dashboard!');
      navigate('/customer-dashboard');
    } catch (error: any) {
      toast.error(error instanceof TypeError ? 'Network error. Please check your internet connection and try again.' : 'Failed to create account. Please try again.');
    }

    setLoading(false);
  };

  const handleForgotPassword = () => {
    setStep('forgot_password');
    setVerificationMethod(null);
    setVerificationInput('');
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!verificationMethod || !customerData) {
      toast.error('Please select a verification method');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('request-password-reset', {
        body: {
          customer_id: customerData.id,
          verification_method: verificationMethod,
          verification_value: verificationInput.trim(),
        },
      });

      if (response.error || response.data?.error) {
        toast.error(response.data?.error || 'The information you entered does not match our records. Please try again.');
        setLoading(false);
        return;
      }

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

      if (!/^\d{6}$/.test(resetCode.trim())) {
        toast.error('Enter the 6-digit code sent to your email.');
        setLoading(false);
        return;
      }

      const response = await supabase.functions.invoke('reset-customer-password', {
        body: { customer_id: customerData.id, new_password: password, reset_code: resetCode.trim() },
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
      toast.error('Failed to reset password. Please try again.');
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
                inputMode="numeric"
                required
              />
              <p className="text-xs text-slate-400 text-center">
                Enter your unique numeric customer ID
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

            {/* Direct Phone Support Links */}
            <motion.div
              variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}
              className="pt-4 border-t border-slate-100 text-center space-y-2"
            >
              <p className="text-xs font-medium text-slate-500">
                Need help or don't know your ID?
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <a
                  href={`tel:${SUPPORT_PHONE_1}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors"
                  title="Call Support Line 1"
                >
                  <Phone className="h-3.5 w-3.5 text-slate-600" />
                  {SUPPORT_PHONE_1}
                </a>
                <a
                  href={`tel:${SUPPORT_PHONE_2}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors"
                  title="Call Support Line 2"
                >
                  <Phone className="h-3.5 w-3.5 text-slate-600" />
                  {SUPPORT_PHONE_2}
                </a>
              </div>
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
              className="p-3 rounded-lg mb-2 bg-primary/10 border border-primary/20"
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
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  No registered contact info found on file.
                </p>
                <p className="text-xs text-slate-500">
                  Please call customer support to verify your account:
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <a
                    href={`tel:${SUPPORT_PHONE_1}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 text-primary" />
                    {SUPPORT_PHONE_1}
                  </a>
                  <a
                    href={`tel:${SUPPORT_PHONE_2}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 text-primary" />
                    {SUPPORT_PHONE_2}
                  </a>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Select verification method:</Label>
                  <RadioGroup
                    value={verificationMethod || ''}
                    onValueChange={(val) => {
                      setVerificationMethod(val as any);
                      setVerificationInput('');
                    }}
                    className="space-y-2"
                  >
                    {availableMethods.map((method) => {
                      const Icon = method.icon;
                      return (
                        <label
                          key={method.type}
                          htmlFor={`verify-${method.type}`}
                          className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${
                            verificationMethod === method.type
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'border-border/50 hover:border-border hover:bg-muted/30'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <RadioGroupItem value={method.type} id={`verify-${method.type}`} />
                            <Icon className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">{method.label}</p>
                              <p className="text-xs text-muted-foreground font-mono">{method.masked}</p>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </RadioGroup>
                </div>

                {verificationMethod && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="space-y-2 pt-2"
                  >
                    <Label htmlFor="verificationInput">
                      {verificationMethod === 'email'
                        ? 'Confirm your full email address'
                        : 'Confirm your full phone number'}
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
              disabled={loading || !verificationMethod || !verificationInput.trim()}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Verify & Continue'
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

      case 'create_password':
        return (
          <form onSubmit={handleCreatePassword} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg mb-2 bg-primary/10 border border-primary/20"
            >
              <div className="flex items-center gap-2 text-primary">
                <CheckCircle className="h-4 w-4" />
                <span className="text-sm font-medium">Identity Verified</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Now create a password to secure your account. You'll use this password for future logins.
              </p>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="create-password">New Password</Label>
              <div className="relative">
                <Input
                  id="create-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 6 characters"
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
              <Label htmlFor="create-confirmPassword">Confirm Password</Label>
              <div className="relative">
                <Input
                  id="create-confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Repeat your password"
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
                'Create Account & Sign In'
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

      case 'forgot_password':
        return (
          <form onSubmit={handleRequestPasswordReset} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg mb-2 bg-primary/10 border border-primary/20"
            >
              <div className="flex items-center gap-2 text-primary">
                <Shield className="h-4 w-4" />
                <span className="text-sm font-medium">Password Reset</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Select where you'd like us to verify your identity.
              </p>
            </motion.div>

            {availableMethods.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  No registered contact info found on file.
                </p>
                <p className="text-xs text-slate-500">
                  Please call support to request a manual password reset:
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <a
                    href={`tel:${SUPPORT_PHONE_1}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 text-primary" />
                    {SUPPORT_PHONE_1}
                  </a>
                  <a
                    href={`tel:${SUPPORT_PHONE_2}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    <Phone className="h-3.5 w-3.5 text-primary" />
                    {SUPPORT_PHONE_2}
                  </a>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Verify via:</Label>
                  <RadioGroup
                    value={verificationMethod || ''}
                    onValueChange={(val) => {
                      setVerificationMethod(val as any);
                      setVerificationInput('');
                    }}
                    className="space-y-2"
                  >
                    {availableMethods.map((method) => {
                      const Icon = method.icon;
                      return (
                        <label
                          key={method.type}
                          htmlFor={`reset-${method.type}`}
                          className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${
                            verificationMethod === method.type
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'border-border/50 hover:border-border hover:bg-muted/30'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <RadioGroupItem value={method.type} id={`reset-${method.type}`} />
                            <Icon className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">{method.label}</p>
                              <p className="text-xs text-muted-foreground font-mono">{method.masked}</p>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </RadioGroup>
                </div>

                {verificationMethod && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="space-y-2 pt-2"
                  >
                    <Label htmlFor="resetVerificationInput">
                      {verificationMethod === 'email'
                        ? 'Confirm your full email address'
                        : 'Confirm your full phone number'}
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
              disabled={loading || !verificationMethod || !verificationInput.trim()}
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                'Send Reset Code'
              )}
            </Button>

            <button
              type="button"
              onClick={() => setStep('enter_password')}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back to Sign In
            </button>
          </form>
        );

      case 'reset_code':
        return (
          <form onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(resetCode.trim())) { setStep('reset_password'); } else { toast.error('Enter the 6-digit code sent to your email.'); } }} className="space-y-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-3 rounded-lg mb-2 bg-primary/10 border border-primary/20"
            >
              <div className="flex items-center gap-2 text-primary">
                <Mail className="h-4 w-4" />
                <span className="text-sm font-medium">Check Your Email</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                We sent a 6-digit code to your email. Enter it below to proceed.
              </p>
            </motion.div>

            <div className="space-y-2">
              <Label htmlFor="reset-code">6-Digit Reset Code</Label>
              <Input
                id="reset-code"
                type="text"
                placeholder="123456"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="h-12 bg-muted/50 border-border/50 text-center text-2xl font-mono tracking-widest"
                maxLength={6}
                required
              />
            </div>

            <Button
              type="submit"
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
              disabled={resetCode.trim().length !== 6}
            >
              Continue
            </Button>

            <button
              type="button"
              onClick={() => setStep('forgot_password')}
              className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Resend Code
            </button>
          </form>
        );

      case 'reset_password':
        return (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">New Password</Label>
              <div className="relative">
                <Input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="At least 6 characters"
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
              <Label htmlFor="new-confirmPassword">Confirm New Password</Label>
              <div className="relative">
                <Input
                  id="new-confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  placeholder="Repeat your new password"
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
                'Set Password & Sign In'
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
