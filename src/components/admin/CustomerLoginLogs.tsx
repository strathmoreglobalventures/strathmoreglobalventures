import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Smartphone, Monitor, LogIn, Search, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import TablePagination from '@/components/TablePagination';
import { usePagination } from '@/hooks/usePagination';

interface LoginLog {
  id: string;
  customer_id: string | null;
  customer_unique_id: string | null;
  customer_full_name: string | null;
  user_id: string | null;
  login_method: string | null;
  user_agent: string | null;
  ip_address: string | null;
  device_type: string | null;
  success: boolean;
  logged_in_at: string;
}

const CustomerLoginLogs = () => {
  const [logs, setLogs] = useState<LoginLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('customer_login_logs')
      .select('*')
      .order('logged_in_at', { ascending: false })
      .limit(500);
    setLogs((data as LoginLog[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
    const channel = supabase
      .channel('customer_login_logs_rt')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'customer_login_logs' }, (payload) => {
        setLogs((prev) => [payload.new as LoginLog, ...prev].slice(0, 500));
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) =>
      (l.customer_full_name || '').toLowerCase().includes(q) ||
      (l.customer_unique_id || '').toLowerCase().includes(q) ||
      (l.user_agent || '').toLowerCase().includes(q)
    );
  }, [logs, search]);

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(filtered);

  return (
    <Card className="glass border-border/50">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <LogIn className="h-4 w-4 text-primary" />
          Customer Logins
          <Badge variant="secondary" className="ml-1">{logs.length}</Badge>
        </CardTitle>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or ID"
              className="pl-7 h-8 text-sm"
            />
          </div>
          <Button size="sm" variant="outline" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No customer logins recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {pageItems.map((l) => {
              const isMobile = (l.device_type || '').toLowerCase() === 'mobile';
              return (
                <div key={l.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/30 border border-border/50">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {l.customer_unique_id && (
                        <Badge variant="outline" className="text-xs font-mono">
                          {l.customer_unique_id.padStart(5, '0')}
                        </Badge>
                      )}
                      <span className="font-medium text-sm truncate">{l.customer_full_name || 'Unknown customer'}</span>
                      <Badge variant={l.success ? 'secondary' : 'destructive'} className="text-[10px]">
                        {l.success ? 'Success' : 'Failed'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {format(new Date(l.logged_in_at), 'MMM d, yyyy • h:mm:ss a')}
                      {l.login_method ? ` • ${l.login_method}` : ''}
                    </p>
                    {l.user_agent && (
                      <p className="text-[10px] text-muted-foreground/80 truncate" title={l.user_agent}>
                        {l.user_agent}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0 text-muted-foreground">
                    {isMobile ? <Smartphone className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
                  </div>
                </div>
              );
            })}
            <TablePagination
              page={page}
              totalPages={totalPages}
              onPage={setPage}
              hasNext={hasNext}
              hasPrev={hasPrev}
              startIndex={startIndex}
              endIndex={endIndex}
              totalItems={totalItems}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default CustomerLoginLogs;
