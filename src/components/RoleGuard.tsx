import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import PageLoader from '@/components/PageLoader';

type Role = 'super_admin' | 'admin' | 'customer';

interface RoleGuardProps {
  /** Roles permitted to view this route. */
  allow: Role[];
  /** Where to send unauthenticated users. */
  authRedirect?: string;
  /** Where to send authenticated users whose role isn't in `allow`. */
  forbiddenRedirect?: string;
  /** Allow dev-mode bypass (e.g. customer dashboard accessed via super_admin "view-as"). */
  allowDevMode?: boolean;
  children: React.ReactNode;
}

/**
 * Centralised role-based route guard.
 *
 * - Reads the cached role hint from localStorage to avoid a blank flash
 *   while the live auth session is rehydrating.
 * - Redirects unauthenticated users to the auth page.
 * - Redirects authenticated users with the wrong role to the safe portal
 *   for their role (NEVER silently auto-elevates).
 */
const RoleGuard = ({
  allow,
  authRedirect = '/customer-auth',
  forbiddenRedirect,
  allowDevMode = false,
  children,
}: RoleGuardProps) => {
  const navigate = useNavigate();
  const { user, userRole, loading } = useAuth();

  const isDevMode = useMemo(() => {
    if (!allowDevMode) return false;
    try { return sessionStorage.getItem('dev_mode') === 'true'; } catch { return false; }
  }, [allowDevMode]);

  const cachedRole = useMemo<Role | null>(() => {
    try {
      const v = localStorage.getItem('sgv_last_role');
      return v === 'super_admin' || v === 'admin' || v === 'customer' ? v : null;
    } catch { return null; }
  }, []);

  useEffect(() => {
    if (isDevMode) return;
    if (loading) return;

    if (!user) {
      navigate(authRedirect, { replace: true });
      return;
    }

    // Wait until the role is resolved before deciding.
    if (userRole === null) return;

    if (!allow.includes(userRole)) {
      const fallback = forbiddenRedirect ?? (
        userRole === 'super_admin'
          ? '/super-admin'
          : userRole === 'admin'
            ? '/admin'
            : '/customer-dashboard'
      );
      navigate(fallback, { replace: true });
    }
  }, [allow, authRedirect, forbiddenRedirect, isDevMode, loading, navigate, user, userRole]);

  // Render a loader only when we cannot confidently show children yet.
  // If the cached role is permitted, render immediately to eliminate the
  // post-refresh blank flash; the effect above will still correct the
  // route if the verified role disagrees.
  const optimisticAllowed =
    isDevMode || (cachedRole !== null && allow.includes(cachedRole));

  if (!optimisticAllowed && (loading || !user || userRole === null)) {
    return <PageLoader />;
  }

  // Verified — render children. (If the verified role mismatches, the effect
  // will redirect away on the next tick.)
  if (!isDevMode && userRole !== null && !allow.includes(userRole)) {
    return <PageLoader />;
  }

  return <>{children}</>;
};

export default RoleGuard;
