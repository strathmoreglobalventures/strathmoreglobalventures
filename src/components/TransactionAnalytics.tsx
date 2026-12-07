import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { BarChart3, PieChartIcon, Calendar, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfYear, endOfYear } from 'date-fns';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { DateRange } from 'react-day-picker';

interface PaymentRequest {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  paid_at: string | null;
}

interface TransactionAnalyticsProps {
  paymentRequests: PaymentRequest[];
}

const COLORS = {
  paid: 'hsl(160, 84%, 39%)',
};

const TransactionAnalytics = ({ paymentRequests }: TransactionAnalyticsProps) => {
  const [customRange, setCustomRange] = useState<DateRange | undefined>(undefined);

  const paidPayments = useMemo(() => paymentRequests.filter(p => p.status === 'paid'), [paymentRequests]);

  const paymentBreakdown = useMemo(() => {
    const now = new Date();

    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);
    const yearStart = startOfYear(now);
    const yearEnd = endOfYear(now);

    const calcAmount = (start: Date, end: Date) =>
      paidPayments
        .filter(p => {
          const d = new Date(p.paid_at || p.created_at);
          return isWithinInterval(d, { start, end });
        })
        .reduce((sum, p) => sum + p.amount, 0);

    const calcCount = (start: Date, end: Date) =>
      paidPayments.filter(p => {
        const d = new Date(p.paid_at || p.created_at);
        return isWithinInterval(d, { start, end });
      }).length;

    let customAmount = 0;
    let customCount = 0;
    if (customRange?.from) {
      const cStart = startOfDay(customRange.from);
      const cEnd = customRange.to ? endOfDay(customRange.to) : endOfDay(customRange.from);
      customAmount = calcAmount(cStart, cEnd);
      customCount = calcCount(cStart, cEnd);
    }

    return {
      today: { amount: calcAmount(todayStart, todayEnd), count: calcCount(todayStart, todayEnd) },
      week: { amount: calcAmount(weekStart, weekEnd), count: calcCount(weekStart, weekEnd) },
      month: { amount: calcAmount(monthStart, monthEnd), count: calcCount(monthStart, monthEnd) },
      year: { amount: calcAmount(yearStart, yearEnd), count: calcCount(yearStart, yearEnd) },
      custom: { amount: customAmount, count: customCount },
      total: { amount: paidPayments.reduce((sum, p) => sum + p.amount, 0), count: paidPayments.length },
    };
  }, [paidPayments, customRange]);

  // Monthly data for bar chart
  const monthlyData = useMemo(() => {
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const date = subMonths(new Date(), i);
      const start = startOfMonth(date);
      const end = endOfMonth(date);
      const paid = paidPayments
        .filter((p) => isWithinInterval(new Date(p.created_at), { start, end }))
        .reduce((sum, p) => sum + p.amount, 0);
      months.push({ name: format(date, 'MMM'), paid: paid / 1000 });
    }
    return months;
  }, [paidPayments]);

  // Pie chart data
  const amountData = useMemo(() => {
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const date = subMonths(new Date(), i);
      const start = startOfMonth(date);
      const end = endOfMonth(date);
      const total = paidPayments
        .filter((p) => isWithinInterval(new Date(p.created_at), { start, end }))
        .reduce((sum, p) => sum + p.amount, 0);
      if (total > 0) {
        months.push({
          name: format(date, 'MMM yyyy'),
          value: total,
          color: `hsl(${160 - i * 8}, ${70 + i * 3}%, ${35 + i * 3}%)`,
        });
      }
    }
    return months;
  }, [paidPayments]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="glass-strong rounded-lg p-3 border border-border/50 shadow-xl">
          <p className="font-medium text-foreground mb-1">{label}</p>
          {payload.map((entry: any, index: number) => (
            <p key={index} className="text-sm" style={{ color: entry.color }}>
              {entry.name}: ₦{(entry.value * 1000).toLocaleString()}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const PieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="glass-strong rounded-lg p-3 border border-border/50 shadow-xl">
          <p className="font-medium" style={{ color: payload[0].payload.color }}>
            {payload[0].name}
          </p>
          <p className="text-sm text-foreground">₦{payload[0].value.toLocaleString()}</p>
        </div>
      );
    }
    return null;
  };

  if (paidPayments.length === 0) {
    return null;
  }

  const periodCards = [
    { label: 'Today', ...paymentBreakdown.today },
    { label: 'This Week', ...paymentBreakdown.week },
    { label: 'This Month', ...paymentBreakdown.month },
    { label: 'This Year', ...paymentBreakdown.year },
  ];

  return (
    <div className="space-y-6">
      {/* Payment Breakdown Cards */}
      <div>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-muted-foreground">
          <TrendingUp className="h-4 w-4" />
          Payment Breakdown
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {periodCards.map((card, i) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="glass border-border/50">
                <CardContent className="p-4">
                  <p className="text-[11px] text-muted-foreground mb-1">{card.label}</p>
                  <p className="text-lg font-bold font-display text-accent">
                    ₦{card.amount.toLocaleString()}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {card.count} payment{card.count !== 1 ? 's' : ''}
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Custom Date Range + All Time */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          <Card className="glass border-border/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] text-muted-foreground">Custom Date Range</p>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5 border-border/50">
                      <Calendar className="h-3 w-3" />
                      {customRange?.from
                        ? customRange.to
                          ? `${format(customRange.from, 'MMM d')} - ${format(customRange.to, 'MMM d')}`
                          : format(customRange.from, 'MMM d, yyyy')
                        : 'Pick dates'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="end">
                    <CalendarComponent
                      mode="range"
                      selected={customRange}
                      onSelect={setCustomRange}
                      numberOfMonths={2}
                      disabled={(date) => date > new Date()}
                      className={cn("p-3 pointer-events-auto")}
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <p className="text-lg font-bold font-display text-primary">
                ₦{paymentBreakdown.custom.amount.toLocaleString()}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {paymentBreakdown.custom.count} payment{paymentBreakdown.custom.count !== 1 ? 's' : ''}
              </p>
            </CardContent>
          </Card>

          <Card className="glass border-border/50 bg-gradient-to-br from-accent/10 to-accent/5">
            <CardContent className="p-4">
              <p className="text-[11px] text-muted-foreground mb-1">All Time Total</p>
              <p className="text-lg font-bold font-display text-accent">
                ₦{paymentBreakdown.total.amount.toLocaleString()}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {paymentBreakdown.total.count} payment{paymentBreakdown.total.count !== 1 ? 's' : ''}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Charts */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4, duration: 0.5 }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        {/* Monthly Trends Bar Chart */}
        <Card className="glass border-border/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <BarChart3 className="h-5 w-5 text-primary" />
              Monthly Payments
            </CardTitle>
            <CardDescription>Paid amounts over the last 6 months (in thousands ₦)</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
                  <XAxis dataKey="name" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} axisLine={{ stroke: 'hsl(var(--border))' }} />
                  <YAxis tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} axisLine={{ stroke: 'hsl(var(--border))' }} tickFormatter={(value) => `₦${value}k`} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="paid" name="Paid" fill={COLORS.paid} radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Payment Distribution Pie Chart */}
        <Card className="glass border-border/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display">
              <PieChartIcon className="h-5 w-5 text-secondary" />
              Payment Distribution
            </CardTitle>
            <CardDescription>Breakdown of paid amounts by month</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={amountData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={4} dataKey="value" animationBegin={0} animationDuration={800}>
                    {amountData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
                    ))}
                  </Pie>
                  <Tooltip content={<PieTooltip />} />
                  <Legend verticalAlign="bottom" height={36} formatter={(value) => <span style={{ color: 'hsl(var(--muted-foreground))' }}>{value}</span>} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
};

export default TransactionAnalytics;