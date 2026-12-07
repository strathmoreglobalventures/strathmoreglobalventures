import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronRight, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface Customer {
  id: string;
  full_name: string;
  unique_id: number;
  housing_number_id: string;
  credit_balance: number;
  email?: string | null;
  mobile_number?: string | null;
}

interface HousingNumber {
  id: string;
  number: string;
  street_id: string;
}

interface Street {
  id: string;
  name: string;
  estate_id: string;
}

interface Estate {
  id: string;
  name: string;
}

interface Bill {
  customer_id: string;
  amount: number;
  paid_amount: number;
  status: string;
}

interface Props {
  customers: Customer[];
  bills: Bill[];
  housingNumbers: HousingNumber[];
  streets: Street[];
  estates: Estate[];
}

interface CustomerEntry {
  id: string;
  full_name: string;
  unique_id: number;
  housing_number: string;
  outstanding: number;
  credit: number;
  email: string | null;
  mobile_number: string | null;
}

interface StreetGroup {
  street: Street;
  debtors: CustomerEntry[];
  creditors: CustomerEntry[];
  totalDebt: number;
  totalCredit: number;
}

interface EstateGroup {
  estate: Estate;
  streets: StreetGroup[];
  totalDebt: number;
  totalCredit: number;
}

const currency = (v: number) => `₦${Math.abs(v).toLocaleString()}`;

const CreditorsDebtorsReport = ({ customers, bills, housingNumbers, streets, estates }: Props) => {
  const [expandedEstates, setExpandedEstates] = useState<Set<string>>(new Set());
  const [expandedStreets, setExpandedStreets] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'all' | 'debtors' | 'creditors'>('all');

  const estateGroups = useMemo(() => {
    // Calculate outstanding per customer from bills
    const outstandingMap = new Map<string, number>();
    for (const bill of bills) {
      const owed = Number(bill.amount ?? 0) - Number(bill.paid_amount ?? 0);
      outstandingMap.set(bill.customer_id, (outstandingMap.get(bill.customer_id) ?? 0) + owed);
    }

    // Build housing → street → estate lookup
    const housingMap = new Map(housingNumbers.map(h => [h.id, h]));
    const streetMap = new Map(streets.map(s => [s.id, s]));

    // Group customers by estate → street
    const estateMap = new Map<string, Map<string, CustomerEntry[]>>();

    for (const c of customers) {
      const housing = housingMap.get(c.housing_number_id);
      if (!housing) continue;
      const street = streetMap.get(housing.street_id);
      if (!street) continue;

      const outstanding = outstandingMap.get(c.id) ?? 0;
      const credit = Number(c.credit_balance ?? 0);

      // Only include if they owe or have credit
      if (outstanding <= 0 && credit <= 0) continue;

      const entry: CustomerEntry = {
        id: c.id,
        full_name: c.full_name,
        unique_id: c.unique_id,
        housing_number: housing.number,
        outstanding: Math.max(0, outstanding),
        credit,
        email: c.email ?? null,
        mobile_number: c.mobile_number ?? null,
      };

      if (!estateMap.has(street.estate_id)) estateMap.set(street.estate_id, new Map());
      const streetGroup = estateMap.get(street.estate_id)!;
      if (!streetGroup.has(street.id)) streetGroup.set(street.id, []);
      streetGroup.get(street.id)!.push(entry);
    }

    const groups: EstateGroup[] = [];
    for (const estate of estates) {
      const streetEntries = estateMap.get(estate.id);
      if (!streetEntries) continue;

      const streetGroups: StreetGroup[] = [];
      let estateTotalDebt = 0;
      let estateTotalCredit = 0;

      for (const [streetId, entries] of streetEntries) {
        const street = streetMap.get(streetId)!;
        const debtors = entries.filter(e => e.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);
        const creditors = entries.filter(e => e.credit > 0).sort((a, b) => b.credit - a.credit);
        const totalDebt = debtors.reduce((s, e) => s + e.outstanding, 0);
        const totalCredit = creditors.reduce((s, e) => s + e.credit, 0);

        estateTotalDebt += totalDebt;
        estateTotalCredit += totalCredit;

        if (debtors.length > 0 || creditors.length > 0) {
          streetGroups.push({ street, debtors, creditors, totalDebt, totalCredit });
        }
      }

      streetGroups.sort((a, b) => b.totalDebt - a.totalDebt);
      if (streetGroups.length > 0) {
        groups.push({ estate, streets: streetGroups, totalDebt: estateTotalDebt, totalCredit: estateTotalCredit });
      }
    }

    groups.sort((a, b) => b.totalDebt - a.totalDebt);
    return groups;
  }, [customers, bills, housingNumbers, streets, estates]);

  const grandTotalDebt = estateGroups.reduce((s, g) => s + g.totalDebt, 0);
  const grandTotalCredit = estateGroups.reduce((s, g) => s + g.totalCredit, 0);

  const toggleEstate = (id: string) => {
    setExpandedEstates(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleStreet = (id: string) => {
    setExpandedStreets(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const renderEntries = (entries: CustomerEntry[], type: 'debtor' | 'creditor') => (
    <div className="space-y-1">
      {entries.map(entry => (
        <div key={entry.id} className="py-1.5 px-3 rounded-md bg-background/50 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                {entry.unique_id.toString().padStart(5, '0')}
              </Badge>
              <span className="truncate font-medium">{entry.full_name}</span>
              <span className="text-muted-foreground shrink-0">No. {entry.housing_number}</span>
            </div>
            <span className={`font-bold shrink-0 ml-2 ${type === 'debtor' ? 'text-destructive' : 'text-accent'}`}>
              {type === 'debtor' ? `-${currency(entry.outstanding)}` : `+${currency(entry.credit)}`}
            </span>
          </div>
          <div className="mt-0.5 text-muted-foreground pl-[70px]">
            {entry.mobile_number && <span>{entry.mobile_number}</span>}
            {entry.email && <span className="ml-2">{entry.email}</span>}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <Card className="glass border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2 font-display text-base">
            <Users className="h-5 w-5 text-primary" />
            Creditors & Debtors
          </CardTitle>
          <div className="flex items-center gap-2">
            {[
              { key: 'all', label: 'All' },
              { key: 'debtors', label: 'Debtors' },
              { key: 'creditors', label: 'Creditors' },
            ].map(opt => (
              <Button
                key={opt.key}
                size="sm"
                variant={view === opt.key ? 'default' : 'outline'}
                className="text-xs h-7"
                onClick={() => setView(opt.key as typeof view)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex gap-4 mt-2 text-sm">
          {(view === 'all' || view === 'debtors') && (
            <div className="flex items-center gap-1.5">
              <TrendingDown className="h-4 w-4 text-destructive" />
              <span className="text-muted-foreground">Total owed:</span>
              <span className="font-bold text-destructive">{currency(grandTotalDebt)}</span>
            </div>
          )}
          {(view === 'all' || view === 'creditors') && (
            <div className="flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-accent" />
              <span className="text-muted-foreground">Total credit:</span>
              <span className="font-bold text-accent">{currency(grandTotalCredit)}</span>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 max-h-[500px] overflow-auto">
        {estateGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No outstanding debts or credits found.</p>
        ) : (
          estateGroups.map(eg => {
            const isOpen = expandedEstates.has(eg.estate.id);
            return (
              <div key={eg.estate.id} className="border border-border/50 rounded-xl overflow-hidden">
                <button
                  onClick={() => toggleEstate(eg.estate.id)}
                  className="w-full flex items-center justify-between p-3 bg-muted/30 hover:bg-muted/50 transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <span className="font-semibold text-sm">{eg.estate.name} estate</span>
                  </div>
                  <div className="flex gap-3 text-xs">
                    {(view === 'all' || view === 'debtors') && eg.totalDebt > 0 && (
                      <span className="text-destructive font-medium">Owed: {currency(eg.totalDebt)}</span>
                    )}
                    {(view === 'all' || view === 'creditors') && eg.totalCredit > 0 && (
                      <span className="text-accent font-medium">Credit: {currency(eg.totalCredit)}</span>
                    )}
                  </div>
                </button>
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="p-2 space-y-1">
                        {eg.streets.map(sg => {
                          const isStreetOpen = expandedStreets.has(sg.street.id);
                          const showDebtors = (view === 'all' || view === 'debtors') && sg.debtors.length > 0;
                          const showCreditors = (view === 'all' || view === 'creditors') && sg.creditors.length > 0;
                          if (!showDebtors && !showCreditors) return null;

                          return (
                            <div key={sg.street.id} className="border border-border/30 rounded-lg overflow-hidden">
                              <button
                                onClick={() => toggleStreet(sg.street.id)}
                                className="w-full flex items-center justify-between p-2.5 bg-background/50 hover:bg-muted/30 transition-colors text-left"
                              >
                                <div className="flex items-center gap-2">
                                  {isStreetOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                  <span className="text-sm font-medium">{sg.street.name} Street</span>
                                </div>
                                <div className="flex gap-3 text-[11px]">
                                  {showDebtors && <span className="text-destructive">{sg.debtors.length} debtors · {currency(sg.totalDebt)}</span>}
                                  {showCreditors && <span className="text-accent">{sg.creditors.length} creditors · {currency(sg.totalCredit)}</span>}
                                </div>
                              </button>
                              <AnimatePresence>
                                {isStreetOpen && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.15 }}
                                    className="overflow-hidden"
                                  >
                                    <div className="p-2 space-y-2">
                                      {showDebtors && (
                                        <div>
                                          <p className="text-[10px] uppercase tracking-wider text-destructive/70 font-semibold mb-1 px-1">Debtors</p>
                                          {renderEntries(sg.debtors, 'debtor')}
                                        </div>
                                      )}
                                      {showCreditors && (
                                        <div>
                                          <p className="text-[10px] uppercase tracking-wider text-accent/70 font-semibold mb-1 px-1">Creditors</p>
                                          {renderEntries(sg.creditors, 'creditor')}
                                        </div>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
};

export default CreditorsDebtorsReport;
