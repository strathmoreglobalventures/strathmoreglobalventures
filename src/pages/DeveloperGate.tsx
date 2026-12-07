import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, KeyRound, LayoutDashboard, Loader2, ShieldCheck } from 'lucide-react';
import Seo from '@/components/Seo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';

interface GateSettings {
  id: number;
  is_locked: boolean;
  message: string;
  updated_at: string;
}

const DeveloperGate = () => {
  const [accessKey, setAccessKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [accessToken, setAccessToken] = useState('');
  const [settings, setSettings] = useState<GateSettings | null>(null);
  const [draftMessage, setDraftMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const isUnlocked = accessToken.length > 0;

  const loadSettings = useCallback(async () => {
    const { data, error } = await supabase
      .from('developer_gate_settings')
      .select('id, is_locked, message, updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      setSettingsError('The current access status could not be loaded. Please retry.');
      return;
    }

    setSettings(data);
    setDraftMessage(data.message);
    setSettingsError('');
  }, []);

  useEffect(() => {
    if (!accessToken) return;

    void loadSettings();
    let hasSubscribed = false;
    const channel = supabase
      .channel(`developer-gate-dashboard-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'developer_gate_settings',
          filter: 'id=eq.1',
        },
        (payload) => {
          const next = payload.new as GateSettings;
          setSettings(next);
          setDraftMessage(next.message);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (hasSubscribed) void loadSettings();
          hasSubscribed = true;
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [accessToken, loadSettings]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setIsChecking(true);

    try {
      const { data, error } = await supabase.functions.invoke('developer-gate', {
        body: { password: accessKey },
      });

      if (error || data?.authorized !== true) {
        setErrorMessage('Access key was not accepted.');
        return;
      }

      if (typeof data?.access_token !== 'string' || data.access_token.length === 0) {
        setErrorMessage('Access could not be verified. Please try again.');
        return;
      }

      setAccessKey('');
      setAccessToken(data.access_token);
    } catch {
      setErrorMessage('Access could not be verified. Please try again.');
    } finally {
      setIsChecking(false);
    }
  };

  const saveSettings = async (nextLocked: boolean) => {
    if (!settings || !accessToken) return;

    const normalizedMessage = draftMessage.trim();
    if (nextLocked && !normalizedMessage) {
      setSettingsError('Enter the message customers will see before enabling the lock.');
      return;
    }

    const message = normalizedMessage || settings.message;
    setSettingsError('');
    setIsSaving(true);

    try {
      const { data, error } = await supabase.functions.invoke('developer-gate-control', {
        body: {
          access_token: accessToken,
          is_locked: nextLocked,
          message,
        },
      });

      if (data?.error === 'Invalid developer access') {
        setAccessToken('');
        setSettingsError('Developer access expired. Unlock this page again to continue.');
        return;
      }
      if (error || data?.error || !data?.settings) {
        setSettingsError('The access status could not be saved. Please try again.');
        return;
      }

      setSettings(data.settings as GateSettings);
      setDraftMessage(data.settings.message as string);
    } catch {
      setSettingsError('The access status could not be saved. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const formattedUpdatedAt = settings
    ? new Date(settings.updated_at).toLocaleString('en-NG', {
        timeZone: 'Africa/Lagos',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '';

  return (
    <>
      <Seo
        title="Developer Access | Strathmore Global Ventures"
        description="Restricted developer access for Strathmore Global Ventures."
        path="/developergate"
        noindex
      />
      <main className="min-h-[100svh] bg-muted/40 px-4 py-10 sm:px-6">
        <div className="mx-auto flex min-h-[calc(100svh-5rem)] w-full max-w-md items-center justify-center">
          <Card className="w-full border-border shadow-sm">
            <CardHeader className="items-center space-y-3 text-center">
              <img
                src="/sgv-logo.webp"
                alt="Strathmore Global Ventures"
                width="64"
                height="64"
                className="h-16 w-16 object-contain"
                decoding="async"
              />
              <div className="space-y-1">
                <CardTitle className="text-xl">Developer Control Center</CardTitle>
                <CardDescription>
                  {isUnlocked ? 'Admin sign-in controls' : 'Restricted developer area'}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {isUnlocked ? (
                <div className="space-y-5">
                  {settings ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-medium">Admin sign-in</p>
                          <p className="text-sm text-muted-foreground">
                            {settings.is_locked ? 'Access is currently blocked.' : 'Access is available.'}
                          </p>
                        </div>
                        <Badge variant={settings.is_locked ? 'destructive' : 'outline'}>
                          {settings.is_locked ? 'LOCKED' : 'UNLOCKED'}
                        </Badge>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="developer-lock-message">Admin lockout message</Label>
                        <Textarea
                          id="developer-lock-message"
                          value={draftMessage}
                          onChange={(event) => setDraftMessage(event.target.value)}
                          maxLength={1000}
                          rows={4}
                          placeholder="Enter the message displayed on the admin sign-in page."
                          disabled={isSaving}
                        />
                        <p className="text-right text-xs text-muted-foreground">
                          {draftMessage.length}/1000
                        </p>
                      </div>

                      <div
                        className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-destructive"
                        aria-live="polite"
                      >
                        <p className="text-xs font-semibold uppercase">Admin message preview</p>
                        <p className="whitespace-pre-wrap break-words text-sm">
                          {draftMessage.trim() || 'The lockout message preview will appear here.'}
                        </p>
                      </div>

                      <div className="space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="font-medium">Admin sign-in lock</p>
                            <p className="text-sm text-muted-foreground">
                              {settings.is_locked ? 'On: admin sessions are blocked.' : 'Off: normal sign-in is allowed.'}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            role="switch"
                            aria-checked={settings.is_locked}
                            aria-label="Admin sign-in lock"
                            className="h-11 w-full justify-between sm:w-40"
                            onClick={() => void saveSettings(!settings.is_locked)}
                            disabled={isSaving || !settings}
                          >
                            <span>{settings.is_locked ? 'Turn off' : 'Turn on'}</span>
                            <span
                              aria-hidden="true"
                              className={`relative inline-flex h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${
                                settings.is_locked ? 'bg-destructive' : 'bg-muted'
                              }`}
                            >
                              <span
                                className={`h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${
                                  settings.is_locked ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </Button>
                        </div>

                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => void saveSettings(settings.is_locked)}
                          disabled={isSaving || draftMessage.trim() === settings.message}
                        >
                          {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                          Save message
                        </Button>
                      </div>

                      <div className="border-t pt-4 text-sm text-muted-foreground">
                        <p>Last updated: {formattedUpdatedAt}</p>
                      </div>

                      <div className="space-y-3 border-t pt-4">
                        <Button asChild className="w-full justify-start" variant="outline">
                          <Link to="/admin">
                            <LayoutDashboard className="mr-2 h-4 w-4" aria-hidden="true" />
                            Admin sign-in
                          </Link>
                        </Button>
                        <Button asChild className="w-full justify-start" variant="outline">
                          <Link to="/super-admin">
                            <ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                            Super-admin sign-in
                          </Link>
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Loading current access status
                    </div>
                  )}
                  {settingsError && (
                    <div role="alert" className="flex gap-2 text-sm text-destructive">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{settingsError}</span>
                    </div>
                  )}
                  {!settings && settingsError && (
                    <Button type="button" variant="outline" className="w-full" onClick={() => void loadSettings()}>
                      Retry loading status
                    </Button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="developer-access-key">Access key</Label>
                    <div className="relative">
                      <Input
                        id="developer-access-key"
                        name="password"
                        type={showKey ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={accessKey}
                        onChange={(event) => setAccessKey(event.target.value)}
                        className="pr-12"
                        required
                        disabled={isChecking}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 top-1/2 -translate-y-1/2"
                        onClick={() => setShowKey((visible) => !visible)}
                        aria-label={showKey ? 'Hide access key' : 'Show access key'}
                      >
                        {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                  {errorMessage && (
                    <p role="alert" className="text-sm text-destructive">
                      {errorMessage}
                    </p>
                  )}
                  <Button type="submit" className="w-full" disabled={isChecking || !accessKey}>
                    <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" />
                    {isChecking ? 'Verifying…' : 'Unlock'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
};

export default DeveloperGate;