import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { CalendarCheck, Loader2, Save, X, Eye, EyeOff, Lock } from 'lucide-react';
import { format } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';


interface PreOnboardingPaymentsProps {
  customerId: string;
  customerName: string;
  initialMonths: string[];
  onSaved: () => void;
}

const QUICK_MONTHS = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

const PreOnboardingPayments = ({ customerId, customerName, initialMonths, onSaved }: PreOnboardingPaymentsProps) => {
  const [selectedMonths, setSelectedMonths] = useState<Set<string>>(new Set(initialMonths));
  const [customMonth, setCustomMonth] = useState('');
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwd, setPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const hasChanges = (() => {
    const initial = new Set(initialMonths);
    if (initial.size !== selectedMonths.size) return true;
    for (const m of selectedMonths) if (!initial.has(m)) return true;
    return false;
  })();

  const toggleMonth = (month: string) => {
    setSelectedMonths(prev => {
      const next = new Set(prev);
      if (next.has(month)) next.delete(month);
      else next.add(month);
      return next;
    });
  };

  const addCustomMonth = () => {
    if (!customMonth) return;
    setSelectedMonths(prev => new Set(prev).add(customMonth));
    setCustomMonth('');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const months = Array.from(selectedMonths).sort();
      const { data, error } = await supabase.functions.invoke('save-pre-onboarding-months', {
        body: { customerId, months, password: pwd },
      });
      if (error || !data?.success) {
        const msg = data?.error || 'Incorrect password or failed to save';
        setPwdError(msg);
        throw new Error(msg);
      }
      setPwdOpen(false);
      setPwd('');
      toast.success(`Pre-onboarding months saved for ${customerName}`);
      onSaved();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const formatMonthLabel = (m: string) => {
    try {
      return format(new Date(m + '-01'), 'MMMM yyyy');
    } catch {
      return m;
    }
  };

  if (!expanded) {
    return (
      <button
        onClick={() => setExpanded(true)}
        className="w-full p-2 rounded-md bg-muted/30 border border-border/30 hover:bg-muted/50 transition-colors text-left"
      >
        <div className="flex items-center gap-1.5">
          <CalendarCheck className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-medium text-primary">Pre-Onboarding Payments</span>
          {initialMonths.length > 0 && (
            <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-auto">
              {initialMonths.length} month{initialMonths.length > 1 ? 's' : ''}
            </Badge>
          )}
        </div>
      </button>
    );
  }

  return (
    <div className="p-2.5 rounded-lg bg-muted/20 border border-border/30">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <CalendarCheck className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-semibold text-primary">Pre-Onboarding Payments</span>
        </div>
        <button onClick={() => setExpanded(false)} className="text-muted-foreground hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="text-[10px] text-muted-foreground mb-2">
        Mark months paid outside the digital system. No bill will be generated for selected months.
      </p>

      {/* Quick-select checkboxes */}
      <div className="space-y-1.5 mb-2">
        {QUICK_MONTHS.map(month => (
          <label key={month} className="flex items-center gap-2 cursor-pointer">
            <Checkbox
              checked={selectedMonths.has(month)}
              onCheckedChange={() => toggleMonth(month)}
            />
            <span className="text-xs">{formatMonthLabel(month)}</span>
          </label>
        ))}
      </div>

      {/* Custom month picker */}
      <div className="flex items-center gap-1.5 mb-2">
        <input
          type="month"
          value={customMonth}
          onChange={(e) => setCustomMonth(e.target.value)}
          max="2026-01"
          className="flex-1 h-7 px-2 text-xs rounded border border-border/50 bg-background"
        />
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={addCustomMonth} disabled={!customMonth}>
          Add
        </Button>
      </div>

      {/* Selected months display (non-quick) */}
      {Array.from(selectedMonths).filter(m => !QUICK_MONTHS.includes(m)).sort().length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {Array.from(selectedMonths).filter(m => !QUICK_MONTHS.includes(m)).sort().map(m => (
            <Badge key={m} variant="outline" className="text-[10px] gap-1 cursor-pointer hover:bg-destructive/10" onClick={() => toggleMonth(m)}>
              {formatMonthLabel(m)}
              <X className="h-2.5 w-2.5" />
            </Badge>
          ))}
        </div>
      )}

      {hasChanges && (
        <Button
          size="sm"
          className="w-full h-7 text-xs gap-1.5"
          onClick={() => { setPwd(''); setPwdError(''); setPwdOpen(true); }}
          disabled={saving}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          Save Pre-Onboarding Months
        </Button>
      )}

      <Dialog open={pwdOpen} onOpenChange={(o) => !saving && setPwdOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto w-14 h-14 rounded-2xl bg-primary/15 flex items-center justify-center mb-2">
              <Lock className="h-7 w-7 text-primary" />
            </div>
            <DialogTitle className="text-center">Confirm Pre-Onboarding Save</DialogTitle>
            <DialogDescription className="text-center">
              Enter the authorization password to save pre-onboarding months for {customerName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="pre-onb-pwd" className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-muted-foreground" /> Password
            </Label>
            <div className="relative">
              <Input
                id="pre-onb-pwd"
                type={showPwd ? 'text' : 'password'}
                value={pwd}
                onChange={(e) => { setPwd(e.target.value); setPwdError(''); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSave();
                  }
                }}
                autoFocus
                className="h-11 pr-10"
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {pwdError && <p className="text-sm text-destructive">{pwdError}</p>}
          </div>
          <DialogFooter className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setPwdOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              disabled={saving || !pwd}
              onClick={() => {
                handleSave();
              }}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm & Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PreOnboardingPayments;
