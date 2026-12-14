import { lazy, Suspense, useEffect, useState, memo } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { SuperAdminProvider } from "@/contexts/SuperAdminContext";
import RouteProgressBar from "@/components/RouteProgressBar";
import PageLoader from "@/components/PageLoader";
import { InactivityWatcher } from "@/hooks/useInactivityLogout";
import Index from "./pages/Index";

// Lazy-load TooltipProvider
const TooltipProvider = lazy(() =>
  import("@/components/ui/tooltip").then(m => ({ default: m.TooltipProvider }))
);

// Lazy-load toast providers
const LazyToasters = lazy(() =>
  import("@/components/LazyToasters").then(m => ({ default: m.default }))
);

const CustomerAuth = lazy(() => import("./pages/CustomerAuth"));
const DeveloperGate = lazy(() => import("./pages/DeveloperGate"));
const CustomerDashboard = lazy(() => import("./pages/CustomerDashboard"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminGate = lazy(() => import("./components/AdminGate"));
const SuperAdminGate = lazy(() => import("./components/SuperAdminGate"));
const RoleGuard = lazy(() => import("./components/RoleGuard"));
const SuperAdminLayout = lazy(() => import("./layouts/SuperAdminLayout"));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminCustomers = lazy(() => import("./pages/admin/AdminCustomers"));
const AdminEstates = lazy(() => import("./pages/admin/AdminEstates"));
const AdminRevenue = lazy(() => import("./pages/admin/AdminRevenue"));
const AdminDebtors = lazy(() => import("./pages/admin/AdminDebtors"));
const AdminCreditors = lazy(() => import("./pages/admin/AdminCreditors"));
const AdminDebtAnalytics = lazy(() => import("./pages/admin/AdminDebtAnalytics"));
const AdminPaymentAnalytics = lazy(() => import("./pages/admin/AdminPaymentAnalytics"));
const AdminBills = lazy(() => import("./pages/admin/AdminBills"));
const AdminNotifications = lazy(() => import("./pages/admin/AdminNotifications"));
const AdminSecurity = lazy(() => import("./pages/admin/AdminSecurity"));
const AdminBackup = lazy(() => import("./pages/admin/AdminBackup"));

const CustomerBills = lazy(() => import("./pages/CustomerBills"));
const DevModeLogin = lazy(() => import("./pages/DevModeLogin"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const NotFound = lazy(() => import("./pages/NotFound"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const VerifyCustomer = lazy(() => import("./pages/VerifyCustomer"));
const VerifyReceipt = lazy(() => import("./pages/VerifyReceipt"));

const afterLoadIdle = (cb: () => void, delay = 0) => {
  const idle = typeof requestIdleCallback !== 'undefined'
    ? requestIdleCallback
    : (fn: () => void) => setTimeout(fn, 200);
  const start = () => setTimeout(() => idle(cb), delay);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
};

const prefetchRoutes = () => {
  afterLoadIdle(() => { import("./pages/CustomerAuth"); }, 1200);
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 15,
      gcTime: 1000 * 60 * 15,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

const RoutePrefetcher = memo(() => {
  const location = useLocation();
  useEffect(() => {
    if (location.pathname === '/') {
      prefetchRoutes();
    } else if (location.pathname === '/customer-auth') {
      afterLoadIdle(() => {
        import("./pages/CustomerDashboard");
        import("./pages/AdminDashboard");
      }, 600);
    }
  }, [location.pathname]);
  return null;
});
RoutePrefetcher.displayName = 'RoutePrefetcher';

const AppRoutes = () => (
  <>
    <RouteProgressBar />
    <RoutePrefetcher />
    <InactivityWatcher />
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/customer-auth" element={<CustomerAuth />} />
        <Route path="/developergate" element={<DeveloperGate />} />
        <Route path="/admin-auth" element={<Navigate to="/admin" replace />} />
        <Route
          path="/customer-dashboard"
          element={
            <RoleGuard allow={["customer"]} allowDevMode>
              <CustomerDashboard />
            </RoleGuard>
          }
        />
        <Route
          path="/admin"
          element={
            <AdminGate>
              <AdminDashboard />
            </AdminGate>
          }
        />
        <Route
          path="/super-admin"
          element={
            <SuperAdminGate>
              <SuperAdminLayout />
            </SuperAdminGate>
          }
        >
          <Route index element={<AdminOverview />} />
          <Route path="customers" element={<AdminCustomers />} />
          <Route path="estates" element={<AdminEstates />} />
          <Route path="revenue" element={<AdminRevenue />} />
          <Route path="debtors" element={<AdminDebtors />} />
          <Route path="creditors" element={<AdminCreditors />} />
          <Route path="debt-analytics" element={<AdminDebtAnalytics />} />
          <Route path="payment-analytics" element={<AdminPaymentAnalytics />} />
          <Route path="bills" element={<AdminBills />} />
          <Route path="notifications" element={<AdminNotifications />} />
          <Route path="security" element={<AdminSecurity />} />
          <Route path="backup" element={<AdminBackup />} />
        </Route>
        {/* Legacy routes — permanent redirects to the dedicated portals */}
        <Route path="/admin-dashboard" element={<Navigate to="/admin" replace />} />
        <Route path="/super-admin-dashboard" element={<Navigate to="/super-admin" replace />} />
        <Route path="/admin/customers" element={<Navigate to="/super-admin/customers" replace />} />
        <Route path="/admin/estates" element={<Navigate to="/super-admin/estates" replace />} />
        <Route path="/admin/revenue" element={<Navigate to="/super-admin/revenue" replace />} />
        <Route path="/admin/debtors" element={<Navigate to="/super-admin/debtors" replace />} />
        <Route path="/admin/creditors" element={<Navigate to="/super-admin/creditors" replace />} />
        <Route path="/admin/debt-analytics" element={<Navigate to="/super-admin/debt-analytics" replace />} />
        <Route path="/admin/payment-analytics" element={<Navigate to="/super-admin/payment-analytics" replace />} />
        <Route path="/admin/bills" element={<Navigate to="/super-admin/bills" replace />} />
        <Route path="/admin/notifications" element={<Navigate to="/super-admin/notifications" replace />} />
        <Route path="/admin/security" element={<Navigate to="/super-admin/security" replace />} />
        <Route path="/admin/backup" element={<Navigate to="/super-admin/backup" replace />} />
        <Route path="/customer-bills" element={<CustomerBills />} />
        <Route path="/dev-login" element={<DevModeLogin />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/verify/:uniqueId" element={<VerifyCustomer />} />
        <Route path="/verify-receipt" element={<VerifyReceipt />} />
        <Route path="/verify-receipt/:token" element={<VerifyReceipt />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  </>
);

const useAfterLoadIdle = (delay = 0) => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const schedule = () => {
      const idle = typeof requestIdleCallback !== 'undefined'
        ? requestIdleCallback
        : (cb: () => void) => setTimeout(cb, 200);
      idle(() => { if (!cancelled) setReady(true); });
    };
    const start = () => setTimeout(schedule, delay);
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => { cancelled = true; window.removeEventListener('load', start); };
  }, [delay]);
  return ready;
};

const LazyTooltipProvider = ({ children }: { children: React.ReactNode }) => {
  const ready = useAfterLoadIdle(200);
  if (!ready) return <>{children}</>;
  return (
    <Suspense fallback={<>{children}</>}>
      <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
    </Suspense>
  );
};

const DeferredToasters = memo(() => {
  const show = useAfterLoadIdle(400);
  if (!show) return null;
  return (
    <Suspense fallback={null}>
      <LazyToasters />
    </Suspense>
  );
});
DeferredToasters.displayName = 'DeferredToasters';

const InstallPrompt = lazy(() => import("@/components/InstallPrompt"));
const DeferredInstallPrompt = memo(() => {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 1500);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <Suspense fallback={null}>
      <InstallPrompt />
    </Suspense>
  );
});
DeferredInstallPrompt.displayName = 'DeferredInstallPrompt';

const App = () => (
  <QueryClientProvider client={queryClient}>
    <DeferredToasters />
    <DeferredInstallPrompt />
    <LazyTooltipProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <SuperAdminProvider>
            <AppRoutes />
          </SuperAdminProvider>
        </AuthProvider>
      </BrowserRouter>
    </LazyTooltipProvider>
  </QueryClientProvider>
);

export default App;
