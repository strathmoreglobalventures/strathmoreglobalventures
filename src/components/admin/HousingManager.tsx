import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Plus, Home, Trash2, ChevronRight, Loader2, Pencil } from 'lucide-react';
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
import { Street } from './StreetManager';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

export interface HousingNumber {
  id: string;
  number: string;
  street_id: string;
  housing_type: 'residential' | 'commercial' | 'institutional';
  housing_subtype: string;
  bedroom_units: number | null;
  created_at: string;
  customer_count?: number;
}

interface HousingManagerProps {
  housingNumbers: HousingNumber[];
  selectedStreet: Street | null;
  selectedHousing: HousingNumber | null;
  onSelectHousing: (housing: HousingNumber | null) => void;
  onHousingAdded: () => void;
  onHousingDeleted: () => void;
}

const RESIDENTIAL_SUBTYPES = [
  'Self-contained',
  'Bungalow',
  'Duplex',
  'Flat',
  'Apartment',
  'Penthouse',
  '1-Bedroom Flat',
  '2-Bedroom Flat',
  '3-Bedroom Flat',
  '4-Bedroom Flat',
  '5-Bedroom Flat',
  'Studio Apartment',
];

const COMMERCIAL_SUBTYPES = [
  'Shop',
  'Office',
  'School',
  'Warehouse',
  'Factory',
  'Restaurant',
  'Hotel',
  'Market Stall',
  'Supermarket',
  'Bank',
];

const INSTITUTIONAL_SUBTYPES = [
  'Church',
  'Mosque',
  'Hospital',
  'Clinic',
  'Government Office',
  'NGO',
  'Embassy',
  'Library',
  'Community Center',
];

const HousingManager = ({
  housingNumbers,
  selectedStreet,
  selectedHousing,
  onSelectHousing,
  onHousingAdded,
  onHousingDeleted,
}: HousingManagerProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [housingNumber, setHousingNumber] = useState('');
  const [housingType, setHousingType] = useState<'residential' | 'commercial' | 'institutional' | ''>('');
  const [housingSubtype, setHousingSubtype] = useState('');
  const [bedroomUnits, setBedroomUnits] = useState('');
  const [editTarget, setEditTarget] = useState<HousingNumber | null>(null);
  // For add dialog, housing type/subtype selection required
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HousingNumber | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const filteredHousing = housingNumbers.filter((h) => h.street_id === selectedStreet?.id);

  const getSubtypeOptions = () => {
    switch (housingType) {
      case 'residential':
        return RESIDENTIAL_SUBTYPES;
      case 'commercial':
        return COMMERCIAL_SUBTYPES;
      case 'institutional':
        return INSTITUTIONAL_SUBTYPES;
      default:
        return [];
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'residential':
        return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
      case 'commercial':
        return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      case 'institutional':
        return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  const showBedroomInput = housingType === 'residential' && 
    (housingSubtype.includes('Flat') || housingSubtype.includes('Apartment') || housingSubtype === 'Penthouse');

  const handleAddHousing = async () => {
    if (!housingNumber.trim() || !selectedStreet) {
      toast.error('Please enter a housing number');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('housing_numbers').insert({
        number: housingNumber.trim(),
        street_id: selectedStreet.id,
        housing_type: 'residential',
        housing_subtype: 'General',
      });
      if (error) throw error;
      toast.success(`Housing #${housingNumber} added`);
      resetForm();
      setDialogOpen(false);
      onHousingAdded();
    } catch (error: any) {
      console.error('Error adding housing:', error);
      toast.error(error.message || 'Failed to add housing');
    } finally {
      setLoading(false);
    }
  };

  const handleEditHousing = async () => {
    if (!housingNumber.trim() || !editTarget) {
      toast.error('Please enter a housing number');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('housing_numbers')
        .update({
          number: housingNumber.trim(),
        })
        .eq('id', editTarget.id);
      if (error) throw error;
      toast.success(`Housing #${housingNumber} updated`);
      resetForm();
      setEditDialogOpen(false);
      onHousingAdded();
    } catch (error: any) {
      console.error('Error updating housing:', error);
      toast.error(error.message || 'Failed to update housing');
    } finally {
      setLoading(false);
    }
  };

  const initiateDelete = (housing: HousingNumber) => {
    setDeleteTarget(housing);
    setPasswordDialogOpen(true);
  };

  const handleDeleteHousing = async () => {
    if (!deleteTarget) return;

    setLoading(true);
    try {
      const { error } = await supabase.from('housing_numbers').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success(`Housing #${deleteTarget.number} deleted`);
      if (selectedHousing?.id === deleteTarget.id) {
        onSelectHousing(null);
      }
      setDeleteTarget(null);
      onHousingDeleted();
    } catch (error: any) {
      console.error('Error deleting housing:', error);
      toast.error(error.message || 'Failed to delete housing');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setHousingNumber('');
    setHousingType('');
    setHousingSubtype('');
    setBedroomUnits('');
    setEditTarget(null);
  };

  const openEditDialog = (housing: HousingNumber) => {
    setEditTarget(housing);
    setHousingNumber(housing.number);
    setHousingType(housing.housing_type);
    setHousingSubtype(housing.housing_subtype);
    setBedroomUnits(housing.bedroom_units?.toString() || '');
    setEditDialogOpen(true);
  };

  if (!selectedStreet) {
    return (
      <Card className="glass border-border/50 flex flex-col h-full min-h-0">
        <CardContent className="flex items-center justify-center flex-1 py-8">
          <div className="text-center text-muted-foreground">
            <Home className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">Select a street first</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={(open) => {
          setPasswordDialogOpen(open);
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={handleDeleteHousing}
        title="Delete Housing"
        description={`Are you sure you want to delete housing #${deleteTarget?.number}? This will also delete all customers at this address.`}
        confirmText="Delete Housing"
      />

      <Card className="glass border-border/50 flex flex-col h-full min-h-0">
        <CardHeader className="pb-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base">
                <Home className="h-5 w-5 text-accent" />
                Housing
              </CardTitle>
              <CardDescription className="text-xs mt-0.5 truncate max-w-[150px]">
                on {selectedStreet.name}
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => { resetForm(); setDialogOpen(true); }}
              className="gap-1 bg-accent hover:bg-accent/90 text-accent-foreground"
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
          {filteredHousing.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Home className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No housing yet</p>
            </div>
          ) : (
            <div className="space-y-1.5 overflow-y-auto max-h-[280px] pr-1">
              <AnimatePresence mode="popLayout">
                {filteredHousing.map((housing) => (
                  <motion.div
                    key={housing.id}
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    onClick={() => onSelectHousing(housing)}
                    className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-all duration-150 group ${
                      selectedHousing?.id === housing.id
                        ? 'bg-accent/20 border border-accent/50'
                        : 'bg-muted/30 border border-transparent hover:bg-muted/50 hover:border-accent/30'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm">#{housing.number}</span>
                        <Badge className={`text-[10px] px-1.5 py-0 border ${getTypeColor(housing.housing_type)}`}>
                          {housing.housing_type.slice(0, 3).toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {housing.housing_subtype}
                        {housing.bedroom_units && ` • ${housing.bedroom_units} units`}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-accent hover:bg-accent/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditDialog(housing);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          initiateDelete(housing);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <ChevronRight className={`h-4 w-4 text-muted-foreground ml-1 transition-transform flex-shrink-0 ${selectedHousing?.id === housing.id ? 'rotate-90' : ''}`} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Housing Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Add Housing Number</DialogTitle>
            <DialogDescription>
              Add a housing number on {selectedStreet.name}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Housing Number</label>
              <Input
                placeholder="e.g., 1, 2A, 15B"
                value={housingNumber}
                onChange={(e) => setHousingNumber(e.target.value)}
                className="h-10 bg-muted/30 border-border/50 focus:border-accent/50"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => { setDialogOpen(false); resetForm(); }} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleAddHousing} disabled={loading || !housingNumber.trim()} className="bg-accent hover:bg-accent/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add Housing'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Housing Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { setEditDialogOpen(open); if (!open) resetForm(); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Housing</DialogTitle>
            <DialogDescription>Update housing number</DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Housing Number</label>
              <Input
                placeholder="e.g., 1, 2A, 15B"
                value={housingNumber}
                onChange={(e) => setHousingNumber(e.target.value)}
                className="h-10 bg-muted/30 border-border/50 focus:border-accent/50"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => { setEditDialogOpen(false); resetForm(); }} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleEditHousing} disabled={loading || !housingNumber.trim()} className="bg-accent hover:bg-accent/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default HousingManager;
