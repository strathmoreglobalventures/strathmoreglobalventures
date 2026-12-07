import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { KeyRound, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';

interface Row {
  id: string;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  details: Record<string, unknown> | null;
  success: boolean;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

const label = (k: string) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const fmt = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));

const PasswordAuditLog = () => {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('admin_password_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      setRows((data as Row[]) ?? []);
      setLoading(false);
    };
    load();
    const ch = supabase
      .channel(`pw-audit-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_password_audit_logs' }, (p) =>
        setRows((prev) => [p.new as Row, ...prev].slice(0, 500)))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(rows);

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <KeyRound className="h-5 w-5 text-primary" />
          Password Audit Log
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{rows.length}</Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          Every process confirmed with the admin login password, including failed attempts
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <p className="text-center py-8 text-sm text-muted-foreground">No password-confirmed actions yet</p>
        ) : (
          <>
            <div className="space-y-2">
              {pageItems.map((r) => {
                const entries = Object.entries(r.details ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '');
                return (
                  <div key={r.id} className="p-3 rounded-lg bg-muted/20 border border-border/30 text-xs space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={r.success ? 'secondary' : 'destructive'} className="text-[10px] px-1.5 py-0">
                        {r.success ? 'Approved' : 'Wrong password'}
                      </Badge>
                      <span className="font-medium text-foreground">{r.action}</span>
                      <span className="ml-auto text-muted-foreground whitespace-nowrap">
                        {format(new Date(r.created_at), 'dd MMM yyyy, h:mm:ss a')}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      By: {r.actor_email ?? 'Unknown'} {r.actor_role ? `(${r.actor_role.replace('_', ' ')})` : ''}
                      {r.ip_address ? ` | IP: ${r.ip_address}` : ''}
                    </p>
                    {entries.map(([k, v]) => (
                      <p key={k} className="text-muted-foreground break-words"><span className="text-foreground/80">{label(k)}:</span> {fmt(v)}</p>
                    ))}
                    {r.user_agent && <p className="text-[10px] text-muted-foreground/70 break-all">Device: {r.user_agent}</p>}
                  </div>
                );
              })}
            </div>
            {totalPages > 1 && (
              <TablePagination page={page} totalPages={totalPages} totalItems={totalItems} startIndex={startIndex} endIndex={endIndex} onPage={setPage} hasNext={hasNext} hasPrev={hasPrev} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default PasswordAuditLog;
