import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  History,
  Loader2,
  Mail,
  MessageSquare,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  Bell,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { format } from 'date-fns';

interface NotificationLog {
  id: string;
  customer_id: string;
  channel: string;
  status: string;
  message_content: string | null;
  error_message: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  created_at: string;
  is_read: boolean;
}

interface CustomerInfo {
  id: string;
  full_name: string;
  email: string | null;
  unique_id: number;
}

const PAGE_SIZE = 5;

const NotificationHistory = () => {
  const [logs, setLogs] = useState<NotificationLog[]>([]);
  const [customers, setCustomers] = useState<Map<string, CustomerInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    fetchLogs();
  }, [page]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      // Get total count
      const { count } = await supabase
        .from('notification_logs')
        .select('*', { count: 'exact', head: true });

      setTotalCount(count || 0);

      // Get paginated logs
      const { data: logsData, error: logsError } = await supabase
        .from('notification_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

      if (logsError) throw logsError;
      setLogs((logsData || []) as NotificationLog[]);

      // Get unique customer IDs
      const customerIds = [...new Set((logsData || []).map(l => l.customer_id))];
      if (customerIds.length > 0) {
        const { data: custData } = await supabase
          .from('customers')
          .select('id, full_name, email, unique_id')
          .in('id', customerIds);

        const custMap = new Map<string, CustomerInfo>();
        (custData || []).forEach(c => custMap.set(c.id, c as CustomerInfo));
        setCustomers(custMap);
      }
    } catch (error) {
      console.error('Error fetching notification logs:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredLogs = searchTerm
    ? logs.filter(log => {
        const customer = customers.get(log.customer_id);
        const name = customer?.full_name?.toLowerCase() || '';
        const email = customer?.email?.toLowerCase() || '';
        const term = searchTerm.toLowerCase();
        return name.includes(term) || email.includes(term) || log.channel.includes(term) || log.status.includes(term);
      })
    : logs;

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'sent':
        return (
          <Badge className="bg-accent/20 text-accent border-accent/30 text-xs gap-1">
            <CheckCircle className="h-3 w-3" /> Sent
          </Badge>
        );
      case 'failed':
        return (
          <Badge className="bg-destructive/20 text-destructive border-destructive/30 text-xs gap-1">
            <XCircle className="h-3 w-3" /> Failed
          </Badge>
        );
      case 'pending':
        return (
          <Badge className="bg-muted text-muted-foreground border-border text-xs gap-1">
            <Clock className="h-3 w-3" /> Pending
          </Badge>
        );
      default:
        return <Badge variant="outline" className="text-xs">{status}</Badge>;
    }
  };

  const getChannelIcon = (channel: string) => {
    switch (channel) {
      case 'email':
        return <Mail className="h-3.5 w-3.5 text-primary" />;
      case 'whatsapp':
        return <MessageSquare className="h-3.5 w-3.5 text-accent" />;
      default:
        return <Bell className="h-3.5 w-3.5 text-muted-foreground" />;
    }
  };

  // Compute delivery stats
  const stats = logs.reduce(
    (acc, log) => {
      acc[log.status] = (acc[log.status] || 0) + 1;
      if (log.channel === 'email') acc.emailCount++;
      if (log.channel === 'whatsapp') acc.whatsappCount++;
      return acc;
    },
    { sent: 0, failed: 0, pending: 0, emailCount: 0, whatsappCount: 0 } as Record<string, number>
  );

  if (loading && page === 0) {
    return (
      <Card className="glass border-border/50">
        <CardContent className="py-12 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass border-border/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-display">
          <History className="h-5 w-5 text-primary" />
          Notification Tracker
        </CardTitle>
        <CardDescription>
          Complete delivery tracking for all notifications ({totalCount} total)
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Delivery Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          <div className="p-3 rounded-xl bg-muted/30 border border-border/50 text-center">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-xl font-bold">{totalCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-accent/10 border border-accent/20 text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <CheckCircle className="h-3 w-3 text-accent" />
              <p className="text-xs text-accent">Sent</p>
            </div>
            <p className="text-xl font-bold text-accent">{stats.sent || 0}</p>
          </div>
          <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <XCircle className="h-3 w-3 text-destructive" />
              <p className="text-xs text-destructive">Failed</p>
            </div>
            <p className="text-xl font-bold text-destructive">{stats.failed || 0}</p>
          </div>
          <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <Mail className="h-3 w-3 text-primary" />
              <p className="text-xs text-primary">Email</p>
            </div>
            <p className="text-xl font-bold">{stats.emailCount || 0}</p>
          </div>
          <div className="p-3 rounded-xl bg-accent/10 border border-accent/20 text-center">
            <div className="flex items-center justify-center gap-1 mb-1">
              <MessageSquare className="h-3 w-3 text-accent" />
              <p className="text-xs text-accent">WhatsApp</p>
            </div>
            <p className="text-xl font-bold">{stats.whatsappCount || 0}</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer name, email, channel..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 bg-muted/30 border-border/50"
          />
        </div>

        {filteredLogs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>No notification history yet</p>
          </div>
        ) : (
          <>
            <div className="overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>Customer</TableHead>
                    <TableHead>Channel</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Message</TableHead>
                    <TableHead>Sent At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs.map((log, index) => {
                    const customer = customers.get(log.customer_id);
                    return (
                      <motion.tr
                        key={log.id}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.02 }}
                        className="border-b border-border/30 hover:bg-muted/30 transition-colors"
                      >
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">{customer?.full_name || 'Unknown'}</p>
                            <p className="text-xs text-muted-foreground">
                              {customer?.unique_id?.toString().padStart(5, '0') || '—'}
                              {customer?.email && ` · ${customer.email}`}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 capitalize">
                            {getChannelIcon(log.channel)}
                            <span className="text-sm">{log.channel}</span>
                          </div>
                        </TableCell>
                        <TableCell>{getStatusBadge(log.status)}</TableCell>
                        <TableCell>
                          <p className="text-xs text-muted-foreground max-w-[200px] truncate">
                            {log.message_content || '—'}
                          </p>
                          {log.error_message && (
                            <p className="text-xs text-destructive truncate max-w-[200px]">
                              {log.error_message}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                          {log.sent_at
                            ? format(new Date(log.sent_at), 'MMM d, yyyy h:mm a')
                            : format(new Date(log.created_at), 'MMM d, yyyy h:mm a')}
                        </TableCell>
                      </motion.tr>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-border/30">
                <p className="text-xs text-muted-foreground">
                  Page {page + 1} of {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPage(p => Math.max(0, p - 1))}
                    disabled={page === 0 || loading}
                    className="gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                    disabled={page >= totalPages - 1 || loading}
                    className="gap-1"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default NotificationHistory;
