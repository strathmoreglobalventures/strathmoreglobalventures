import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Loader2, Lock, Eye, EyeOff, CheckCircle, ShieldAlert } from 'lucide-react';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';

const passwordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string().min(6, 'Password must be at least 6 characters'),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

const ResetPassword = () => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  // Read the recovery marker synchronously: the auth client clears the URL hash
  // as soon as it processes the link, so a later check can miss it.
  const [isRecovery, setIsRecovery] = useState(() => {
    try {
      const h = new URLSearchParams(window.location.hash.substring(1));
      const q = new URLSearchParams(window.location.search);
      return h.get('type') === 'recovery' || q.get('type') === 'recovery' || !!q.get('code');
    } catch { return false; }
  });
  const [checking, setChecking] = useState(!isRecovery);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        setChecking(false);
      }
    });
    // Fallback: if the link was already processed, a fresh session from the link is present.
    const t = setTimeout(async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session && !isRecovery) {
        const amr = (data.session.user as any)?.amr || [];
        const recent = Date.now() / 1000 - (data.session.expires_at ?? 0) + (data.session.expires_in ?? 3600) < 120;
        if (recent || amr.some((a: any) => a?.method === 'recovery' || a?.method === 'otp')) setIsRecovery(true);
      }
      setChecking(false);
    }, 1200);
    return () => { subscription.unsubscribe(); clearTimeout(t); };
  }, [isRecovery]);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = passwordSchema.safeParse({ password, confirmPassword });
    if (!validation.success) {
      toast.error(validation.error.errors[0].message);
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      toast.error(error.message);
    } else {
      setDone(true);
      toast.success('Password updated. Please sign in with your new password.');
      try { localStorage.removeItem('sgv_last_role'); } catch { /* noop */ }
      await supabase.auth.signOut();
      setTimeout(() => navigate('/admin', { replace: true }), 1500);
    }
  };

  if (checking && !isRecovery && !done) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4 dark">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isRecovery && !done) {
    return (
      <>
        <Seo
          title="Reset Password | Strathmore Global Ventures"
          description="Reset your Strathmore Global Ventures account password securely to regain access to your waste disposal billing portal."
          path="/reset-password"
          noindex
        />
        <div className="min-h-screen bg-background flex items-center justify-center p-4 dark">
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <ShieldAlert className="h-12 w-12 mx-auto text-destructive mb-4" />
              <CardTitle>Invalid Reset Link</CardTitle>
              <CardDescription>This link is invalid or has expired. Please request a new password reset.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => navigate('/admin')}>
                Back to Login
              </Button>
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  if (done) {
    return (
      <>
        <Seo
          title="Password Updated | Strathmore Global Ventures"
          description="Your password has been updated successfully. Return to the Strathmore Global Ventures billing portal to sign in."
          path="/reset-password"
          noindex
        />
        <div className="min-h-screen bg-background flex items-center justify-center p-4 dark">
          <Card className="w-full max-w-md">
            <CardHeader className="text-center">
              <CheckCircle className="h-12 w-12 mx-auto text-green-500 mb-4" />
              <CardTitle>Password Updated!</CardTitle>
              <CardDescription>Redirecting you to login…</CardDescription>
            </CardHeader>
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <Seo
        title="Set New Password | Strathmore Global Ventures"
        description="Create a new secure password to restore access to your Strathmore Global Ventures customer account."
        path="/reset-password"
        noindex
      />
      <div className="min-h-screen bg-background flex items-center justify-center p-4 dark auth-input-white">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          <Card className="border-border/50 shadow-2xl">
            <CardHeader className="text-center pb-2">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.2, type: 'spring', stiffness: 200 }}
                className="mx-auto w-14 h-14 bg-primary rounded-xl flex items-center justify-center mb-4 shadow-lg"
              >
                <Lock className="h-7 w-7 text-primary-foreground" />
              </motion.div>
              <CardTitle className="text-xl font-semibold">Set New Password</CardTitle>
              <CardDescription>Enter your new password below</CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleReset} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password" className="flex items-center gap-2">
                    <Lock className="h-4 w-4 text-muted-foreground" />
                    New Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter new password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-12 pr-10"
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
                      placeholder="Confirm new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-12 pr-10"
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

                <Button type="submit" className="w-full h-12" disabled={loading}>
                  {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Update Password'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </>
  );
};

export default ResetPassword;
