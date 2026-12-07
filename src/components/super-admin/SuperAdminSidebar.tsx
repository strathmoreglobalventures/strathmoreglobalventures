import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, Building2, TrendingUp, AlertCircle,
  CheckCircle, BarChart2, PieChart, FileText, Bell, Shield,
  LogOut, KeyRound, DatabaseBackup,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { endAdminSession, logSuperAdminActivity } from '@/lib/superAdminSession';
import { NavLink } from '@/components/NavLink';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarGroup, SidebarGroupContent, useSidebar,
} from '@/components/ui/sidebar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const navItems = [
  { title: 'Overview', url: '/super-admin', icon: LayoutDashboard, end: true },
  { title: 'Customers', url: '/super-admin/customers', icon: Users },
  { title: 'Estates & Streets', url: '/super-admin/estates', icon: Building2 },
  { title: 'Revenue', url: '/super-admin/revenue', icon: TrendingUp },
  { title: 'Debtors', url: '/super-admin/debtors', icon: AlertCircle },
  { title: 'Creditors', url: '/super-admin/creditors', icon: CheckCircle },
  { title: 'Debt & Arrears', url: '/super-admin/debt-analytics', icon: BarChart2 },
  { title: 'Payments', url: '/super-admin/payment-analytics', icon: PieChart },
  { title: 'Bills', url: '/super-admin/bills', icon: FileText },
  { title: 'Notifications', url: '/super-admin/notifications', icon: Bell, badgeKey: 'notifications' as const },
  { title: 'Security', url: '/super-admin/security', icon: Shield },
  { title: 'Backup', url: '/super-admin/backup', icon: DatabaseBackup },
];

const SuperAdminSidebar = () => {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed';
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [pwDialogOpen, setPwDialogOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  // Auto-close sidebar on mobile when route changes
  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [location.pathname, isMobile, setOpenMobile]);

  useEffect(() => {
    const fetchCounts = async () => {
      const notifRes = await supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false);
      setUnreadNotifications(notifRes.count ?? 0);
    };
    fetchCounts();
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('sa-notif-badge')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_notifications' }, () => {
        supabase.from('payment_notifications').select('id', { count: 'exact', head: true }).eq('is_read', false)
          .then(({ count }) => setUnreadNotifications(count ?? 0));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);


  const handleLogout = async () => {
    await logSuperAdminActivity({ action_type: 'LOGOUT', module: 'auth', description: 'Super Admin logged out' });
    await endAdminSession();
    await signOut();
    localStorage.removeItem('strathmore_session_id');
    navigate('/super-admin', { replace: true });
  };

  const handlePasswordChange = async () => {
    if (!newPassword || newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setChangingPw(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPw(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Password updated successfully');
      await logSuperAdminActivity({ action_type: 'PASSWORD_CHANGE', module: 'auth', description: 'Super Admin changed password' });
      setPwDialogOpen(false);
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  const getBadge = (key?: 'notifications') => {
    if (!key) return 0;
    return unreadNotifications;
  };

  return (
    <>
      <Sidebar collapsible="icon" className="border-r border-sidebar-border">
        <SidebarHeader className="p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold text-sm">
              SG
            </div>
            {!collapsed && (
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold text-sidebar-foreground">Strathmore</span>
                <span className="text-[10px] text-muted-foreground">Super Admin</span>
              </div>
            )}
          </div>
        </SidebarHeader>

        <SidebarContent className="px-2">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => {
                  const count = getBadge(item.badgeKey);
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton asChild>
                        <NavLink
                          to={item.url}
                          end={item.end}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
                          activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          {!collapsed && <span className="truncate">{item.title}</span>}
                          {!collapsed && count > 0 && (
                            <Badge variant="destructive" className="ml-auto h-5 min-w-5 px-1.5 text-[10px]">
                              {count}
                            </Badge>
                          )}
                          {collapsed && count > 0 && (
                            <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-destructive" />
                          )}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-3 border-t border-sidebar-border space-y-2">
          {/* Password Change */}
          <Button
            variant="ghost"
            size="sm"
            className={cn('w-full justify-start gap-2 text-muted-foreground hover:text-foreground', collapsed && 'justify-center px-0')}
            onClick={() => setPwDialogOpen(true)}
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="text-xs">Change Password</span>}
          </Button>

          <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">SA</AvatarFallback>
            </Avatar>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-sidebar-foreground truncate">Super Admin</p>
              </div>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </SidebarFooter>
      </Sidebar>

      {/* Password Change Dialog */}
      <Dialog open={pwDialogOpen} onOpenChange={setPwDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change Password</DialogTitle>
            <DialogDescription>Enter a new password for the Super Admin account.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="new-pw">New Password</Label>
              <Input id="new-pw" type="password" placeholder="••••••••" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-pw">Confirm Password</Label>
              <Input id="confirm-pw" type="password" placeholder="••••••••" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwDialogOpen(false)}>Cancel</Button>
            <Button onClick={handlePasswordChange} disabled={changingPw}>
              {changingPw ? 'Updating…' : 'Update Password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SuperAdminSidebar;
