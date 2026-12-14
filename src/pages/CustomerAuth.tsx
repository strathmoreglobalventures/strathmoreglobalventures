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

      // Enforce strictly numeric customer IDs in the customer portal
      if (!/^\d+$/.test(customerCode.trim())) {
        return false;
      }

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

      // Enforce strictly numeric customer IDs - "admin" will be rejected here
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
          method: verificationMethod,
          value: verificationInput.trim(),
        },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Verification failed. The details you entered do not match our records.');
        setLoading(false);
        return;
      }

      setIsVerified(true);
      setVerificationToken(response.data.verification_token);
      setStep('create_password');
      toast.success('Identity verified! Please set your password.');
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred during verification. Please try again.');
    }

    setLoading(false);
  };

  const handleCreatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const validation = passwordSchema.safeParse({ password, confirmPassword });
    if (!validation.success) {
      toast.error(validation.error.errors[0].message);
      setLoading(false);
      return;
    }

    if (!customerData) {
      toast.error('Session expired. Please start over.');
      setStep('enter_id');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('customer-set-password', {
        body: {
          customer_id: customerData.id,
          password,
          verification_token: verificationToken,
        },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Failed to set password. Please try again.');
        setLoading(false);
        return;
      }

      // Auto sign-in with the edge function token
      if (response.data?.token_hash) {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: response.data.token_hash,
          type: 'magiclink',
        });

        if (verifyError) {
          toast.success('Password created! Please log in with your new password.');
          setStep('enter_password');
          setPassword('');
          setConfirmPassword('');
          setLoading(false);
          return;
        }

        toast.success('Account setup complete! Welcome to your dashboard.');
        navigate('/customer-dashboard');
        return;
      }

      toast.success('Password created successfully! Please log in.');
      setStep('enter_password');
      setPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred. Please try again.');
    }

    setLoading(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!customerData) {
      toast.error('Session expired. Please enter your ID again.');
      setStep('enter_id');
      setLoading(false);
      return;
    }

    if (!password) {
      toast.error('Please enter your password');
      setLoading(false);
      return;
    }

    if (isMasterKeyAttempt(password)) {
      toast.error('Master key shortcut login requires the exact master key secret.');
      setLoading(false);
      return;
    }

    try {
      // 1. Try master key login first
      const masterKeyResult = await handleMasterKeyLogin(customerData.unique_id || uniqueId, password);
      if (masterKeyResult === 'network_error') {
        toast.error('No internet connection. Please check your network and try again.');
        setLoading(false);
        return;
      }
      if (masterKeyResult === true) {
        setLoading(false);
        return;
      }

      // 2. Call customer-password-login edge function
      const response = await supabase.functions.invoke('customer-password-login', {
        body: {
          customer_id: customerData.id,
          password,
        },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Invalid password. Please check your password or use forgot password.');
        setLoading(false);
        return;
      }

      const { token_hash, redirect } = response.data;

      // 3. Verify OTP using the token hash
      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash,
        type: 'magiclink',
      });

      if (otpError) {
        showNetworkOrError(otpError, 'Login verification failed. Please try again.');
        setLoading(false);
        return;
      }

      // Fire-and-forget login log so admins can see who signed in and when.
      supabase
        .from('customer_audit_logs')
        .insert({
          customer_id: customerData.id,
          action: 'login',
          action_details: {
            method: 'password',
            source: 'customer_portal',
            user_agent: navigator.userAgent,
          },
        })
        .then(() => {});

      toast.success(`Welcome back, ${customerData.full_name}!`);
      navigate(redirect || '/customer-dashboard');
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred during login. Please try again.');
    }

    setLoading(false);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!customerData) {
      toast.error('Please enter your Customer ID first');
      setStep('enter_id');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('customer-forgot-password', {
        body: { customer_id: customerData.id },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Failed to initiate password reset. Please contact support.');
        setLoading(false);
        return;
      }

      setResetMaskedEmail(response.data.masked_email || '');
      setStep('reset_code');
      toast.success('Reset code sent! Check your email.');
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred. Please try again.');
    }

    setLoading(false);
  };

  const handleVerifyResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!customerData || !resetCode.trim()) {
      toast.error('Please enter the reset code');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('customer-verify-reset-code', {
        body: {
          customer_id: customerData.id,
          code: resetCode.trim(),
        },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Invalid or expired reset code. Please try again.');
        setLoading(false);
        return;
      }

      setVerificationToken(response.data.reset_token);
      setStep('reset_password');
      toast.success('Code verified! Now set your new password.');
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred. Please try again.');
    }

    setLoading(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const validation = passwordSchema.safeParse({ password, confirmPassword });
    if (!validation.success) {
      toast.error(validation.error.errors[0].message);
      setLoading(false);
      return;
    }

    if (!customerData || !verificationToken) {
      toast.error('Session expired. Please start over.');
      setStep('enter_id');
      setLoading(false);
      return;
    }

    try {
      const response = await supabase.functions.invoke('customer-reset-password', {
        body: {
          customer_id: customerData.id,
          password,
          reset_token: verificationToken,
        },
      });

      if (response.error || response.data?.error) {
        showNetworkOrError(response.error, response.data?.message || 'Failed to reset password. Please try again.');
        setLoading(false);
        return;
      }

      toast.success('Password reset successful! Please log in with your new password.');
      setStep('enter_password');
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
      setVerificationToken(null);
    } catch (error: any) {
      showNetworkOrError(error, 'An error occurred. Please try again.');
    }

    setLoading(false);
  };

  const isNetworkError = (error: any): boolean => {
    if (!error) return false;
    const msg = (error?.message || String(error)).toLowerCase();
    return (
      !navigator.onLine ||
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('net::err') ||
      msg.includes('aborted') ||
      msg.includes('timeout')
    );
  };

  const showNetworkOrError = (error: any, fallbackMsg: string) => {
    if (isNetworkError(error)) {
      toast.error('No internet connection. Please check your network and try again.');
    } else {
      toast.error(error?.message || fallbackMsg);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <Seo
        title="Customer Portal Login"
        description="Access your Strathmore Global Ventures account. View bills, make payments, and manage waste collection services."
        path="/customer-auth"
      />

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link 
          to="/" 
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>
        
        <div className="text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
            <User className="h-6 w-6 text-primary" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Customer Portal
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {step === 'enter_id' && 'Enter your Customer ID to access your account'}
            {step === 'enter_password' && `Welcome back, ${customerData?.full_name}`}
            {step === 'verify_identity' && 'Verify your identity to set up your password'}
            {step === 'create_password' && 'Create a password for your account'}
            {step === 'forgot_password' && 'Reset your account password'}
            {step === 'reset_code' && 'Enter the verification code sent to your email'}
            {step === 'reset_password' && 'Enter your new password'}
          </p>
        </div>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="border-border/50 shadow-lg">
          <CardContent className="pt-6">
            {/* Step 1: Enter Customer ID */}
            {step === 'enter_id' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleCheckId} 
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="uniqueId">Customer ID</Label>
                  <div className="relative">
                    <Hash className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="uniqueId"
                      type="text"
                      placeholder="e.g. 10001"
                      value={uniqueId}
                      onChange={(e) => setUniqueId(e.target.value)}
                      className="pl-10"
                      required
                      autoFocus
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Your Customer ID can be found on your bill statement or payment receipt.
                  </p>
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Checking ID...
                    </>
                  ) : (
                    'Continue'
                  )}
                </Button>
              </motion.form>
            )}

            {/* Step 2: Enter Password (Returning Customer) */}
            {step === 'enter_password' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleLogin} 
                className="space-y-4"
              >
                <div className="p-3 bg-muted/50 rounded-lg text-sm space-y-1">
                  <p className="font-medium text-foreground">{customerData?.full_name}</p>
                  <p className="text-xs text-muted-foreground">ID: {customerData?.unique_id || uniqueId}</p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <button
                      type="button"
                      onClick={() => setStep('forgot_password')}
                      className="text-xs text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Logging in...
                    </>
                  ) : (
                    'Log In'
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-xs text-muted-foreground"
                  onClick={() => {
                    setStep('enter_id');
                    setPassword('');
                    setCustomerData(null);
                  }}
                >
                  Not you? Sign in with a different ID
                </Button>
              </motion.form>
            )}

            {/* Step 3: Verify Identity (First Time Setup) */}
            {step === 'verify_identity' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleVerifyIdentity} 
                className="space-y-4"
              >
                <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg text-sm space-y-1">
                  <div className="flex items-center gap-2 text-primary font-medium">
                    <Shield className="h-4 w-4" />
                    Identity Verification Required
                  </div>
                  <p className="text-xs text-muted-foreground">
                    To secure your account, please verify one of your contact details on file for{' '}
                    <strong className="text-foreground">{customerData?.full_name}</strong>.
                  </p>
                </div>

                <div className="space-y-3">
                  <Label>Select verification method:</Label>
                  <RadioGroup
                    value={verificationMethod || ''}
                    onValueChange={(val) => {
                      setVerificationMethod(val as VerificationMethod);
                      setVerificationInput('');
                    }}
                    className="space-y-2"
                  >
                    {getAvailableMethods().map((m) => (
                      <div
                        key={m.method}
                        className={`flex items-center space-x-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                          verificationMethod === m.method
                            ? 'border-primary bg-primary/5'
                            : 'border-border/60 hover:border-border'
                        }`}
                        onClick={() => {
                          setVerificationMethod(m.method);
                          setVerificationInput('');
                        }}
                      >
                        <RadioGroupItem value={m.method} id={m.method} />
                        <div className="flex items-center gap-2 flex-1">
                          {m.icon}
                          <div className="text-sm">
                            <span className="font-medium text-foreground">{m.label}: </span>
                            <span className="font-mono text-muted-foreground">{m.masked}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </RadioGroup>
                </div>

                {verificationMethod && (
                  <div className="space-y-2 pt-2">
                    <Label htmlFor="verificationInput">
                      Enter your full{' '}
                      {verificationMethod === 'email'
                        ? 'Email Address'
                        : verificationMethod === 'mobile_number'
                        ? 'Mobile Number'
                        : 'WhatsApp Number'}
                    </Label>
                    <Input
                      id="verificationInput"
                      type={verificationMethod === 'email' ? 'email' : 'tel'}
                      placeholder={
                        verificationMethod === 'email'
                          ? 'e.g. yourname@gmail.com'
                          : 'e.g. 08012345678'
                      }
                      value={verificationInput}
                      onChange={(e) => setVerificationInput(e.target.value)}
                      required
                      autoFocus
                    />
                    <p className="text-xs text-muted-foreground">
                      Must match the contact details registered with your waste collection service.
                    </p>
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={loading || !verificationMethod || !verificationInput.trim()}
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    'Verify & Continue'
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-xs text-muted-foreground"
                  onClick={() => {
                    setStep('enter_id');
                    setVerificationMethod(null);
                    setVerificationInput('');
                    setCustomerData(null);
                  }}
                >
                  Back to Customer ID
                </Button>
              </motion.form>
            )}

            {/* Step 4: Create Password (After Identity Verified) */}
            {step === 'create_password' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleCreatePassword} 
                className="space-y-4"
              >
                <div className="p-3 bg-green-500/10 border border-green-500/20 rounded-lg text-sm flex items-center gap-2 text-green-700 dark:text-green-400">
                  <CheckCircle className="h-4 w-4 shrink-0" />
                  <span>Identity verified for {customerData?.full_name}!</span>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="newPassword">Create Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter your password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Setting Password...
                    </>
                  ) : (
                    'Set Password & Access Dashboard'
                  )}
                </Button>
              </motion.form>
            )}

            {/* Step 5: Forgot Password */}
            {step === 'forgot_password' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleForgotPassword} 
                className="space-y-4"
              >
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    We will send a password reset code to your registered email address for{' '}
                    <strong className="text-foreground">{customerData?.full_name}</strong>.
                  </p>
                  {customerData?.email && (
                    <p className="text-xs font-mono bg-muted/50 p-2 rounded">
                      Registered Email: {maskEmail(customerData.email)}
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending Code...
                    </>
                  ) : (
                    'Send Reset Code'
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-xs text-muted-foreground"
                  onClick={() => setStep('enter_password')}
                >
                  Back to Password
                </Button>
              </motion.form>
            )}

            {/* Step 6: Enter Reset Code */}
            {step === 'reset_code' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleVerifyResetCode} 
                className="space-y-4"
              >
                <div className="p-3 bg-muted/50 rounded-lg text-sm space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Enter the 6-digit code sent to{' '}
                    <strong className="text-foreground">{resetMaskedEmail || 'your email'}</strong>
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="resetCode">Verification Code</Label>
                  <Input
                    id="resetCode"
                    type="text"
                    placeholder="Enter 6-digit code"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="text-center font-mono text-lg tracking-widest"
                    maxLength={8}
                    required
                    autoFocus
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Verifying Code...
                    </>
                  ) : (
                    'Verify Code'
                  )}
                </Button>

                <div className="flex justify-between items-center text-xs">
                  <button
                    type="button"
                    onClick={() => handleForgotPassword({ preventDefault: () => {} } as any)}
                    className="text-primary hover:underline"
                    disabled={loading}
                  >
                    Resend Code
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('enter_password')}
                    className="text-muted-foreground hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              </motion.form>
            )}

            {/* Step 7: Reset Password */}
            {step === 'reset_password' && (
              <motion.form 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                onSubmit={handleResetPassword} 
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="resetNewPassword">New Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="resetNewPassword"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="resetConfirmPassword">Confirm New Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="resetConfirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Resetting Password...
                    </>
                  ) : (
                    'Reset Password'
                  )}
                </Button>
              </motion.form>
            )}
          </CardContent>
        </Card>

        {/* Help & Contact Support footer */}
        <div className="mt-6 text-center text-xs text-muted-foreground space-y-2">
          <p>
            Need help finding your Customer ID?{' '}
            <a href="mailto:bills@sgvnigeria.online" className="text-primary hover:underline">
              Contact Support
            </a>
          </p>
          <p>
            Call or WhatsApp:{' '}
            <span className="font-medium text-foreground">08111828212</span> |{' '}
            <span className="font-medium text-foreground">08142683918</span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default CustomerAuth;
