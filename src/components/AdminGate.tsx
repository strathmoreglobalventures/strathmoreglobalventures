import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Shield, ArrowLeft, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';

interface Props {
  children: React.ReactNode;
}

type GateStatus = 'checking' | 'login' | 'ready' | 'locked' | 'unavailable';

interface DeveloperGateSettings {
  is_locked: boolean;
  message: string;
  updated_at: string;
}

/**
 * Admin gate: the ONLY entrance to the admin dashboard.
 * Unauthenticated visitors see the admin login at /admin;
 * an authenticated admin sees the dashboard directly.
 * Color scheme and styling strictly match the Super Admin login portal.
 */
const AdminGate = ({ children }: Props) => {
  const [status, setStatus] = useState<GateStatus>('checking');
  const statusRef = useRef<GateStatus>('checking');
  const lockWasActiveRef = useRef(false);
  const [lockSettings, setLockSettings] = useState<DeveloperGateSettings | null>(null);
  const [gateUnavailable, setGateUnavailable] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const updateStatus = useCallback((nextStatus: GateStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const refreshGateSettings = useCallback(async (retries = 2): Promise<DeveloperGateSettings | null> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const { data, error } = await supabase
          .from('developer_gate_settings')
          .select('is_locked, message, updated_at')
          .eq('id', 1)
          .maybeSingle();

        if (!error && data) {
          setGateUnavailable(false);
          setLockSettings(data);
          return data;
        }

        if (error) {
          console.warn(`[AdminGate] Gate check attempt ${attempt + 1} failed:`, error.message);
        }
      } catch (err) {
        console.warn(`[AdminGate] Gate check attempt ${attempt + 1} exception:`, err);
      }

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }

    setGateUnavailable(true);
    return null;
  }, []);

  const endAdminSession = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // The lock screen still blocks the dashboard if local sign-out cannot complete.
    }
    try { localStorage.removeItem('sgv_last_role'); } catch { /* noop */ }
  }, []);

  const enforceLockout = useCallback(async () => {
    lockWasActiveRef.current = true;
    updateStatus('locked');
    await endAdminSession();
  }, [endAdminSession, updateStatus]);

  const verifySession = useCallback(async () => {
    updateStatus('checking');
    const gate = await refreshGateSettings(2);
    if (!gate) {
      updateStatus('unavailable');
      return;
    }
    if (gate.is_locked) {
      await enforceLockout();
      return;
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        updateStatus('login');
        return;
      }
      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', session.user.id);
      const roles = new Set((roleRows ?? []).map(({ role }) => role));

      if (roles.has('admin')) {
        const latestGate = await refreshGateSettings(1);
        if (!latestGate) {
          updateStatus('unavailable');
          return;
        }
        if (latestGate.is_locked) {
          await enforceLockout();
          return;
        }
        try { localStorage.setItem('sgv_last_role', 'admin'); } catch { /* noop */ }
        updateStatus('ready');
        return;
      }
      if (roles.has('super_admin')) {
        try { localStorage.setItem('sgv_last_role', 'super_admin'); } catch { /* noop */ }
        navigate('/super-admin', { replace: true });
        return;
      }
      // Authenticated but not an admin — clear the session and show login.
      await supabase.auth.signOut({ scope: 'local' });
    } catch { /* noop */ }
    updateStatus('login');
  }, [enforceLockout, navigate, refreshGateSettings, updateStatus]);

  const applyGateSettings = useCallback((nextSettings: DeveloperGateSettings) => {
    setLockSettings(nextSettings);
    setGateUnavailable(false);

    if (nextSettings.is_locked) {
      void enforceLockout();
      return;
    }

    if (lockWasActiveRef.current) {
      lockWasActiveRef.current = false;
      void endAdminSession().finally(() => updateStatus('login'));
      return;
    }

    if (statusRef.current === 'unavailable' || statusRef.current === 'locked') {
      void verifySession();
    }
  }, [endAdminSession, enforceLockout, updateStatus, verifySession]);

  const syncGateStatus = useCallback(async () => {
    setRetrying(true);
    const latestGate = await refreshGateSettings(2);
    setRetrying(false);
    if (!latestGate) {
      updateStatus('unavailable');
      return;
    }
    applyGateSettings(latestGate);
  }, [applyGateSettings, refreshGateSettings, updateStatus]);

  useEffect(() => {
    void verifySession();

    let hasSubscribed = false;
    const channel = supabase
      .channel(`developer-gate-admin-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'developer_gate_settings',
          filter: 'id=eq.1',
        },
        (payload) => {
          const next = payload.new as Partial<DeveloperGateSettings>;
          if (
            typeof next.is_locked !== 'boolean' ||
            typeof next.message !== 'string' ||
            typeof next.updated_at !== 'string'
          ) return;
          applyGateSettings(next as DeveloperGateSettings);
        },
      )
      .subscribe((subscriptionStatus) => {
        if (subscriptionStatus === 'SUBSCRIBED') {
          if (hasSubscribed) void syncGateStatus();
          hasSubscribed = true;
        }
      });

    const handleFocus = () => void syncGateStatus();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void syncGateStatus();
    }, 30_000);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      void supabase.removeChannel(channel);
    };
  }, [applyGateSettings, syncGateStatus, verifySession]);

  // Live sign-out returns to login.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setPassword('');
        updateStatus('login');
      }
    });
    return () => subscription.unsubscribe();
  }, [updateStatus]);

  const isNetworkError = (error: unknown): boolean => {
    if (!navigator.onLine) return true;
    const msg = error instanceof Error ? error.message : String(error ?? '');
    return /Failed to fetch|NetworkError|net::ERR_|FunctionsFetchError|AuthRetryableFetchError|timeout|aborted|Load failed/i.test(msg);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = password.trim();
    if (!pwd) {
      toast.error('Enter your admin password to continue');
      return;
    }
    if (!navigator.onLine) {
      toast.error('No internet connection. Please check your network and try again.');
      return;
    }

    setLoading(true);
    try {
      const gate = await refreshGateSettings(2);
      if (!gate) {
        updateStatus('unavailable');
        toast.error('Admin access status could not be verified. Please retry.');
        setLoading(false);
        return;
      }
      if (gate.is_locked) {
        await enforceLockout();
        setLoading(false);
        return;
      }

      const response = await supabase.functions.invoke('master-key-login', {
        body: { customer_code: 'admin', password: pwd },
      });

      if (response.error || response.data?.error) {
        toast.error(isNetworkError(response.error) ? 'No internet connection. Please check your network and try again.' : 'Invalid admin credentials. Please try again.');
        setLoading(false);
        return;
      }

      const { token_hash } = response.data;
      const { error: otpError } = await supabase.auth.verifyOtp({ token_hash, type: 'magiclink' });
      if (otpError) {
        toast.error(isNetworkError(otpError) ? 'No internet connection. Please check your network and try again.' : 'Session verification failed. Please try again.');
        setLoading(false);
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error('Authentication failed.');
        setLoading(false);
        return;
      }

      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id);
      const roles = new Set((roleRows ?? []).map(({ role }) => role));
      if (!roles.has('admin')) {
        await supabase.auth.signOut({ scope: 'local' });
        toast.error('Unauthorised access');
        setLoading(false);
        return;
      }

      const latestGate = await refreshGateSettings(1);
      if (!latestGate) {
        await supabase.auth.signOut({ scope: 'local' });
        updateStatus('unavailable');
        toast.error('Admin access status could not be verified. Please retry.');
        setLoading(false);
        return;
      }
      if (latestGate.is_locked) {
        await enforceLockout();
        setLoading(false);
        return;
      }

      try { localStorage.setItem('sgv_last_role', 'admin'); } catch { /* noop */ }
      toast.success('Welcome, Admin!');
      updateStatus('ready');
    } catch (error) {
      toast.error(isNetworkError(error) ? 'No internet connection. Please check your network and try again.' : 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setLoading(true);
    const { data, error } = await supabase.functions.invoke('admin-password-reset', {
      body: { redirect_to: `${window.location.origin}/reset-password` },
    });
    setLoading(false);
    if (error || data?.error) {
      toast.error('The reset link could not be sent. Please try again.');
    } else {
      toast.success(`A password reset link has been sent to ${data?.masked_email || 'the admin reset email'}.`);
    }
  };

  // 1. Lock screen state (active developer lockout)
  if (lockSettings?.is_locked) {
    return (
      <>
        <Seo
          title="Admin | Strathmore Global Ventures"
          description="Notice"
          path="/admin"
          noindex
        />
        <main className="min-h-screen bg-background flex items-center justify-center p-6 dark">
          <div
            role="alert"
            aria-live="assertive"
            className="w-full max-w-lg whitespace-pre-wrap break-words rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-center text-base font-medium text-destructive shadow-2xl"
          >
            {lockSettings.message}
          </div>
        </main>
      </>
    );
  }

  // 2. Unavailable state (network failure or unconfirmed access)
  if (gateUnavailable || status === 'unavailable') {
    return (
      <>
        <Seo
          title="Admin Access Check | Strathmore Global Ventures"
          description="Admin sign-in is unavailable while access status is being checked."
          path="/admin"
          noindex
        />
        <div className="min-h-screen bg-background flex items-center justify-center p-4 overflow-hidden dark auth-input-white">
          <div className="fixed inset-0 pointer-events-none">
            <div className="absolute inset-0 bg-gradient-to-br from-secondary/5 via-transparent to-accent/5" />
            <div className="absolute top-1/3 -left-10 w-72 h-72 bg-secondary/10 rounded-full blur-3xl" />
            <div className="absolute bottom-1/3 -right-10 w-72 h-72 bg-accent/10 rounded-full blur-3xl" />
          </div>

          <div className="w-full max-w-md relative z-10">
            <div className="mb-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors group"
              >
                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
                Back to Home
              </Link>
            </div>

            <Card className="glass-strong border-border/50 shadow-2xl">
              <CardHeader className="text-center pb-2">
                <div className="mx-auto w-16 h-16 bg-gradient-to-br from-amber-500/20 to-destructive/20 border border-amber-500/30 rounded-2xl flex items-center justify-center mb-4 shadow-lg">
                  <AlertTriangle className="h-8 w-8 text-amber-500" aria-hidden="true" />
                </div>
                <CardTitle className="text-2xl font-bold font-display">Access Verification Paused</CardTitle>
                <CardDescription className="text-sm mt-2 text-muted-foreground">
                  The gate access status could not be verified with the server. This may be due to a momentary network interruption or server connection latency.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 pt-4">
                <Button
                  type="button"
                  onClick={() => void syncGateStatus()}
                  disabled={retrying}
                  className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-[1.01]"
                >
                  {retrying ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Checking Access...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                      Retry Access Check
                    </>
                  )}
                </Button>
                <Button asChild variant="ghost" className="w-full text-muted-foreground hover:text-foreground">
                  <Link to="/">Back to Home</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </>
    );
  }

  if (status === 'ready') return <>{children}</>;

  // 3. Admin login form matching Super Admin aesthetics
  return (
    <>
      <Seo
        title="Admin Login | Strathmore Global Ventures"
        description="Secure admin sign-in for managing customers, billing, payments, and portal operations for Strathmore Global Ventures."
        path="/admin"
        noindex
      />
      <div className="min-h-screen bg-background flex items-center justify-center p-4 overflow-hidden dark auth-input-white">
        {/* Animated Background Orbs */}
        <div className="fixed inset-0 pointer-events-none">
          <div className="absolute inset-0 bg-gradient-to-br from-secondary/5 via-transparent to-accent/5" />
          <motion.div
            animate={{ x: [0, 50, 0], y: [0, -30, 0] }}
            transition={{ duration: 15, repeat: Infinity, ease: 'linear' }}
            className="absolute top-1/3 -left-10 w-72 h-72 bg-secondary/10 rounded-full blur-3xl"
          />
          <motion.div
            animate={{ x: [0, -50, 0], y: [0, 30, 0] }}
            transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
            className="absolute bottom-1/3 -right-10 w-72 h-72 bg-accent/10 rounded-full blur-3xl"
          />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="w-full max-w-md relative z-10"
        >
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2, duration: 0.4 }}
          >
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 transition-colors group"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              Back to Home
            </Link>
          </motion.div>

          <Card className="glass-strong border-border/50 shadow-2xl">
            <CardHeader className="text-center pb-2">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.3, duration: 0.4, type: 'spring', stiffness: 200 }}
                className="mx-auto w-16 h-16 bg-gradient-to-br from-primary to-emerald-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-primary/20"
              >
                <Shield className="h-8 w-8 text-white" />
              </motion.div>
              <CardTitle className="text-2xl font-bold font-display text-foreground">Admin Login</CardTitle>
              <CardDescription className="text-muted-foreground">Sign in to your admin dashboard</CardDescription>
            </CardHeader>

            <CardContent>
              {status === 'checking' ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="admin-username" className="flex items-center gap-2 text-foreground font-medium">
                      <Shield className="h-4 w-4 text-muted-foreground" />
                      Username
                    </Label>
                    <Input
                      id="admin-username"
                      type="text"
                      value="Admin"
                      readOnly
                      className="h-12 bg-muted/50 border-border/50 text-muted-foreground cursor-not-allowed"
                      aria-readonly="true"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="admin-password" className="flex items-center gap-2 text-foreground font-medium">
                      Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="admin-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-primary/50 transition-colors"
                        autoComplete="current-password"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-12 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl shadow-lg shadow-primary/20 transition-all hover:scale-[1.01]"
                    disabled={loading}
                  >
                    {loading ? <Loader2 className="h-5 w-5 animate-spin text-primary-foreground" /> : 'Sign In as Admin'}
                  </Button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleForgotPassword}
                    className="w-full text-sm text-primary hover:text-primary/80 transition-colors text-center pt-1"
                  >
                    Forgot password?
                  </button>
                </form>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </>
  );
};

export default AdminGate;
