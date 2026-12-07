import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ClipboardList, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { motion, AnimatePresence } from 'framer-motion';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';

interface ActionLog {
  id: string;
  admin_id: string;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, any>;
  created_at: string;
}

const ACTION_COLORS: Record<string, string> = {
  create: 'bg-green-500/20 text-green-500 border-green-500/30',
  update: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  delete: 'bg-destructive/20 text-destructive border-destructive/30',
  custom_price_set: 'bg-orange-500/20 text-orange-500 border-orange-500/30',
  custom_price_change: 'bg-orange-500/20 text-orange-500 border-orange-500/30',
  custom_price_removed: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
};

const AdminActionLogs = () => {
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchLogs = async () => {
      const { data } = await supabase
        .from('admin_action_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (data) setLogs(data as ActionLog[]);
      setLoading(false);
    };
    fetchLogs();

    const channel = supabase
      .channel('admin-action-logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'admin_action_logs' }, (payload) => {
        setLogs(prev => [payload.new as ActionLog, ...prev].slice(0, 100));
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(logs);

  const formatDetails = (log: ActionLog) => {
    const d = log.details || {};
    const parts: string[] = [];

    if (d.customer_name) parts.push(`Customer: ${d.customer_name}`);
    if (d.field) parts.push(`Field: ${d.field}`);
    if (d.old_value !== undefined) parts.push(`From: ${d.old_value ?? '(empty)'}`);
    if (d.new_value !== undefined) parts.push(`To: ${d.new_value ?? '(empty)'}`);
    if (d.space_category) parts.push(`Space: ${d.space_category} - ${d.space_property_type || ''}`);
    if (d.custom_price !== undefined) parts.push(`Custom Price: ₦${Number(d.custom_price).toLocaleString()}`);
    if (d.old_custom_price !== undefined && d.new_custom_price !== undefined) {
      parts.push(`Price: ₦${Number(d.old_custom_price).toLocaleString()} → ₦${Number(d.new_custom_price).toLocaleString()}`);
    }
    if (d.description) parts.push(d.description);

    return parts.length > 0 ? parts.join(' • ') : log.action_type;
  };

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 font-display text-base">
          <ClipboardList className="h-5 w-5 text-primary" />
          Admin Activity Log
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{logs.length}</Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          Comprehensive log of all admin actions with full details
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            <ClipboardList className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p>No actions logged yet</p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <AnimatePresence initial={false}>
                {pageItems.map((log) => (
                  <motion.div
                    key={log.id}
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-start gap-3 p-2.5 rounded-lg bg-muted/20 border border-border/30 text-sm"
                  >
                    <Badge className={`shrink-0 text-[10px] px-1.5 py-0 border ${ACTION_COLORS[log.action_type] || 'bg-muted text-muted-foreground'}`}>
                      {log.action_type.replace(/_/g, ' ')}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-foreground capitalize">{log.entity_type.replace(/_/g, ' ')}</span>
                        {log.entity_id && (
                          <span className="text-[10px] text-muted-foreground font-mono">{log.entity_id}</span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 break-words">{formatDetails(log)}</p>
                    </div>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                      {format(new Date(log.created_at), 'MMM d, h:mm a')}
                    </span>
                  </motion.div>
                ))}
              </AnimatePresence>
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

export default AdminActionLogs;
