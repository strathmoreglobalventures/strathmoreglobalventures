import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Bell, Check, Pencil, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { Customer } from './CustomerManager';

interface EditLog {
  id: string;
  customer_id: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  edited_at: string;
  is_read: boolean;
}

interface CustomerEditNotificationsProps {
  customers: Customer[];
}

const CustomerEditNotifications = ({ customers }: CustomerEditNotificationsProps) => {
  const [logs, setLogs] = useState<EditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchLogs();
    // Realtime subscription
    const channel = supabase
      .channel('customer-edit-logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'customer_edit_logs' }, (payload) => {
        setLogs(prev => [payload.new as EditLog, ...prev]);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const fetchLogs = async () => {
    const { data } = await supabase
      .from('customer_edit_logs')
      .select('*')
      .order('edited_at', { ascending: false })
      .limit(50);
    if (data) setLogs(data as EditLog[]);
    setLoading(false);
  };

  const markAsRead = async (id: string) => {
    await supabase.from('customer_edit_logs').update({ is_read: true }).eq('id', id);
    setLogs(prev => prev.map(l => l.id === id ? { ...l, is_read: true } : l));
  };

  const markAllAsRead = async () => {
    const unreadIds = logs.filter(l => !l.is_read).map(l => l.id);
    if (unreadIds.length === 0) return;
    for (const id of unreadIds) {
      await supabase.from('customer_edit_logs').update({ is_read: true }).eq('id', id);
    }
    setLogs(prev => prev.map(l => ({ ...l, is_read: true })));
  };

  const getCustomerName = (customerId: string) => {
    const customer = customers.find(c => c.id === customerId);
    return customer ? `${customer.full_name} (${customer.unique_id})` : 'Unknown Customer';
  };

  const unreadCount = logs.filter(l => !l.is_read).length;

  if (loading) return null;
  if (logs.length === 0) return null;

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Pencil className="h-4 w-4 text-amber-500" />
            Customer Profile Edits
            {unreadCount > 0 && (
              <Badge className="bg-amber-500 text-white text-[10px] px-1.5 py-0">{unreadCount}</Badge>
            )}
          </CardTitle>
          {unreadCount > 0 && (
            <Button size="sm" variant="ghost" onClick={markAllAsRead} className="text-xs h-7 gap-1">
              <Check className="h-3 w-3" /> Mark all read
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          <AnimatePresence>
            {logs.map((log) => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-lg border text-sm flex items-start justify-between gap-2 ${
                  log.is_read
                    ? 'bg-muted/20 border-border/30'
                    : 'bg-amber-500/10 border-amber-500/30'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-medium text-xs">
                    {getCustomerName(log.customer_id)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Changed <span className="font-semibold text-foreground">{log.field_name}</span>
                    {log.old_value && <> from <span className="text-destructive">{log.old_value}</span></>}
                    {log.new_value && <> to <span className="text-accent">{log.new_value}</span></>}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {format(new Date(log.edited_at), 'MMM d, yyyy • h:mm a')}
                  </p>
                </div>
                {!log.is_read && (
                  <button
                    onClick={() => markAsRead(log.id)}
                    className="shrink-0 p-1 rounded hover:bg-primary/10 text-muted-foreground hover:text-primary"
                    title="Mark as read"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </CardContent>
    </Card>
  );
};

export default CustomerEditNotifications;
