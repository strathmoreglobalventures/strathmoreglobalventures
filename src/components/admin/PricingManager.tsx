import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { DollarSign, Loader2, Save, Plus, Pencil, Trash2, AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface PropertyPricing {
  id: string;
  housing_type: string;
  housing_subtype: string;
  price: number;
}

const RESIDENTIAL_SUBTYPES = [
  'Self-contained', 'Bungalow', 'Duplex', 'Flat', 'Apartment', 'Penthouse', 'Studio Apartment',
  'Mini-Flat', 'Room', 'Room & Parlour', 'BQ', 'Lounge',
];

const COMMERCIAL_SUBTYPES = [
  'Shop', 'Office', 'School', 'Warehouse', 'Factory', 'Restaurant', 'Hotel', 'Market Stall', 'Supermarket', 'Bank',
];

const INSTITUTIONAL_SUBTYPES = [
  'Church', 'Mosque', 'Hospital', 'Clinic', 'Government Office', 'NGO', 'Embassy', 'Library', 'Community Center',
];

const PricingManager = () => {
  const { user, signIn } = useAuth();
  const [pricing, setPricing] = useState<PropertyPricing[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PropertyPricing | null>(null);
  const [housingType, setHousingType] = useState('');
  const [housingSubtype, setHousingSubtype] = useState('');
  const [price, setPrice] = useState('');
  
  // Password confirmation state
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'edit' | 'delete'>('edit');
  const [confirmTarget, setConfirmTarget] = useState<PropertyPricing | null>(null);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [pendingNewPrice, setPendingNewPrice] = useState<number>(0);

  useEffect(() => {
    fetchPricing();
  }, []);

  // Check if locked
  const isLocked = lockedUntil !== null && Date.now() < lockedUntil;

  const fetchPricing = async () => {
    try {
      const { data, error } = await supabase
        .from('property_pricing')
        .select('*')
        .order('housing_type', { ascending: true });
      if (error) throw error;
      setPricing(data || []);
    } catch (error) {
      console.error('Error fetching pricing:', error);
      toast.error('Failed to load pricing');
    } finally {
      setLoading(false);
    }
  };

  const getSubtypeOptions = () => {
    switch (housingType) {
      case 'residential': return RESIDENTIAL_SUBTYPES;
      case 'commercial': return COMMERCIAL_SUBTYPES;
      case 'institutional': return INSTITUTIONAL_SUBTYPES;
      default: return [];
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'residential': return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
      case 'commercial': return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      case 'institutional': return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const handleSaveNew = async () => {
    if (!housingType || !housingSubtype || !price) {
      toast.error('Please fill all fields');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('property_pricing')
        .insert({
          housing_type: housingType,
          housing_subtype: housingSubtype,
          price: parseFloat(price),
        });
      if (error) throw error;
      
      // Log to audit
      await supabase.from('price_audit_log').insert({
        admin_id: user?.id || '',
        action: 'create',
        housing_type: housingType,
        housing_subtype: housingSubtype,
        new_price: parseFloat(price),
      });

      // Notify affected customers about new pricing
      await notifyAffectedCustomers(
        housingType,
        housingSubtype,
        `New pricing set for ${housingSubtype} (${housingType}): ₦${parseFloat(price).toLocaleString()}/month`
      );
      
      toast.success('Price added');
      resetForm();
      setDialogOpen(false);
      fetchPricing();
    } catch (error: any) {
      toast.error(error.message || 'Failed to save price');
    } finally {
      setSaving(false);
    }
  };

  const initiateEdit = (item: PropertyPricing) => {
    setEditTarget(item);
    setHousingType(item.housing_type);
    setHousingSubtype(item.housing_subtype);
    setPrice(item.price.toString());
    setDialogOpen(true);
  };

  const handleEditSaveClick = () => {
    if (!price || !editTarget) return;
    const newPrice = parseFloat(price);
    if (newPrice === editTarget.price) {
      toast.info('No changes to save');
      return;
    }
    setConfirmTarget(editTarget);
    setPendingNewPrice(newPrice);
    setConfirmAction('edit');
    setConfirmPassword('');
    setConfirmError('');
    setConfirmDialogOpen(true);
  };

  const initiateDelete = (item: PropertyPricing) => {
    setConfirmTarget(item);
    setConfirmAction('delete');
    setConfirmPassword('');
    setConfirmError('');
    setConfirmDialogOpen(true);
  };

  const notifyAffectedCustomers = async (housingType: string, housingSubtype: string, message: string) => {
    try {
      // Map housing_type to category label used in property_spaces
      const categoryMap: Record<string, string> = {
        'residential': 'Residential',
        'commercial': 'Commercial',
        'institutional': 'Institutional',
      };
      const category = categoryMap[housingType] || housingType;

      // Fetch all customers and filter those with matching property_spaces
      const { data: customers, error } = await supabase
        .from('customers')
        .select('id, property_spaces');

      if (error || !customers) return;

      const affectedCustomerIds = customers
        .filter(c => {
          const spaces = Array.isArray(c.property_spaces) ? c.property_spaces : [];
          return (spaces as any[]).some(
            (s: any) => s.category === category && s.property_type === housingSubtype
          );
        })
        .map(c => c.id);

      if (affectedCustomerIds.length === 0) return;

      // Insert notification logs for affected customers
      const notifRecords = affectedCustomerIds.map(customerId => ({
        customer_id: customerId,
        channel: 'system',
        message_content: message,
        status: 'sent',
        sent_at: new Date().toISOString(),
      }));

      await supabase.from('notification_logs').insert(notifRecords);
      toast.info(`${affectedCustomerIds.length} customer(s) notified of pricing change`);
    } catch (err) {
      console.error('Error notifying customers:', err);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmPassword || !confirmTarget) return;
    if (isLocked) {
      const remaining = Math.ceil(((lockedUntil || 0) - Date.now()) / 60000);
      setConfirmError(`Too many failed attempts. Try again in ${remaining} minute(s).`);
      return;
    }

    setConfirmLoading(true);
    setConfirmError('');

    try {
      // Verify password server-side
      const { error: signInError } = await signIn(user?.email || '', confirmPassword);
      if (signInError) {
        const newAttempts = failedAttempts + 1;
        setFailedAttempts(newAttempts);
        if (newAttempts >= 3) {
          setLockedUntil(Date.now() + 5 * 60 * 1000);
          setConfirmError('Too many failed attempts. Locked for 5 minutes.');
          setTimeout(() => { setLockedUntil(null); setFailedAttempts(0); }, 5 * 60 * 1000);
        } else {
          setConfirmError(`Incorrect password. ${3 - newAttempts} attempt(s) remaining.`);
        }
        setConfirmLoading(false);
        return;
      }

      setFailedAttempts(0);

      if (confirmAction === 'edit') {
        const { error } = await supabase
          .from('property_pricing')
          .update({ price: pendingNewPrice })
          .eq('id', confirmTarget.id);
        if (error) throw error;
        
        await supabase.from('price_audit_log').insert({
          admin_id: user?.id || '',
          action: 'update',
          housing_type: confirmTarget.housing_type,
          housing_subtype: confirmTarget.housing_subtype,
          old_price: confirmTarget.price,
          new_price: pendingNewPrice,
        });

        // Notify affected customers
        await notifyAffectedCustomers(
          confirmTarget.housing_type,
          confirmTarget.housing_subtype,
          `Price updated for ${confirmTarget.housing_subtype} (${confirmTarget.housing_type}): ₦${confirmTarget.price.toLocaleString()} → ₦${pendingNewPrice.toLocaleString()}`
        );
        
        toast.success('Price updated successfully.');
        resetForm();
        setDialogOpen(false);
      } else {
        const { error } = await supabase
          .from('property_pricing')
          .delete()
          .eq('id', confirmTarget.id);
        if (error) throw error;
        
        await supabase.from('price_audit_log').insert({
          admin_id: user?.id || '',
          action: 'delete',
          housing_type: confirmTarget.housing_type,
          housing_subtype: confirmTarget.housing_subtype,
          old_price: confirmTarget.price,
        });

        // Notify affected customers
        await notifyAffectedCustomers(
          confirmTarget.housing_type,
          confirmTarget.housing_subtype,
          `Price removed for ${confirmTarget.housing_subtype} (${confirmTarget.housing_type}). Previous price was ₦${confirmTarget.price.toLocaleString()}. Please contact admin for details.`
        );
        
        toast.success('Price deleted successfully.');
      }

      setConfirmDialogOpen(false);
      setConfirmPassword('');
      fetchPricing();
    } catch (error: any) {
      toast.error(error.message || 'Failed to complete action');
    } finally {
      setConfirmLoading(false);
    }
  };

  const resetForm = () => {
    setHousingType('');
    setHousingSubtype('');
    setPrice('');
    setEditTarget(null);
  };

  const groupedPricing = {
    residential: pricing.filter(p => p.housing_type === 'residential'),
    commercial: pricing.filter(p => p.housing_type === 'commercial'),
    institutional: pricing.filter(p => p.housing_type === 'institutional'),
  };

  if (loading) {
    return (
      <Card className="glass border-border/50">
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="glass border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <DollarSign className="h-5 w-5 text-accent" />
              Property Pricing
            </CardTitle>
            <Button
              size="sm"
              onClick={() => { resetForm(); setEditTarget(null); setDialogOpen(true); }}
              className="gap-1 bg-accent hover:bg-accent/90"
            >
              <Plus className="h-4 w-4" />
              Add Price
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {Object.entries(groupedPricing).map(([type, items]) => (
              <div key={type}>
                <h4 className="text-sm font-medium mb-2 capitalize flex items-center gap-2">
                  <Badge className={`text-xs ${getTypeColor(type)} border`}>
                    {type}
                  </Badge>
                </h4>
                {items.length === 0 ? (
                  <p className="text-xs text-muted-foreground pl-2">No prices set</p>
                ) : (
                  <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                    <AnimatePresence mode="popLayout">
                      {items.map(item => (
                        <motion.div
                          key={item.id}
                          layout
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-muted/30 border border-border/50 group"
                        >
                          <div>
                            <p className="text-sm font-medium">{item.housing_subtype}</p>
                            <p className="text-lg font-bold text-accent">₦{item.price.toLocaleString()}</p>
                          </div>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              onClick={() => initiateEdit(item)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-destructive hover:bg-destructive/10"
                              onClick={() => initiateDelete(item)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Add/Edit Price Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">{editTarget ? 'Edit Price' : 'Add Price'}</DialogTitle>
            <DialogDescription>Set pricing for property types</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Property Type</label>
              <Select 
                value={housingType} 
                onValueChange={(v) => { setHousingType(v); setHousingSubtype(''); }}
                disabled={!!editTarget}
              >
                <SelectTrigger className="h-10 bg-muted/30 border-border/50">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent className="glass-strong border-border/50">
                  <SelectItem value="residential">Residential</SelectItem>
                  <SelectItem value="commercial">Commercial</SelectItem>
                  <SelectItem value="institutional">Institutional</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {housingType && (
              <div>
                <label className="text-sm font-medium mb-2 block">Subtype</label>
                <Select 
                  value={housingSubtype} 
                  onValueChange={setHousingSubtype}
                  disabled={!!editTarget}
                >
                  <SelectTrigger className="h-10 bg-muted/30 border-border/50">
                    <SelectValue placeholder="Select subtype" />
                  </SelectTrigger>
                  <SelectContent className="glass-strong border-border/50 max-h-[200px]">
                    {getSubtypeOptions().map(subtype => (
                      <SelectItem key={subtype} value={subtype}>{subtype}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <label className="text-sm font-medium mb-2 block">Price (₦)</label>
              <Input
                type="number"
                placeholder="Enter price"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="h-10 bg-muted/30 border-border/50"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button 
              onClick={editTarget ? handleEditSaveClick : handleSaveNew} 
              disabled={saving}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Save className="h-4 w-4 mr-1" /> Save</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Password Confirmation Dialog for Edit/Delete */}
      <Dialog open={confirmDialogOpen} onOpenChange={(open) => { if (!open) { setConfirmDialogOpen(false); setConfirmPassword(''); setConfirmError(''); } }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <div className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center mb-2 ${confirmAction === 'delete' ? 'bg-destructive/20' : 'bg-primary/20'}`}>
              {confirmAction === 'delete' ? <AlertTriangle className="h-7 w-7 text-destructive" /> : <Lock className="h-7 w-7 text-primary" />}
            </div>
            <DialogTitle className="text-center font-display">
              {confirmAction === 'edit' ? 'Confirm Price Update' : 'Confirm Price Deletion'}
            </DialogTitle>
          </DialogHeader>

          {confirmTarget && (
            <div className={`p-4 rounded-xl border ${confirmAction === 'delete' ? 'bg-destructive/10 border-destructive/20' : 'bg-primary/10 border-primary/20'}`}>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Property Type:</span>
                  <span className="font-medium capitalize">{confirmTarget.housing_type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtype:</span>
                  <span className="font-medium">{confirmTarget.housing_subtype}</span>
                </div>
                {confirmAction === 'edit' ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Current Price:</span>
                      <span className="font-medium">₦{confirmTarget.price.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">New Price:</span>
                      <span className="font-bold text-primary">₦{pendingNewPrice.toLocaleString()}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Price:</span>
                    <span className="font-medium">₦{confirmTarget.price.toLocaleString()}</span>
                  </div>
                )}
              </div>
              {confirmAction === 'delete' && (
                <p className="text-xs text-destructive mt-3 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  Deleting this price will prevent bills from being generated for customers on this subtype.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-muted-foreground" />
              Enter admin password to confirm
            </Label>
            <div className="relative">
              <Input
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setConfirmError(''); }}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirmAction()}
                className="h-12 pr-10"
                autoFocus
                disabled={isLocked}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {confirmError && (
              <p className="text-sm text-destructive">{confirmError}</p>
            )}
          </div>

          <DialogFooter className="flex gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setConfirmDialogOpen(false)} disabled={confirmLoading} className="flex-1">
              Cancel
            </Button>
            <Button
              onClick={handleConfirmAction}
              disabled={confirmLoading || !confirmPassword || isLocked}
              className={`flex-1 ${confirmAction === 'delete' ? 'bg-destructive hover:bg-destructive/90 text-destructive-foreground' : ''}`}
            >
              {confirmLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmAction === 'edit' ? 'Confirm Update' : 'Confirm Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PricingManager;
