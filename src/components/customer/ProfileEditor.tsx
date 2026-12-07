import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Pencil, Loader2, Check, X } from 'lucide-react';

interface ProfileEditorProps {
  customerId: string;
  field: 'email' | 'mobile_number' | 'whatsapp_number' | 'password';
  currentValue: string | null;
  label: string;
  onUpdated: () => void;
}

const ProfileEditor = ({ customerId, field, currentValue, label, onUpdated }: ProfileEditorProps) => {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(currentValue || '');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const isPassword = field === 'password';

  const handleSave = async () => {
    if (!value.trim()) {
      toast.error(`${label} cannot be empty`);
      return;
    }

    if (isPassword) {
      if (value.length < 6) {
        toast.error('Password must be at least 6 characters');
        return;
      }
      if (value !== confirmPassword) {
        toast.error('Passwords do not match');
        return;
      }
    }

    if (field === 'email') {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) {
        toast.error('Please enter a valid email address');
        return;
      }
    }

    setSaving(true);
    try {
      if (isPassword) {
        const { error } = await supabase.auth.updateUser({ password: value });
        if (error) throw error;
        // No edit log for password changes
        toast.success('Password updated successfully');
      } else {
        const oldValue = currentValue || '';
        
        // Update customer record
        const { error } = await supabase
          .from('customers')
          .update({ [field]: value.trim() } as any)
          .eq('id', customerId);
        
        if (error) throw error;

        // Also update profile email if email changed
        if (field === 'email' && user) {
          await supabase.auth.updateUser({ email: value.trim() });
          await supabase
            .from('profiles')
            .update({ email: value.trim() })
            .eq('id', user.id);
        }

        if (field === 'mobile_number' && user) {
          await supabase
            .from('profiles')
            .update({ phone_number: value.trim() })
            .eq('id', user.id);
        }

        // Edit logs are now created automatically by a database trigger

        toast.success(`${label} updated successfully`);
      }

      setEditing(false);
      onUpdated();
    } catch (error: any) {
      console.error('Error updating:', error);
      toast.error(error.message || `Failed to update ${label}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        onClick={() => {
          setValue(isPassword ? '' : (currentValue || ''));
          setConfirmPassword('');
          setEditing(true);
        }}
        className="ml-auto shrink-0 p-1.5 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors"
        title={`Edit ${label}`}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit {label}</DialogTitle>
            <DialogDescription>
              {isPassword ? 'Enter your new password' : `Update your ${label.toLowerCase()}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Input
              type={isPassword ? 'password' : field === 'email' ? 'email' : 'tel'}
              placeholder={isPassword ? 'New password' : `Enter ${label.toLowerCase()}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="bg-muted/30"
            />
            {isPassword && (
              <Input
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="bg-muted/30"
              />
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>
              <X className="h-4 w-4 mr-1" /> Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving} className="gradient-primary">
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ProfileEditor;
