import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { usePagination } from '@/hooks/usePagination';

interface LogRow {
  id: string;
  admin_email: string | null;
  admin_name: string | null;
  admin_role: string | null;
  changed_at: string;
}

export default function AdminPasswordChange() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [logs, setLogs] = useState<LogRow[]>([]);

  const loadLogs = useCallback(async () => {
    const { data } = await supabase
      .from('admin_password_change_logs')
      .select('id, admin_email, admin_name, admin_role, changed_at')
      .order('changed_at', { ascending: false })
      .limit(200);
    setLogs((data as LogRow[]) || []);
  }, []);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(logs);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) { toast.error('The new password must be at least 8 characters.'); return; }
    if (next !== confirm) { toast.error('The new passwords do not match.'); return; }

    setSaving(true);
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes?.user;
      if (!user?.email) { toast.error('You are not signed in.'); return; }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: current,
      });
      if (verifyError) { toast.error('The current password is not correct.'); return; }

      const { error: updateError } = await supabase.auth.updateUser({ password: next });
      if (updateError) { toast.error(updateError.message); return; }

      const { data: profile } = await supabase
        .from('profiles')
        .select('email, full_name, role')
        .eq('id', user.id)
        .maybeSingle();

      await supabase.from('admin_password_change_logs').insert({
        admin_id: user.id,
        admin_email: profile?.email || user.email,
        admin_name: profile?.full_name || null,
        admin_role: profile?.role || null,
        user_agent: navigator.userAgent,
      });

      setCurrent(''); setNext(''); setConfirm('');
      toast.success('Your password has been changed.');
      loadLogs();
    } catch {
      toast.error('The password could not be changed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-display text-base">
            <KeyRound className="h-5 w-5 text-primary" />
            Change your password
          </CardTitle>
          <CardDescription className="text-xs">
            This changes only the account you are signed in with. Other accounts are not affected.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3 max-w-sm">
            <div className="space-y-1.5">
              <Label htmlFor="cur-pass" className="text-xs">Current password</Label>
              <Input id="cur-pass" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-pass" className="text-xs">New password</Label>
              <Input id="new-pass" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="conf-pass" className="text-xs">Confirm new password</Label>
              <Input id="conf-pass" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </div>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Change password
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="font-display text-base">Password change records</CardTitle>
          <CardDescription className="text-xs">Every password change, with who made it and when.</CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No password changes recorded yet.</p>
          ) : (
            <>
              <div className="space-y-2">
                {pageItems.map((l) => (
                  <div key={l.id} className="rounded-lg border border-border/50 p-3 bg-muted/20 flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{l.admin_name || l.admin_email || 'Account'}</p>
                      <p className="text-xs text-muted-foreground">{l.admin_email}</p>
                    </div>
                    <div className="text-right">
                      {l.admin_role && <Badge variant="outline" className="text-[10px] mb-1">{l.admin_role.replace('_', ' ')}</Badge>}
                      <p className="text-xs text-muted-foreground">{format(new Date(l.changed_at), 'd MMM yyyy, h:mm a')}</p>
                    </div>
                  </div>
                ))}
              </div>
              {totalPages > 1 && (
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  startIndex={startIndex}
                  endIndex={endIndex}
                  onPage={setPage}
                  hasNext={hasNext}
                  hasPrev={hasPrev}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
