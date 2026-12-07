import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createAdminSession, logSuperAdminActivity } from '@/lib/superAdminSession';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Loader2, ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';

interface Props {
  children: React.ReactNode;
}

type GateStatus = 'checking' | 'login' | 'ready';

/**
 * Super Admin gate: the ONLY entrance to the super-admin dashboard.
 * Unauthenticated visitors see the super-admin login at /super-admin;
 * an authenticated super admin sees the dashboard directly.
 */
const SuperAdminGate = ({ children }: Props) => {
  const cachedIsSuperAdmin = (() => {
    try { return localStorage.getItem('sgv_last_role') === 'super_admin'; } catch { return false; }
  })();

  const [status, setStatus] = useState<GateStatus>(cachedIsSuperAdmin ? 'ready' : 'checking');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  const verifySession = useCallback(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setStatus('login');
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();

      if (profile?.role === 'super_admin') {
        try { localStorage.setItem('sgv_last_role', 'super_admin'); } catch { /* noop */ }
        setStatus('ready');
        return;
      }
      // Authenticated but not a super admin — clear the session and show login.
      await supabase.auth.signOut({ scope: 'local' });
    } catch { /* noop */ }
    setStatus('login');
  }, []);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  // Live sign-out (e.g. logout button inside the dashboard) returns to login.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setPassword('');
        setStatus('login');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const isNetworkError = (error: unknown): boolean => {
    if (!navigator.onLine) return true;
    const msg = error instanceof Error ? error.message : String(error ?? '');
    return /Failed to fetch|NetworkError|net::ERR_|FunctionsFetchError|AuthRetryableFetchError|timeout|aborted|Load failed/i.test(msg);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = password.trim();
    if (!pwd) {
      toast.error('Enter your super admin password to continue');
      return;
    }
    if (!navigator.onLine) {
      toast.error('No internet connection. Please check your network and try again.');
      return;
    }

    setLoading(true);
    try {
      const response = await supabase.functions.invoke('master-key-login', {
        body: { customer_code: 'superadmin', password: pwd },
      });

      if (response.error || response.data?.error) {
        toast.error(isNetworkError(response.error) ? 'No internet connection. Please check your network and try again.' : 'Invalid super admin credentials. Please try again.');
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
      if (!roles.has('super_admin')) {
        await supabase.auth.signOut({ scope: 'local' });
        toast.error('Unauthorised access');
        setLoading(false);
        return;
      }

      await createAdminSession(user.id);
      await logSuperAdminActivity({
        action_type: 'LOGIN',
        module: 'auth',
        description: 'Super Admin logged in',
      });

      try { localStorage.setItem('sgv_last_role', 'super_admin'); } catch { /* noop */ }
      toast.success('Welcome, Super Admin!');
      setStatus('ready');
    } catch (error) {
      toast.error(isNetworkError(error) ? 'No internet connection. Please check your network and try again.' : 'An unexpected error occurred');
    }
    setLoading(false);
  };

  if (status === 'ready') return <>{children}</>;

  return (
    <>
      <Seo
        title="Super Admin Login | Strathmore Global Ventures"
        description="Restricted executive sign-in for Strathmore Global Ventures super administration."
        path="/super-admin"
        noindex
      />
      <div className="min-h-screen bg-background flex items-center justify-center p-4 overflow-hidden dark auth-input-white">
        {/* Animated Background */}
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
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 transition-colors group"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              Back to Home
            </button>
          </motion.div>

          <Card className="glass-strong border-border/50 shadow-2xl">
            <CardHeader className="text-center pb-2">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.3, duration: 0.4, type: 'spring', stiffness: 200 }}
                className="mx-auto w-16 h-16 gradient-secondary rounded-2xl flex items-center justify-center mb-4 shadow-lg"
              >
                <ShieldCheck className="h-8 w-8 text-white" />
              </motion.div>
              <CardTitle className="text-2xl font-bold font-display">Super Admin Login</CardTitle>
              <CardDescription>Restricted executive access — enter your password to continue</CardDescription>
            </CardHeader>

            <CardContent>
              {status === 'checking' ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-secondary" />
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="sa-username" className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                      Username
                    </Label>
                    <Input
                      id="sa-username"
                      type="text"
                      value="Superadmin"
                      readOnly
                      className="h-12 bg-muted/50 border-border/50 text-muted-foreground cursor-not-allowed"
                      aria-readonly="true"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sa-password">Password</Label>
                    <div className="relative">
                      <Input
                        id="sa-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="h-12 pr-10 bg-muted/50 border-border/50 focus:border-secondary/50 transition-colors"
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
                    className="w-full h-12 gradient-secondary hover:opacity-90 transition-all duration-300 hover:scale-[1.02] hover:shadow-lg"
                    disabled={loading}
                  >
                    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Sign In as Super Admin'}
                  </Button>

                  <p className="text-center text-xs text-muted-foreground">
                    Forgot your password? Contact strathmoreglobalventures@gmail.com
                  </p>
                </form>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </>
  );
};

export default SuperAdminGate;
