import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { MessageSquare, Send, RefreshCw, Reply, Check, CheckCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';

export default function AdminMessages() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [senderName, setSenderName] = useState('Super Admin');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<any>(null);
  const [replyText, setReplyText] = useState('');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('admin_messages').select('*').order('created_at', { ascending: false });
    setMessages(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Realtime
  useEffect(() => {
    const channel = supabase.channel('sa-messages')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_messages' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const unread = useMemo(() => messages.filter(m => !m.is_read && m.sender_role === 'management').length, [messages]);

  const sendMessage = async () => {
    if (!newMessage.trim()) return;
    setSending(true);
    const { error } = await supabase.from('admin_messages').insert({
      message_body: newMessage.trim(),
      sender_name: senderName || 'Super Admin',
      sender_role: 'super_admin',
    });
    if (error) { toast.error('Failed to send'); } else {
      toast.success('Message sent');
      setNewMessage('');
    }
    setSending(false);
  };

  const sendReply = async () => {
    if (!replyText.trim() || !replyTo) return;
    setSending(true);
    const { error } = await supabase.from('admin_messages').insert({
      message_body: replyText.trim(),
      sender_name: senderName || 'Super Admin',
      sender_role: 'super_admin',
      reply_to: replyTo.id,
    });
    if (error) { toast.error('Failed to send reply'); } else {
      toast.success('Reply sent');
      setReplyText('');
      setReplyTo(null);
    }
    setSending(false);
  };

  const markRead = async (id: string) => {
    await supabase.from('admin_messages').update({ is_read: true }).eq('id', id);
    setMessages(prev => prev.map(m => m.id === id ? { ...m, is_read: true } : m));
  };

  const markAllRead = async () => {
    const unreadIds = messages.filter(m => !m.is_read).map(m => m.id);
    if (!unreadIds.length) return;
    await supabase.from('admin_messages').update({ is_read: true }).in('id', unreadIds);
    setMessages(prev => prev.map(m => ({ ...m, is_read: true })));
    toast.success('All marked as read');
  };

  const getReplies = (parentId: string) => messages.filter(m => m.reply_to === parentId);
  const rootMessages = useMemo(() => messages.filter(m => !m.reply_to), [messages]);

  return (
    <>
      <Seo title="Messages | Super Admin" path="/super-admin/messages" noindex />
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          {unread > 0 && <Badge variant="destructive">{unread} unread</Badge>}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={markAllRead}><CheckCheck className="mr-1 h-3.5 w-3.5" /> Mark all read</Button>
            <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </div>

        {/* Compose */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2"><CardDescription>New message</CardDescription><CardTitle className="text-lg">Compose</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              <Input placeholder="Sender name" value={senderName} onChange={e => setSenderName(e.target.value)} className="max-w-xs" />
              <Textarea placeholder="Type your message..." value={newMessage} onChange={e => setNewMessage(e.target.value)} rows={3} />
              <Button onClick={sendMessage} disabled={sending || !newMessage.trim()}>
                <Send className="mr-1 h-4 w-4" /> {sending ? 'Sending...' : 'Send Message'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Messages list */}
        {loading ? <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-lg" />)}</div> : rootMessages.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">No messages yet</p>
        ) : (
          <div className="space-y-3">
            {rootMessages.map(m => {
              const replies = getReplies(m.id);
              return (
                <Card key={m.id} className={`border-border bg-card ${!m.is_read ? 'border-l-4 border-l-primary' : ''}`}>
                  <CardContent className="pt-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                        {m.sender_name?.charAt(0)?.toUpperCase() ?? 'U'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{m.sender_name}</span>
                          <Badge variant="outline" className="text-[10px]">{m.sender_role}</Badge>
                          <span className="ml-auto text-[10px] text-muted-foreground">{format(new Date(m.created_at), 'MMM dd, HH:mm')}</span>
                        </div>
                        <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">{m.message_body}</p>
                        <div className="mt-2 flex items-center gap-2">
                          {!m.is_read && (
                            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => markRead(m.id)}>
                              <Check className="mr-1 h-3 w-3" /> Mark read
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setReplyTo(m); setReplyText(''); }}>
                            <Reply className="mr-1 h-3 w-3" /> Reply
                          </Button>
                        </div>

                        {/* Thread */}
                        {replies.length > 0 && (
                          <div className="mt-3 ml-4 space-y-2 border-l-2 border-border pl-4">
                            {replies.map(r => (
                              <div key={r.id} className="text-sm">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-xs">{r.sender_name}</span>
                                  <Badge variant="outline" className="text-[9px]">{r.sender_role}</Badge>
                                  <span className="text-[10px] text-muted-foreground">{format(new Date(r.created_at), 'MMM dd, HH:mm')}</span>
                                </div>
                                <p className="text-sm text-muted-foreground mt-0.5">{r.message_body}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Reply sheet */}
        <Sheet open={!!replyTo} onOpenChange={open => !open && setReplyTo(null)}>
          <SheetContent className="w-full sm:max-w-md">
            <SheetHeader>
              <SheetTitle>Reply to message</SheetTitle>
              <SheetDescription>Replying to {replyTo?.sender_name}</SheetDescription>
            </SheetHeader>
            <div className="mt-4 space-y-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground italic">
                "{replyTo?.message_body?.slice(0, 200)}"
              </div>
              <Textarea placeholder="Your reply..." value={replyText} onChange={e => setReplyText(e.target.value)} rows={4} />
              <Button onClick={sendReply} disabled={sending || !replyText.trim()}>
                <Send className="mr-1 h-4 w-4" /> {sending ? 'Sending...' : 'Send Reply'}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
