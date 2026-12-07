import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { Plus, Building2, Trash2, ChevronRight, Loader2, Pencil } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import PasswordConfirmDialog from '@/components/PasswordConfirmDialog';

export interface Estate {
  id: string;
  name: string;
  created_at: string;
  street_count?: number;
}

interface EstateManagerProps {
  estates: Estate[];
  selectedEstate: Estate | null;
  onSelectEstate: (estate: Estate | null) => void;
  onEstateAdded: () => void;
  onEstateDeleted: () => void;
}

const EstateManager = ({
  estates,
  selectedEstate,
  onSelectEstate,
  onEstateAdded,
  onEstateDeleted,
}: EstateManagerProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [estateName, setEstateName] = useState('');
  const [editTarget, setEditTarget] = useState<Estate | null>(null);
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Estate | null>(null);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const handleAddEstate = async () => {
    if (!estateName.trim()) {
      toast.error('Please enter an estate name');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('estates').insert({ name: estateName.trim() });
      if (error) throw error;
      toast.success(`Estate "${estateName}" added successfully`);
      setEstateName('');
      setDialogOpen(false);
      onEstateAdded();
    } catch (error: any) {
      console.error('Error adding estate:', error);
      toast.error(error.message || 'Failed to add estate');
    } finally {
      setLoading(false);
    }
  };

  const handleEditEstate = async () => {
    if (!estateName.trim() || !editTarget) {
      toast.error('Please enter an estate name');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('estates')
        .update({ name: estateName.trim() })
        .eq('id', editTarget.id);
      if (error) throw error;
      toast.success(`Estate updated to "${estateName}"`);
      setEstateName('');
      setEditTarget(null);
      setEditDialogOpen(false);
      onEstateAdded();
    } catch (error: any) {
      console.error('Error updating estate:', error);
      toast.error(error.message || 'Failed to update estate');
    } finally {
      setLoading(false);
    }
  };

  const initiateDelete = (estate: Estate) => {
    setDeleteTarget(estate);
    setPasswordDialogOpen(true);
  };

  const handleDeleteEstate = async () => {
    if (!deleteTarget) return;

    setLoading(true);
    try {
      const { error } = await supabase.from('estates').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success(`Estate "${deleteTarget.name}" deleted`);
      if (selectedEstate?.id === deleteTarget.id) {
        onSelectEstate(null);
      }
      setDeleteTarget(null);
      onEstateDeleted();
    } catch (error: any) {
      console.error('Error deleting estate:', error);
      toast.error(error.message || 'Failed to delete estate');
    } finally {
      setLoading(false);
    }
  };

  const openEditDialog = (estate: Estate) => {
    setEditTarget(estate);
    setEstateName(estate.name);
    setEditDialogOpen(true);
  };

  return (
    <>
      <PasswordConfirmDialog
        open={passwordDialogOpen}
        onOpenChange={(open) => {
          setPasswordDialogOpen(open);
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={handleDeleteEstate}
        title="Delete Estate"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? This will also delete all streets, housing numbers, and customers under this estate.`}
        confirmText="Delete Estate"
      />

      <Card className="glass border-border/50 flex flex-col h-full min-h-0">
        <CardHeader className="pb-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 font-display text-base">
              <Building2 className="h-5 w-5 text-primary" />
              Estates
            </CardTitle>
            <Button
              size="sm"
              onClick={() => { setEstateName(''); setDialogOpen(true); }}
              className="gap-1 bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
          {estates.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Building2 className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No estates yet</p>
            </div>
          ) : (
            <div className="space-y-1.5 overflow-y-auto max-h-[280px] pr-1">
              <AnimatePresence mode="popLayout">
                {estates.map((estate) => (
                  <motion.div
                    key={estate.id}
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    onClick={() => onSelectEstate(estate)}
                    className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-all duration-150 group ${
                      selectedEstate?.id === estate.id
                        ? 'bg-primary/20 border border-primary/50'
                        : 'bg-muted/30 border border-transparent hover:bg-muted/50 hover:border-primary/30'
                    }`}
                  >
                    <span className="font-medium text-sm truncate flex-1">{estate.name}</span>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditDialog(estate);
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
                          initiateDelete(estate);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <ChevronRight className={`h-4 w-4 text-muted-foreground ml-1 transition-transform ${selectedEstate?.id === estate.id ? 'rotate-90' : ''}`} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Estate Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Add New Estate</DialogTitle>
            <DialogDescription>Enter the name of the estate</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Estate name"
              value={estateName}
              onChange={(e) => setEstateName(e.target.value)}
              className="h-11 bg-muted/30 border-border/50 focus:border-primary/50"
              onKeyDown={(e) => e.key === 'Enter' && handleAddEstate()}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleAddEstate} disabled={loading} className="bg-primary hover:bg-primary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add Estate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Estate Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { setEditDialogOpen(open); if (!open) setEditTarget(null); }}>
        <DialogContent className="glass-strong border-border/50 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Edit Estate</DialogTitle>
            <DialogDescription>Update the estate name</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              placeholder="Estate name"
              value={estateName}
              onChange={(e) => setEstateName(e.target.value)}
              className="h-11 bg-muted/30 border-border/50 focus:border-primary/50"
              onKeyDown={(e) => e.key === 'Enter' && handleEditEstate()}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setEditDialogOpen(false)} className="border-border/50">
              Cancel
            </Button>
            <Button onClick={handleEditEstate} disabled={loading} className="bg-primary hover:bg-primary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default EstateManager;
