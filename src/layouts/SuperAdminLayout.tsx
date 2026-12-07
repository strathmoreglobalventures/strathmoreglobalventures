import { Outlet } from 'react-router-dom';
import { SidebarProvider } from '@/components/ui/sidebar';
import SuperAdminSidebar from '@/components/super-admin/SuperAdminSidebar';
import SuperAdminHeader from '@/components/super-admin/SuperAdminHeader';
import { useInactivityLogout } from '@/hooks/useInactivityLogout';

const SuperAdminLayout = () => {
  // Idle-logout for every super-admin route (sidebar, overview, customers, etc.)
  useInactivityLogout();
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full dark bg-background">
        <SuperAdminSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <SuperAdminHeader />
          <main className="flex-1 overflow-auto p-3 md:p-5 lg:p-6">
            <Outlet />
          </main>
          <footer className="border-t border-border/50 py-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <span>Built with</span>
              <svg className="w-3.5 h-3.5 text-rose-500 drop-shadow-sm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
              <span>by</span>
              <a href="https://silicontech.online" target="_blank" rel="noopener noreferrer" className="font-semibold bg-gradient-to-r from-primary to-emerald-600 bg-clip-text text-transparent hover:opacity-80 transition-opacity">Silicon Tech Solutions Limited</a>
            </div>
          </footer>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default SuperAdminLayout;
