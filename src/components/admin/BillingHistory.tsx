import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  FileText,
  Mail,
  MailX,
  Users,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { format } from 'date-fns';
import { usePagination } from '@/hooks/usePagination';
import TablePagination from '@/components/TablePagination';

interface BillGenerationRun {
  id: string;
  billing_month: string;
  bills_created: number;
  bills_updated: number;
  bills_skipped: number;
  total_amount: number;
  total_customers: number;
  email_sent: number;
  email_failed: number;
  notification_channels: string[];
  generated_by: string;
  created_at: string;
}

const BillingHistory = () => {
  const [runs, setRuns] = useState<BillGenerationRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRuns();
  }, []);

  const fetchRuns = async () => {
    try {
      const { data, error } = await supabase
        .from('bill_generation_runs')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRuns((data || []) as BillGenerationRun[]);
    } catch (error) {
      console.error('Error fetching billing history:', error);
    } finally {
      setLoading(false);
    }
  };

  const { page, setPage, totalPages, pageItems, hasNext, hasPrev, startIndex, endIndex, totalItems } = usePagination(runs, 5);

  if (loading) {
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
          Billing History
        </CardTitle>
        <CardDescription>
          Record of all bill generation runs and notification statuses
        </CardDescription>
      </CardHeader>
      <CardContent>
        {runs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p>No bill generation history yet</p>
            <p className="text-sm mt-1">Generate bills above to see records here</p>
          </div>
        ) : (
          <>
            <div className="overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border/50">
                    <TableHead>
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" /> Billing Month
                      </span>
                    </TableHead>
                    <TableHead>
                      <span className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" /> Customers
                      </span>
                    </TableHead>
                    <TableHead>Bills</TableHead>
                    <TableHead>
                      <span className="flex items-center gap-1.5">
                        <TrendingUp className="h-3.5 w-3.5" /> Total Amount
                      </span>
                    </TableHead>
                    <TableHead>
                      <span className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" /> Notifications
                      </span>
                    </TableHead>
                    <TableHead>Channels</TableHead>
                    <TableHead>Generated On</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((run, index) => (
                    <motion.tr
                      key={run.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03 }}
                      className="border-b border-border/30 hover:bg-muted/30 transition-colors"
                    >
                      <TableCell className="font-medium">
                        {format(new Date(run.billing_month), 'MMMM yyyy')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono">
                          {run.total_customers}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {run.bills_created > 0 && (
                            <Badge className="bg-accent/20 text-accent border-accent/30 text-xs">
                              {run.bills_created} created
                            </Badge>
                          )}
                          {run.bills_updated > 0 && (
                            <Badge className="bg-primary/20 text-primary border-primary/30 text-xs">
                              {run.bills_updated} updated
                            </Badge>
                          )}
                          {run.bills_skipped > 0 && (
                            <Badge variant="outline" className="text-xs text-muted-foreground">
                              {run.bills_skipped} skipped
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-bold text-accent">
                        ₦{run.total_amount.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {run.email_sent > 0 && (
                            <span className="flex items-center gap-1 text-accent text-sm">
                              <Mail className="h-3.5 w-3.5" />
                              {run.email_sent}
                            </span>
                          )}
                          {run.email_failed > 0 && (
                            <span className="flex items-center gap-1 text-destructive text-sm">
                              <MailX className="h-3.5 w-3.5" />
                              {run.email_failed}
                            </span>
                          )}
                          {run.email_sent === 0 && run.email_failed === 0 && (
                            <span className="text-xs text-muted-foreground">No emails sent</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {run.notification_channels.length > 0 ? (
                            run.notification_channels.map(ch => (
                              <Badge key={ch} variant="outline" className="text-xs capitalize">
                                {ch}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(run.created_at), 'MMM d, yyyy h:mm a')}
                      </TableCell>
                    </motion.tr>
                  ))}
                </TableBody>
              </Table>
            </div>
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
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default BillingHistory;
