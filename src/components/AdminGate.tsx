import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { AlertTriangle, Loader2, Shield, ArrowLeft, Eye, EyeOff, RefreshCw, KeyRound as Lock } from 'lucide-react';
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
 */
const AdminGate = ({ children }: Props) => {
  const [status, setStatus] = useState<GateStatus>('checking');
  const statusRef = useRef<GateStatus>('checking');
  const lockWasActiveRef = useRef(false);
  const [lockSettings, setLockSettings] = useState<DeveloperGateSettings | null>(null);
  const [gateUnavailable, setGateUnavailable] = useState(false);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const updateStatus = useCallback((nextStatus: GateStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const refreshGateSettings = useCallback(async () => {
    const { data, error } = await supabase
      .from('developer_gate_settings')
      .select('is_locked, message, updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      setGateUnavailable(true);
      return null;
    }

    setGateUnavailable(false);
    setLockSettings(data);
    return data;
  }, []);

  const syncGateStatus = useCallback(async () => {
    const settings = await refreshGateSettings();
    if (!settings) {
      updateStatus('unavailable');
      return;
    }

    if (settings.is_locked) {
      lockWasActiveRef.current = true;
      sessionStorage.removeItem('admin_authenticated');
      sessionStorage.removeItem('admin_auth_time');
      try {
        sessionStorage.removeItem('sgv_cached_role');
      } catch (_) {}
      updateStatus('locked');
      return;
    }

    const wasLocked = lockWasActiveRef.current;
    lockWasActiveRef.current = false;

    if (wasLocked) {
      sessionStorage.removeItem('admin_authenticated');
      sessionStorage.removeItem('admin_auth_time');
      try {
        sessionStorage.removeItem('sgv_cached_role');
      } catch (_) {}
      updateStatus('login');
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    const adminFlag = sessionStorage.getItem('admin_authenticated');

    if (!session?.user || adminFlag !== 'true') {
      updateStatus('login');
      return;
    }

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', session.user.id);

    const roles = (roleRows ?? []).map((r) => r.role);
    if (!roles.includes('admin') && !roles.includes('super_admin')) {
      sessionStorage.removeItem('admin_authenticated');
      sessionStorage.removeItem('admin_auth_time');
      try {
        sessionStorage.removeItem('sgv_cached_role');
      } catch (_) {}
      updateStatus('login');
      return;
    }

    updateStatus('ready');
  }, [refreshGateSettings, updateStatus]);

  useEffect(() => {
    void syncGateStatus();

    const channel = supabase
      .channel('public:developer_gate_settings:admin_gate')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'developer_gate_settings',
          filter: 'id=eq.1',
        },
        () => {
          void syncGateStatus();
        }
      )
      .subscribe();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncGateStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [syncGateStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      toast.error('Please enter the admin password');
      return;
    }

    setLoading(true);

    try {
      const { data: settingsData, error: settingsError } = await supabase.functions.invoke(
        'developer-gate',
        { body: {} }
      );

      if (settingsError || !settingsData) {
        setGateUnavailable(true);
        updateStatus('unavailable');
        toast.error('Unable to verify admin gate access status.');
        setLoading(false);
        return;
      }

      setGateUnavailable(false);
      setLockSettings(settingsData);

      if (settingsData.is_locked) {
        lockWasActiveRef.current = true;
        sessionStorage.removeItem('admin_authenticated');
        sessionStorage.removeItem('admin_auth_time');
        try {
          sessionStorage.removeItem('sgv_cached_role');
        } catch (_) {}
        updateStatus('locked');
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.functions.invoke(
        'admin-login',
        { body: { username: 'Admin', password } }
      );

      if (authError || !authData?.success) {
        toast.error(authData?.error || 'Invalid password. Access denied.');
        setLoading(false);
        return;
      }

      if (authData.session) {
        await supabase.auth.setSession(authData.session);
      }

      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', authData.user.id);

      const roles = (roleRows ?? []).map((r) => r.role);
      const isSuperAdmin = roles.includes('super_admin');
      const isAdmin = roles.includes('admin');

      if (!isAdmin && !isSuperAdmin) {
        toast.error('Account does not have admin privileges.');
        await supabase.auth.signOut();
        setLoading(false);
        return;
      }

      sessionStorage.setItem('admin_authenticated', 'true');
      sessionStorage.setItem('admin_auth_time', Date.now().toString());
      try {
        sessionStorage.setItem('sgv_cached_role', isSuperAdmin ? 'super_admin' : 'admin');
      } catch (_) {}

      await supabase.from('admin_audit_logs').insert({
        admin_email: authData.user.email,
        action: 'admin_login',
        target_entity: 'portal',
        details: { method: 'admin_gate', role: isSuperAdmin ? 'super_admin' : 'admin' },
      });

      updateStatus('ready');
      toast.success('Admin authentication successful');
    } catch (err: any) {
      toast.error('An error occurred during authentication. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setLoading(true);
    const { data, error } = await supabase.functions.invoke('admin-password-reset', {
      body: { action: 'request_reset' },
    });
    setLoading(false);
    if (error || data?.error) {
      toast.error('The reset link could not be sent. Please try again.');
    } else {
      toast.success(`A password reset link has been sent to ${data?.masked_email || 'the admin reset email'}.`);
    }
  };

  if (lockSettings?.is_locked) {
    return (
      <>
        <Seo
          title="Admin | Strathmore Global Ventures"
          description="Notice"
          path="/admin"
          noindex
        />
        <main className="flex min-h-screen items-center justify-center bg-background p-6">
          <div
            role="alert"
            aria-live="assertive"
            className="w-full max-w-lg whitespace-pre-wrap break-words rounded-lg border border-destructive/40 bg-destructive/10 p-6 text-center text-base font-medium text-destructive shadow-sm"
          >
            {lockSettings.message}
          </div>
        </main>
      </>
    );
  }

  if (gateUnavailable || status === 'unavailable') {
    return (
      <>
        <Seo
          title="Admin Access Check | Strathmore Global Ventures"
          description="Admin sign-in is unavailable while access status is being checked."
          path="/admin"
          noindex
        />
        <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-white via-slate-50 to-white p-4">
          <Card className="w-full max-w-md bg-white border-slate-200/80 shadow-xl shadow-slate-200/40 rounded-2xl">
            <CardHeader className="items-center text-center pt-8">
              <div className="w-12 h-12 rounded-xl bg-destructive/10 text-destructive flex items-center justify-center mb-3">
                <AlertTriangle className="h-6 w-6" aria-hidden="true" />
              </div>
              <CardTitle className="text-xl font-semibold font-display text-slate-900 tracking-tight">
                Access status could not be verified
              </CardTitle>
              <CardDescription className="text-slate-500 text-sm mt-1">
                Admin sign-in is paused until the current access status can be confirmed.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 px-6 pb-8">
              <Button
                type="button"
                className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all"
                onClick={() => void syncGateStatus()}
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                Retry
              </Button>
              <Button asChild variant="ghost" className="text-slate-500 hover:text-slate-800">
                <Link to="/">Back to Home</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </>
    );
  }

  if (status === 'ready') return <>{children}</>;

  return (
    <>
      <Seo
        title="Admin Login | Strathmore Global Ventures"
        description="Secure admin sign-in for managing customers, billing, payments, and portal operations for Strathmore Global Ventures."
        path="/admin"
        noindex
      />
      <div className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-white flex items-center justify-center p-4 overflow-hidden auth-input-white">
        {/* Subtle geometric background matching customer login */}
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
                <Shield className="h-7 w-7 text-white" />
              </motion.div>
              <CardTitle className="text-xl font-semibold font-display text-slate-900 tracking-tight">
                Admin Login
              </CardTitle>
              <CardDescription className="text-slate-500 text-sm mt-1">
                Sign in to your admin dashboard
              </CardDescription>
            </CardHeader>

            <CardContent className="px-6 pb-8">
              {status === 'checking' ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-slate-600" />
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="admin-username" className="flex items-center gap-2 text-slate-600 text-sm">
                      <Shield className="h-3.5 w-3.5" />
                      Username
                    </Label>
                    <Input
                      id="admin-username"
                      type="text"
                      value="Admin"
                      readOnly
                      className="h-11 bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed rounded-xl font-medium"
                      aria-readonly="true"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="admin-password" className="flex items-center gap-2 text-slate-600 text-sm">
                      <Lock className="h-3.5 w-3.5" />
                      Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="admin-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-11 pr-10 bg-slate-50 border-slate-200 focus:border-slate-400 focus:ring-slate-400/20 rounded-xl transition-colors"
                        autoComplete="current-password"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-medium transition-all duration-200 hover:shadow-lg hover:shadow-slate-900/20"
                    disabled={loading}
                  >
                    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Sign In as Admin'}
                  </Button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleForgotPassword}
                    className="w-full text-sm text-slate-500 hover:text-slate-800 transition-colors font-medium mt-1"
                  >
                    Forgot password?
                  </button>
                </form>
              )}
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

export default AdminGate;
