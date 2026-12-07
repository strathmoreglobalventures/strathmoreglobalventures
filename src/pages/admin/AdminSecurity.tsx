import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Shield, Monitor, Globe, Clock, Search, RefreshCw, Download, ChevronRight, Activity, MapPin } from 'lucide-react';
import TablePagination from '@/components/TablePagination';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/integrations/supabase/client';
import Seo from '@/components/Seo';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  UPDATE: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  DELETE: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  LOGIN: 'bg-muted text-muted-foreground',
  LOGOUT: 'bg-muted text-muted-foreground',
  PASSWORD_CHANGE: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
};

const SEC_PAGE_SIZE = 5;

export default function AdminSecurity() {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [selectedSession, setSelectedSession] = useState<any>(null);
  const [selectedLog, setSelectedLog] = useState<any>(null);
  const [sessPage, setSessPage] = useState(0);
  const [logPage, setLogPage] = useState(0);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [sRes, aRes] = await Promise.all([
      supabase.from('admin_sessions').select('*').order('login_at', { ascending: false }).limit(50),
      supabase.from('admin_activity_logs').select('*').order('created_at', { ascending: false }).limit(100),
    ]);
    setSessions(sRes.data ?? []);
    setActivityLogs(aRes.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  useEffect(() => {
    const channel = supabase.channel('rt-security')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_sessions' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_activity_logs' }, () => fetchAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAll]);

  const activeSessions = useMemo(() => sessions.filter(s => s.is_active).length, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return sessions;
    return sessions.filter(s =>
      s.ip_address?.includes(q) || s.city?.toLowerCase().includes(q) ||
      s.browser?.toLowerCase().includes(q) || s.state_name?.toLowerCase().includes(q) ||
      s.country?.toLowerCase().includes(q) || s.local_government?.toLowerCase().includes(q)
    );
  }, [sessions, search]);

  const filteredLogs = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return activityLogs;
    return activityLogs.filter(l => l.description?.toLowerCase().includes(q) || l.action_type?.toLowerCase().includes(q) || l.module?.toLowerCase().includes(q));
  }, [activityLogs, search]);

  const exportSessionsPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16); doc.text('Session Logs', 14, 18);
    autoTable(doc, {
      startY: 25,
      head: [['Login', 'IP', 'Street', 'Community', 'LGA', 'State', 'Country', 'Continent', 'Browser', 'Active']],
      body: sessions.map(s => [
        format(new Date(s.login_at), 'MMM dd HH:mm'),
        s.ip_address ?? '—', s.street_name ?? '—', s.community_name ?? '—',
        s.local_government ?? '—', s.state_name ?? '—', s.country ?? '—',
        s.continent ?? '—', s.browser ?? '—', s.is_active ? 'Yes' : 'No',
      ]),
      styles: { fontSize: 6 },
    });
    doc.save('session-logs.pdf');
    toast.success('PDF exported');
  };


  const exportActivityPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16); doc.text('Activity Logs', 14, 18);
    autoTable(doc, {
      startY: 25,
      head: [['Time', 'Action', 'Module', 'Description', 'IP']],
      body: activityLogs.map(l => [
        format(new Date(l.created_at), 'MMM dd HH:mm'), l.action_type, l.module, l.description?.slice(0, 60), l.ip_address ?? '—',
      ]),
      styles: { fontSize: 7 },
    });
    doc.save('activity-logs.pdf');
    toast.success('PDF exported');
  };


  const formatLocation = (s: any) => {
    const parts = [s.street_name, s.community_name, s.local_government, s.state_name, s.country, s.continent].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : '—';
  };

  const formatLocationShort = (s: any) => {
    const parts = [s.city || s.community_name, s.state_name, s.country].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : '—';
  };

  return (
    <>
      <Seo title="Security | Super Admin" path="/super-admin/security" noindex />
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-3">
          {loading ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />) : (
            <>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Total Sessions</CardDescription><CardTitle className="text-3xl">{sessions.length}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Active Sessions</CardDescription><CardTitle className="text-3xl text-primary">{activeSessions}</CardTitle></CardHeader></Card>
              <Card className="border-border bg-card"><CardHeader className="pb-2"><CardDescription>Activity Logs</CardDescription><CardTitle className="text-3xl">{activityLogs.length}</CardTitle></CardHeader></Card>
            </>
          )}
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search sessions or logs..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Button variant="ghost" size="icon" onClick={fetchAll}><RefreshCw className="h-4 w-4" /></Button>
        </div>

        <Tabs defaultValue="sessions">
          <TabsList>
            <TabsTrigger value="sessions"><Monitor className="mr-1 h-3.5 w-3.5" /> Sessions</TabsTrigger>
            <TabsTrigger value="activity"><Activity className="mr-1 h-3.5 w-3.5" /> Activity Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="sessions" className="mt-4 space-y-3">
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={exportSessionsPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
            </div>
            {loading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div> : (() => {
              const totalSessPages = Math.max(1, Math.ceil(filteredSessions.length / SEC_PAGE_SIZE));
              const safeSessPage = Math.min(sessPage, totalSessPages - 1);
              const sessItems = filteredSessions.slice(safeSessPage * SEC_PAGE_SIZE, (safeSessPage + 1) * SEC_PAGE_SIZE);
              return (
                <>
                  <div className="space-y-2">
                    {sessItems.map(s => (
                      <button key={s.id} onClick={() => setSelectedSession(s)}
                        className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                        style={{ touchAction: 'manipulation' }}>
                        <div className={cn('h-2.5 w-2.5 rounded-full shrink-0', s.is_active ? 'bg-primary' : 'bg-muted-foreground/30')} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">{s.browser ?? 'Unknown'} · {s.os ?? 'Unknown'}</span>
                            <Badge variant="outline" className="text-[10px]">{s.device_type ?? 'desktop'}</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">
                            <MapPin className="inline h-3 w-3 mr-0.5" />
                            {formatLocationShort(s)} · {s.ip_address ?? '—'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs text-muted-foreground">{format(new Date(s.login_at), 'MMM dd, HH:mm')}</p>
                          {s.logout_at && <p className="text-[10px] text-muted-foreground">Out: {format(new Date(s.logout_at), 'HH:mm')}</p>}
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      </button>
                    ))}
                  </div>
                  {totalSessPages > 1 && <TablePagination page={safeSessPage} totalPages={totalSessPages} totalItems={filteredSessions.length} startIndex={safeSessPage * SEC_PAGE_SIZE} endIndex={Math.min((safeSessPage + 1) * SEC_PAGE_SIZE, filteredSessions.length)} onPage={setSessPage} hasNext={safeSessPage < totalSessPages - 1} hasPrev={safeSessPage > 0} />}
                </>
              );
            })()}
          </TabsContent>

          <TabsContent value="activity" className="mt-4 space-y-3">
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={exportActivityPDF}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
            </div>
            {loading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div> : (() => {
              const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / SEC_PAGE_SIZE));
              const safeLogPage = Math.min(logPage, totalLogPages - 1);
              const logItems = filteredLogs.slice(safeLogPage * SEC_PAGE_SIZE, (safeLogPage + 1) * SEC_PAGE_SIZE);
              return (
                <>
                  <div className="space-y-2">
                    {logItems.map(l => (
                      <button key={l.id} onClick={() => setSelectedLog(l)}
                        className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                        style={{ touchAction: 'manipulation' }}>
                        <Badge className={cn('text-[10px] px-1.5 py-0.5 font-mono shrink-0', ACTION_COLORS[l.action_type] || ACTION_COLORS.LOGIN)}>{l.action_type}</Badge>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm truncate">{l.description}</p>
                          <p className="text-[10px] text-muted-foreground">{l.module} · {l.ip_address ?? '—'}</p>
                        </div>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">{format(new Date(l.created_at), 'MMM dd, HH:mm')}</span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      </button>
                    ))}
                  </div>
                  {totalLogPages > 1 && <TablePagination page={safeLogPage} totalPages={totalLogPages} totalItems={filteredLogs.length} startIndex={safeLogPage * SEC_PAGE_SIZE} endIndex={Math.min((safeLogPage + 1) * SEC_PAGE_SIZE, filteredLogs.length)} onPage={setLogPage} hasNext={safeLogPage < totalLogPages - 1} hasPrev={safeLogPage > 0} />}
                </>
              );
            })()}
          </TabsContent>
        </Tabs>

        {/* Session Detail Sheet - Full Location */}
        <Sheet open={!!selectedSession} onOpenChange={open => !open && setSelectedSession(null)}>
          <SheetContent className="w-full sm:max-w-md overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Session Details</SheetTitle>
              <SheetDescription>{selectedSession?.browser} on {selectedSession?.os}</SheetDescription>
            </SheetHeader>
            {selectedSession && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-muted-foreground text-xs">Status</p><Badge variant={selectedSession.is_active ? 'default' : 'secondary'}>{selectedSession.is_active ? 'Active' : 'Ended'}</Badge></div>
                  <div><p className="text-muted-foreground text-xs">Device</p><p>{selectedSession.device_type}</p></div>
                  <div><p className="text-muted-foreground text-xs">IP Address</p><p className="font-mono text-xs">{selectedSession.ip_address ?? '—'}</p></div>
                  <div><p className="text-muted-foreground text-xs">Login</p><p className="text-xs">{format(new Date(selectedSession.login_at), 'PPpp')}</p></div>
                  <div><p className="text-muted-foreground text-xs">Logout</p><p className="text-xs">{selectedSession.logout_at ? format(new Date(selectedSession.logout_at), 'PPpp') : '—'}</p></div>
                </div>

                <Separator />

                <div className="space-y-3">
                  <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> Full Location Details</p>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-muted-foreground text-xs">Street / District</p><p className="text-xs">{selectedSession.street_name ?? '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Community / City</p><p className="text-xs">{selectedSession.community_name || selectedSession.city || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Local Government</p><p className="text-xs">{selectedSession.local_government ?? '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">State / Region</p><p className="text-xs">{selectedSession.state_name || selectedSession.region || '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Country</p><p className="text-xs">{selectedSession.country ?? '—'}</p></div>
                    <div><p className="text-muted-foreground text-xs">Continent</p><p className="text-xs">{selectedSession.continent ?? '—'}</p></div>
                  </div>
                </div>

                {selectedSession.latitude && (
                  <>
                    <Separator />
                    <div className="text-sm">
                      <p className="text-muted-foreground text-xs">Coordinates</p>
                      <p className="font-mono text-xs">{selectedSession.latitude}, {selectedSession.longitude}</p>
                    </div>
                  </>
                )}
                <Separator />
                <div className="text-sm">
                  <p className="text-muted-foreground text-xs">User Agent</p>
                  <p className="text-xs text-muted-foreground break-all">{selectedSession.user_agent}</p>
                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>

        {/* Activity Log Detail */}
        <Sheet open={!!selectedLog} onOpenChange={open => !open && setSelectedLog(null)}>
          <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Activity Detail</SheetTitle>
              <SheetDescription>{selectedLog?.action_type} · {selectedLog?.module}</SheetDescription>
            </SheetHeader>
            {selectedLog && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-muted-foreground text-xs">Action</p><Badge className={cn('text-xs', ACTION_COLORS[selectedLog.action_type])}>{selectedLog.action_type}</Badge></div>
                  <div><p className="text-muted-foreground text-xs">Module</p><p>{selectedLog.module}</p></div>
                  <div className="col-span-2"><p className="text-muted-foreground text-xs">Description</p><p>{selectedLog.description}</p></div>
                  <div><p className="text-muted-foreground text-xs">IP</p><p className="font-mono text-xs">{selectedLog.ip_address ?? '—'}</p></div>
                  <div><p className="text-muted-foreground text-xs">Time</p><p className="text-xs">{format(new Date(selectedLog.created_at), 'PPpp')}</p></div>
                </div>
                {selectedLog.device_info && (
                  <>
                    <Separator />
                    <div className="text-sm">
                      <p className="text-muted-foreground text-xs mb-1">Device Info</p>
                      <pre className="rounded-lg border border-border bg-muted/30 p-3 text-xs overflow-x-auto">{JSON.stringify(selectedLog.device_info, null, 2)}</pre>
                    </div>
                  </>
                )}
                {selectedLog.before_state && (
                  <>
                    <Separator />
                    <div className="text-sm">
                      <p className="text-muted-foreground text-xs mb-1">Before State</p>
                      <pre className="rounded-lg border border-border bg-muted/30 p-3 text-xs overflow-x-auto max-h-48">{JSON.stringify(selectedLog.before_state, null, 2)}</pre>
                    </div>
                  </>
                )}
                {selectedLog.after_state && (
                  <div className="text-sm">
                    <p className="text-muted-foreground text-xs mb-1">After State</p>
                    <pre className="rounded-lg border border-border bg-muted/30 p-3 text-xs overflow-x-auto max-h-48">{JSON.stringify(selectedLog.after_state, null, 2)}</pre>
                  </div>
                )}
              </div>
            )}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
