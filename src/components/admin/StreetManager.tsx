import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { toast } from 'sonner';
import { Plus, MapPin, Trash2, ChevronRight, Loader2, Pencil } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Estate } from './EstateManager';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

export interface Street {
  id: string;
  name: string;
  estate_id: string;
  created_at: string;
  housing_count?: number;
}

interface StreetManagerProps {
  streets: Street[];
  selectedEstate: Estate | null;
  selectedStreet: Street | null;
  onSelectStreet: (street: Street | null) => void;
  onStreetAdded: () => void;
  onStreetDeleted: () => void;
}

const StreetManager = ({
  streets,
  selectedEstate,
  selectedStreet,
  onSelectStreet,
  onStreetAdded,
  onStreetDeleted,
}: StreetManagerProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [streetName, setStreetName] = useState('');
  const [editTarget, setEditTarget] = useState<Street | null>(null);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Street | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const filteredStreets = streets.filter((s) => s.estate_id === selectedEstate?.id);

  const handleAddStreet = async () => {
    if (!streetName.trim() || !selectedEstate) {
      toast.error('Please enter a street name');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('streets').insert({
        name: streetName.trim(),
        estate_id: selectedEstate.id,
      });
      if (error) throw error;
      toast.success(`Street "${streetName}" added`);
      setStreetName('');
      setDialogOpen(false);
      onStreetAdded();
    } catch (error: any) {
      console.error('Error adding street:', error);
      toast.error(error.message || 'Failed to add street');
    } finally {
      setLoading(false);
    }
  };

  const handleEditStreet = async () => {
    if (!streetName.trim() || !editTarget) {
      toast.error('Please enter a street name');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('streets')
        .update({ name: streetName.trim() })
        .eq('id', editTarget.id);
      if (error) throw error;
      toast.success(`Street updated to "${streetName}"`);
      setStreetName('');
      setEditTarget(null);
      setEditDialogOpen(false);
      onStreetAdded();
    } catch (error: any) {
      console.error('Error updating street:', error);
      toast.error(error.message || 'Failed to update street');
    } finally {
      setLoading(false);
    }
  };

  const initiateDelete = (street: Street) => {
    setDeleteTarget(street);
    setPasswordDialogOpen(true);
  };

  const handleDeleteStreet = async () => {
    if (!deleteTarget) return;

    setLoading(true);
    try {
      const { error } = await supabase.from('streets').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success(`Street "${deleteTarget.name}" deleted`);
      if (selectedStreet?.id === deleteTarget.id) {
        onSelectStreet(null);
      }
      setDeleteTarget(null);
      onStreetDeleted();
    } catch (error: any) {
      console.error('Error deleting street:', error);
      toast.error(error.message || 'Failed to delete street');
    } finally {
      setLoading(false);
    }
  };

  const openEditDialog = (street: Street) => {
    setEditTarget(street);
    setStreetName(street.name);
    setEditDialogOpen(true);
  };

  if (!selectedEstate) {
    return (
      <Card className="glass border-border/50 flex flex-col h-full min-h-0">
        <CardContent className="flex items-center justify-center flex-1 py-8">
          <div className="text-center text-muted-foreground">
            <MapPin className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">Select an estate first</p>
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
        onConfirm={handleDeleteStreet}
        title="Delete Street"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? This will also delete all housing numbers and customers on this street.`}
        confirmText="Delete Street"
      />

      <Card className="glass border-border/50 flex flex-col h-full min-h-0">
        <CardHeader className="pb-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base">
                <MapPin className="h-5 w-5 text-secondary" />
                Streets
              </CardTitle>
              <CardDescription className="text-xs mt-0.5 truncate max-w-[150px]">
                in {selectedEstate.name}
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => { setStreetName(''); setDialogOpen(true); }}
              className="gap-1 bg-secondary hover:bg-secondary/90 text-secondary-foreground"
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
          {filteredStreets.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MapPin className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No streets yet</p>
            </div>
          ) : (
            <div className="space-y-1.5 overflow-y-auto max-h-[280px] pr-1">
              <AnimatePresence mode="popLayout">
                {filteredStreets.map((street) => (
                  <motion.div
                    key={street.id}
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    onClick={() => onSelectStreet(street)}
                    className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-all duration-150 group ${
                      selectedStreet?.id === street.id
                        ? 'bg-secondary/20 border border-secondary/50'
                        : 'bg-muted/30 border border-transparent hover:bg-muted/50 hover:border-secondary/30'
                    }`}
                  >
                    <span className="font-medium text-sm truncate flex-1">{street.name}</span>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-secondary hover:bg-secondary/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditDialog(street);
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
                          initiateDelete(street);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <ChevronRight className={`h-4 w-4 text-muted-foreground ml-1 transition-transform ${selectedStreet?.id === street.id ? 'rotate-90' : ''}`} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Street Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Add New Street</DialogTitle>
            <DialogDescription>
              Add a street to {selectedEstate.name}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Street name"
              value={streetName}
              onChange={(e) => setStreetName(e.target.value)}
              className="h-11 bg-muted/30 border-border/50 focus:border-secondary/50"
              onKeyDown={(e) => e.key === 'Enter' && handleAddStreet()}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleAddStreet} disabled={loading} className="bg-secondary hover:bg-secondary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add Street'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Street Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { setEditDialogOpen(open); if (!open) setEditTarget(null); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Street</DialogTitle>
            <DialogDescription>Update the street name</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Street name"
              value={streetName}
              onChange={(e) => setStreetName(e.target.value)}
              className="h-11 bg-muted/30 border-border/50 focus:border-secondary/50"
              onKeyDown={(e) => e.key === 'Enter' && handleEditStreet()}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setEditDialogOpen(false)} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleEditStreet} disabled={loading} className="bg-secondary hover:bg-secondary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default StreetManager;
