import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, KeyRound, User, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { motion } from 'framer-motion';

interface DevAccessLog {
  id: string;
  customer_unique_id: number;
  customer_id: string | null;
  accessed_at: string;
  ip_address: string | null;
}

interface DevAccessLogsProps {
  customers: { id: string; full_name: string; unique_id: number }[];
}

const DevAccessLogs = ({ customers }: DevAccessLogsProps) => {
  const [logs, setLogs] = useState<DevAccessLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchLogs = async () => {
      const { data, error } = await supabase
        .from('dev_access_logs')
        .select('*')
        .order('accessed_at', { ascending: false })
        .limit(100);

      if (error) {
        console.error('Error fetching dev access logs:', error);
      } else {
        setLogs(data || []);
      }
      setLoading(false);
    };

    fetchLogs();
  }, []);

  const getCustomerName = (log: DevAccessLog) => {
    const customer = customers.find(
      (c) => c.id === log.customer_id || c.unique_id === log.customer_unique_id
    );
    return customer?.full_name || 'Unknown';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <KeyRound className="h-5 w-5 text-amber-500" />
          Dev Mode Access Logs
          <Badge variant="outline" className="ml-auto text-xs">
            {logs.length} entries
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No dev mode access logs yet.
          </p>
        ) : (
          <div className="space-y-2 max-h-[60vh] overflow-auto">
            {logs.map((log, index) => (
              <motion.div
                key={log.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: index * 0.02 }}
                className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border/50 hover:bg-muted/50 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-amber-500/20 flex items-center justify-center">
                    <User className="h-4 w-4 text-amber-500" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs font-mono">
                        {log.customer_unique_id.toString().padStart(5, '0')}
                      </Badge>
                      <span className="text-sm font-medium text-foreground">
                        {getCustomerName(log)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(log.accessed_at), 'MMM d, yyyy • h:mm:ss a')}
                      </span>
                    </div>
                  </div>
                </div>
                <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30 border text-xs">
                  Dev Access
                </Badge>
              </motion.div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default DevAccessLogs;
