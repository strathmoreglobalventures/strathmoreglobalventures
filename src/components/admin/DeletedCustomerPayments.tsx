import { csvCell } from "@/lib/csv";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, ShieldAlert, Search, RefreshCw, Download } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import { toast } from 'sonner';

interface DeletedPaymentRow {
  id: string;
  original_customer_id: string;
  customer_unique_id: number | null;
  customer_full_name: string;
  customer_business_name: string | null;
  customer_email: string | null;
  customer_mobile: string | null;
  estate_name: string | null;
  street_name: string | null;
  housing_number: string | null;
  dva_account_number: string | null;
  dva_account_name: string | null;
  dva_bank_name: string | null;
  paystack_customer_code: string | null;
  payment_request_id: string | null;
  paystack_reference: string | null;
  amount: number;
  transaction_fee: number;
  payment_channel: string | null;
  paid_at: string | null;
  source: string;
  archived_at: string;
  deleted_by: string | null;
}

const PAGE_SIZE = 5;

const DeletedCustomerPayments = () => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<DeletedPaymentRow[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('deleted_customer_payments' as any)
      .select('*')
      .order('archived_at', { ascending: false })
      .limit(500);
    if (error) {
      console.error('Failed to load deleted-customer payments', error);
      toast.error('Could not load deleted-customer payments');
    }
    setRows((data as unknown as DeletedPaymentRow[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [
        r.customer_full_name,
        r.customer_business_name,
        r.customer_email,
        r.customer_mobile,
        r.dva_account_number,
        r.paystack_reference,
        r.estate_name,
        r.street_name,
        r.housing_number,
        r.customer_unique_id?.toString(),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [rows, search]);

  // Group by deleted customer for clarity
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        customer_id: string;
        customer_name: string;
        unique_id: number | null;
        rows: DeletedPaymentRow[];
        total_paid: number;
        payment_count: number;
        dva_count: number;
      }
    >();
    filtered.forEach((row) => {
      const key = row.original_customer_id;
      if (!map.has(key)) {
        map.set(key, {
          customer_id: row.original_customer_id,
          customer_name: row.customer_full_name,
          unique_id: row.customer_unique_id,
          rows: [],
          total_paid: 0,
          payment_count: 0,
          dva_count: 0,
        });
      }
      const grp = map.get(key)!;
      grp.rows.push(row);
      if (row.source === 'paid_payment_request') {
        grp.total_paid += Number(row.amount || 0);
        grp.payment_count += 1;
      }
      if (row.dva_account_number) grp.dva_count += 1;
    });
    return Array.from(map.values());
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(grouped.length / PAGE_SIZE));
  const paginated = grouped.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  useEffect(() => {
    if (page >= totalPages) setPage(0);
  }, [totalPages, page]);

  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.info('Nothing to export');
      return;
    }
    const header = [
      'Archived At',
      'Customer ID',
      'Customer Name',
      'Estate',
      'Street',
      'Housing',
      'DVA Account',
      'DVA Bank',
      'DVA Name',
      'Source',
      'Amount',
      'Fee',
      'Channel',
      'Reference',
      'Paid At',
    ];
    const lines = filtered.map((r) =>
      [
        r.archived_at,
        r.customer_unique_id ?? '',
        r.customer_full_name,
        r.estate_name ?? '',
        r.street_name ?? '',
        r.housing_number ?? '',
        r.dva_account_number ?? '',
        r.dva_bank_name ?? '',
        r.dva_account_name ?? '',
        r.source,
        r.amount,
        r.transaction_fee,
        r.payment_channel ?? '',
        r.paystack_reference ?? '',
        r.paid_at ?? '',
      ]
        .map((v) => csvCell(v))
        .join(','),
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deleted-customer-payments-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="glass-strong border-border/50">
      <CardHeader>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <CardTitle className="flex items-center gap-2 font-display">
              <ShieldAlert className="h-5 w-5 text-destructive" />
              Deleted Customer Payments
            </CardTitle>
            <CardDescription className="mt-1">
              Immutable record of all payments and virtual accounts associated with deleted
              customers. Entries cannot be modified or removed.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
              <RefreshCw className={`h-4 w-4 mr-1 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="h-4 w-4 mr-1" />
              Export CSV
            </Button>
          </div>
        </div>
        <div className="relative mt-3">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, account number, reference, ID, estate..."
            className="pl-9"
          />
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : grouped.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted-foreground">
            No deleted customer payments on record.
          </div>
        ) : (
          <>
            <ScrollArea className="max-h-[60vh] pr-2">
              <div className="space-y-4">
                {paginated.map((grp) => (
                  <div
                    key={grp.customer_id}
                    className="rounded-lg border border-border/50 bg-background/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap mb-3">
                      <div>
                        <p className="font-semibold text-sm">
                          {grp.customer_name}
                          {grp.unique_id ? (
                            <span className="text-xs text-muted-foreground ml-2">
                              ID {grp.unique_id}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {grp.payment_count} payment(s) · ₦{grp.total_paid.toLocaleString()} ·{' '}
                          {grp.dva_count} virtual account record(s)
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        Immutable
                      </Badge>
                    </div>
                    <div className="space-y-2">
                      {grp.rows.map((r) => (
                        <div
                          key={r.id}
                          className="rounded border border-border/40 bg-muted/20 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <Badge
                              variant={
                                r.source === 'paid_payment_request' ? 'default' : 'secondary'
                              }
                              className="text-[10px]"
                            >
                              {r.source === 'paid_payment_request'
                                ? 'Payment Received'
                                : 'Historical Virtual Account'}
                            </Badge>
                            <span className="text-[10px] text-muted-foreground">
                              Archived{' '}
                              {format(new Date(r.archived_at), 'd MMM yyyy, p')}
                            </span>
                          </div>
                          {r.dva_account_number && (
                            <p className="font-mono">
                              {r.dva_account_number}
                              {r.dva_bank_name ? ` · ${r.dva_bank_name}` : ''}
                              {r.dva_account_name ? ` · ${r.dva_account_name}` : ''}
                            </p>
                          )}
                          {r.source === 'paid_payment_request' && (
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <p>
                                <span className="font-semibold">
                                  ₦{Number(r.amount).toLocaleString()}
                                </span>
                                {r.transaction_fee > 0 && (
                                  <span className="text-muted-foreground">
                                    {' '}
                                    (incl. ₦{r.transaction_fee} fee)
                                  </span>
                                )}
                              </p>
                              <span className="text-[11px] text-muted-foreground">
                                Paid{' '}
                                {r.paid_at
                                  ? format(new Date(r.paid_at), 'd MMM yyyy, p')
                                  : '—'}
                              </span>
                            </div>
                          )}
                          {r.paystack_reference && (
                            <p className="font-mono text-[10px] text-muted-foreground truncate">
                              Ref: {r.paystack_reference}
                            </p>
                          )}
                          {(r.estate_name || r.street_name || r.housing_number) && (
                            <p className="text-[10px] text-muted-foreground">
                              {[r.estate_name, r.street_name, r.housing_number]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
            {totalPages > 1 && (
              <div className="mt-4">
                <TablePagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={grouped.length}
                  startIndex={page * PAGE_SIZE}
                  endIndex={Math.min((page + 1) * PAGE_SIZE, grouped.length)}
                  onPage={setPage}
                  hasNext={page < totalPages - 1}
                  hasPrev={page > 0}
                />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default DeletedCustomerPayments;
