import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Plus, Pencil, Trash2, Megaphone } from 'lucide-react';
import { toast } from 'sonner';
import { logAdminAction } from '@/lib/adminLogger';

export interface Announcement {
  id: string;
  title: string;
  message_body: string;
}

interface AnnouncementsManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAnnouncementsChange?: (announcements: Announcement[]) => void;
}

const AnnouncementsManager = ({ open, onOpenChange, onAnnouncementsChange }: AnnouncementsManagerProps) => {
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<Announcement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await (supabase as any)
        .from('announcements')
        .select('id, title, message_body')
        .order('created_at', { ascending: false });
      if (error) throw error;
      const list = (data || []) as Announcement[];
      setItems(list);
      onAnnouncementsChange?.(list);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load announcements');
    } finally {
      setLoading(false);
    }
  }, [onAnnouncementsChange]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setBody('');
  };

  const handleSave = async () => {
    const t = title.trim();
    const b = body.trim();
    if (!t || !b) {
      toast.error('Please fill in title and message');
      return;
    }
    if (t.length > 120) {
      toast.error('Title must be 120 characters or less');
      return;
    }
    if (b.length > 4000) {
      toast.error('Message must be 4000 characters or less');
      return;
    }
    setSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('Not authenticated');

      if (editing) {
        const { error } = await (supabase as any)
          .from('announcements')
          .update({ title: t, message_body: b })
          .eq('id', editing.id);
        if (error) throw error;
        await logAdminAction({ actionType: 'update', entityType: 'announcement', entityId: editing.id, details: { title: t } });
        toast.success('Announcement updated');
      } else {
        const { data, error } = await (supabase as any)
          .from('announcements')
          .insert({ title: t, message_body: b, created_by: userData.user.id })
          .select('id, title, message_body')
          .single();
        if (error) throw error;
        await logAdminAction({ actionType: 'create', entityType: 'announcement', entityId: data?.id, details: { title: t } });
        toast.success('Announcement saved');
      }
      resetForm();
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save announcement');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this announcement?')) return;
    try {
      const { error } = await (supabase as any).from('announcements').delete().eq('id', id);
      if (error) throw error;
      await logAdminAction({ actionType: 'delete', entityType: 'announcement', entityId: id });
      toast.success('Announcement deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong border-border/50 sm:max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            Announcements
          </DialogTitle>
          <DialogDescription>
            Save broadcast messages and send them to individual customers via WhatsApp.
            Use {'{customer_name}'} and {'{customer_id}'} as placeholders.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Input
            placeholder="Announcement title (e.g. Holiday Schedule Update)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            className="bg-muted/30 border-border/50"
          />
          <Textarea
            placeholder={"Type your announcement here...\nUse {customer_name} for the customer's name\nUse {customer_id} for their ID number"}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4000}
            className="bg-muted/30 border-border/50 min-h-[120px]"
          />
          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {editing ? 'Update Announcement' : 'Save Announcement'}
            </Button>
            {editing && (
              <Button variant="ghost" onClick={resetForm}>
                Cancel Edit
              </Button>
            )}
          </div>
        </div>

        <ScrollArea className="flex-1 max-h-[40vh] mt-3">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              No announcements yet. Create one above.
            </p>
          ) : (
            <div className="space-y-2">
              {items.map((a) => (
                <div key={a.id} className="p-3 rounded-lg border border-border/50 bg-muted/20">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-semibold">{a.title}</h4>
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={() => {
                          setEditing(a);
                          setTitle(a.title);
                          setBody(a.message_body);
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-destructive"
                        onClick={() => handleDelete(a.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-3">
                    {a.message_body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};

export default AnnouncementsManager;
