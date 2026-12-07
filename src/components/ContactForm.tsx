import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Send, Paperclip, X, Loader2, MessageSquare, CheckCircle2, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

const ContactForm = () => {
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    whatsapp: '',
    estate: '',
    street: '',
    houseNumber: '',
    message: '',
  });

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  // Nigerian-style phone: 0XXXXXXXXXX or +234XXXXXXXXXX (10-14 digits after stripping spaces/dashes)
  const PHONE_REGEX = /^(\+?\d{7,15})$/;

  const normalizePhone = (val: string) => val.replace(/[\s\-()]/g, '');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setFiles(prev => [...prev, ...newFiles].slice(0, 5));
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResult(null);

    if (!form.name.trim()) {
      setResult({ type: 'error', message: 'Please enter your full name.' });
      return;
    }
    if (!form.email.trim() || !EMAIL_REGEX.test(form.email.trim())) {
      setResult({ type: 'error', message: 'Please enter a valid email address (e.g. name@example.com).' });
      return;
    }
    if (form.phone.trim() && !PHONE_REGEX.test(normalizePhone(form.phone))) {
      setResult({ type: 'error', message: 'Please enter a valid phone number (e.g. 08012345678).' });
      return;
    }
    if (form.whatsapp.trim() && !PHONE_REGEX.test(normalizePhone(form.whatsapp))) {
      setResult({ type: 'error', message: 'Please enter a valid WhatsApp number (e.g. 08012345678).' });
      return;
    }
    if (!form.message.trim()) {
      setResult({ type: 'error', message: 'Please enter your message.' });
      return;
    }


    setLoading(true);
    try {
      const attachments: { name: string; base64: string; type: string }[] = [];
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
        attachments.push({ name: file.name, base64, type: file.type });
      }

      const { data, error } = await supabase.functions.invoke('send-contact-message', {
        body: { ...form, attachments },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setResult({ type: 'success', message: 'Your message has been sent successfully! We will get back to you shortly.' });
      setForm({ name: '', email: '', phone: '', whatsapp: '', estate: '', street: '', houseNumber: '', message: '' });
      setFiles([]);
      
    } catch (err: any) {
      setResult({ type: 'error', message: err.message || 'Failed to send message. Please try again later.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-0">
      <Card className="bg-card/80 backdrop-blur-sm border-border/50">
        <CardHeader className="text-center">
          <CardTitle className="flex items-center justify-center gap-2 text-xl md:text-2xl font-display text-foreground">
            <MessageSquare className="h-6 w-6 text-primary" />
            Send Us a Message
          </CardTitle>
          <p className="text-sm text-muted-foreground">Have a question or need assistance? Fill the form below.</p>
        </CardHeader>
        <CardContent>
          {result && (
            <div
              className={`mb-4 p-4 rounded-xl border flex items-start gap-3 animate-fade-in ${
                result.type === 'success'
                  ? 'bg-primary/10 border-primary/30'
                  : 'bg-destructive/10 border-destructive/30'
              }`}
            >
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                result.type === 'success' ? 'bg-primary/20' : 'bg-destructive/20'
              }`}>
                {result.type === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold ${
                  result.type === 'success' ? 'text-primary' : 'text-destructive'
                }`}>
                  {result.type === 'success' ? 'Message Sent!' : 'Something Went Wrong'}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{result.message}</p>
              </div>
              <button
                onClick={() => setResult(null)}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Full Name *</Label>
                <Input id="name" name="name" placeholder="Your full name" value={form.name} onChange={handleChange} required maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email Address *</Label>
                <Input id="email" name="email" type="email" inputMode="email" autoComplete="email" placeholder="e.g. name@example.com" value={form.email} onChange={handleChange} required maxLength={255} />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="e.g. 08012345678" value={form.phone} onChange={handleChange} maxLength={20} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="whatsapp">WhatsApp Number</Label>
                <Input id="whatsapp" name="whatsapp" type="tel" inputMode="tel" placeholder="e.g. 08012345678" value={form.whatsapp} onChange={handleChange} maxLength={20} />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="estate">Estate Name</Label>
                <Input id="estate" name="estate" placeholder="Your estate name" value={form.estate} onChange={handleChange} maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="street">Street Name</Label>
                <Input id="street" name="street" placeholder="Your street name" value={form.street} onChange={handleChange} maxLength={100} />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="houseNumber">House Number</Label>
                <Input id="houseNumber" name="houseNumber" placeholder="e.g. 12A" value={form.houseNumber} onChange={handleChange} maxLength={20} />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Message *</Label>
              <Textarea id="message" name="message" placeholder="Type your message here..." value={form.message} onChange={handleChange} required maxLength={2000} rows={4} />
            </div>

            <div className="space-y-2">
              <Label>Attachments (optional, max 5 files)</Label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2 border-border/50"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="h-4 w-4" />
                  Attach Files
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.txt,.csv"
                />
                <span className="text-xs text-muted-foreground">PDF, DOC, XLS, Images, TXT, CSV</span>
              </div>
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {files.map((file, i) => (
                    <div key={i} className="flex items-center gap-1.5 px-2 py-1 bg-muted rounded-md text-sm">
                      <span className="truncate max-w-[150px]">{file.name}</span>
                      <button type="button" onClick={() => removeFile(i)} className="text-muted-foreground hover:text-destructive">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>


            <Button type="submit" disabled={loading} className="w-full gap-2 bg-primary text-primary-foreground hover:bg-primary/90">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {loading ? 'Sending...' : 'Send Message'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default ContactForm;
