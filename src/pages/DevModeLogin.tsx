import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { toast } from 'sonner';
import { Loader2, KeyRound, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { supabase } from '@/integrations/supabase/client';

const DevModeLogin = () => {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const customerUniqueId = (location.state as { customerUniqueId?: string })?.customerUniqueId;
  const customerName = (location.state as { customerName?: string })?.customerName;

  if (!customerUniqueId) {
    navigate('/customer-auth');
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await supabase.functions.invoke('dev-mode-login', {
        body: { customer_unique_id: customerUniqueId, password },
      });

      if (response.error || response.data?.error) {
        toast.error(response.data?.error || 'Invalid Master Key');
        setLoading(false);
        return;
      }

      const { token_hash } = response.data;

      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash,
        type: 'magiclink',
      });

      if (otpError) {
        toast.error('Authentication failed');
        setLoading(false);
        return;
      }

      // Store dev mode flag in sessionStorage
      sessionStorage.setItem('dev_mode', 'true');
      sessionStorage.setItem('dev_mode_customer_id', customerUniqueId);

      toast.success(`Dev Mode: Logged in as ${response.data.customer_name}`);
      navigate('/customer-dashboard');
    } catch {
      toast.error('An unexpected error occurred');
    }

    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md relative z-10"
      >
        <Card className="bg-card/95 backdrop-blur-sm border-border/50 shadow-xl">
          <CardHeader className="text-center space-y-2">
            <div className="w-14 h-14 mx-auto bg-amber-500/20 rounded-xl flex items-center justify-center mb-2">
              <KeyRound className="h-7 w-7 text-amber-500" />
            </div>
            <CardTitle className="text-xl font-bold text-foreground">Dev Mode Access</CardTitle>
            <CardDescription className="text-muted-foreground">
              Accessing account for Customer {customerUniqueId}
              {customerName && <span className="block mt-1 font-medium text-foreground/80">{customerName}</span>}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="master-key" className="text-foreground">Master Key</Label>
                <div className="relative">
                  <Input
                    id="master-key"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter Master Key"
                    required
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={loading || !password}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <KeyRound className="h-4 w-4 mr-2" />}
                Authenticate
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => navigate('/customer-auth')}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Login
              </Button>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
};

export default DevModeLogin;
