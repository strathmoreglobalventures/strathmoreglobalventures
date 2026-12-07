import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, Menu } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const routeTitles: Record<string, string> = {
  '/super-admin': 'Overview',
  '/super-admin/customers': 'Customers',
  '/super-admin/estates': 'Estates & Streets',
  '/super-admin/revenue': 'Revenue & Financials',
  '/super-admin/debtors': 'Debtors',
  '/super-admin/creditors': 'Creditors',
  '/super-admin/debt-analytics': 'Debt & Arrears',
  '/super-admin/payment-analytics': 'Payment Analytics',
  '/super-admin/bills': 'Bill Management',
  '/super-admin/notifications': 'Notifications',
  '/super-admin/security': 'Security',
  '/super-admin/messages': 'Messages',
};

const SuperAdminHeader = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isMobile } = useSidebar();
  const [clock, setClock] = useState(new Date());
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false)
      .then(({ count }) => setUnread(count ?? 0));

    const channel = supabase
      .channel('sa-header-notif')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_notifications' }, () => {
        supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false)
          .then(({ count }) => setUnread(count ?? 0));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const title = routeTitles[pathname] ?? 'Super Admin';

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-border bg-card/90 backdrop-blur-sm px-3 md:px-4">
      <SidebarTrigger className="shrink-0 h-10 w-10 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-border bg-muted/50 hover:bg-accent text-foreground" style={{ touchAction: 'manipulation' }} />
      <h1 className="text-sm font-semibold text-foreground truncate flex-1">{title}</h1>
      <div className="flex items-center gap-2">
        <time className="hidden sm:block text-[10px] text-muted-foreground tabular-nums">
          {clock.toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}
        </time>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8"
          onClick={() => navigate('/super-admin/notifications')}
          style={{ touchAction: 'manipulation' }}
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <Badge variant="destructive" className="absolute -top-1 -right-1 h-4 min-w-4 px-1 text-[9px]">
              {unread}
            </Badge>
          )}
        </Button>
      </div>
    </header>
  );
};

export default SuperAdminHeader;
