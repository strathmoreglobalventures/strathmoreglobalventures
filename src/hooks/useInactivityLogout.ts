import { useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes strictly
const WARNING_BEFORE_LOGOUT_MS = 30 * 1000;  // Warn 30 seconds before logout
const LAST_ACTIVITY_KEY = 'sgv_last_activity_at';
const LOGOUT_BROADCAST_KEY = 'sgv_force_logout_broadcast';
const WARNING_TOAST_ID = 'sgv-idle-warning';

const ACTIVITY_EVENTS: (keyof DocumentEventMap)[] = [
  'mousedown',
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'wheel',
  'pointerdown',
];

const readLastActivity = (): number => {
  try {
    const v = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || '0');
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
};

const writeLastActivity = (timestamp: number) => {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(timestamp));
  } catch {
    /* storage unavailable — fall through */
  }
};

const clearLastActivity = () => {
  try {
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {}
};

/**
 * Universal Inactivity Logout Hook
 * Strictly enforces 3-minute inactivity termination across Admin, Super Admin, and Customer.
 */
export const useInactivityLogout = () => {
  const { user, userRole, session, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isLoggingOutRef = useRef(false);
  const warningShownRef = useRef(false);
  const lastRecordedEventRef = useRef<number>(0);

  // Check if session is active (either real Supabase user OR dev mode customer)
  const isDevMode = (() => {
    try {
      return sessionStorage.getItem('dev_mode') === 'true';
    } catch {
      return false;
    }
  })();

  const isAuthenticated = Boolean(user || isDevMode);

  // Determine current role fallback
  const getEffectiveRole = useCallback((): string => {
    if (userRole) return userRole;
    try {
      const cached = localStorage.getItem('sgv_last_role');
      if (cached) return cached;
    } catch {}
    if (location.pathname.startsWith('/super-admin')) return 'super_admin';
    if (location.pathname.startsWith('/admin')) return 'admin';
    return 'customer';
  }, [userRole, location.pathname]);

  const performLogout = useCallback(async (reason: string) => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;

    try {
      // Broadcast to other tabs
      try {
        localStorage.setItem(LOGOUT_BROADCAST_KEY, String(Date.now()));
      } catch {}

      // Clear local states
      sessionStorage.removeItem('dev_mode');
      sessionStorage.removeItem('dev_mode_customer_id');
      try {
        localStorage.removeItem('strathmore_session_id');
      } catch {}
      try {
        localStorage.removeItem('sgv_last_role');
      } catch {}
      clearLastActivity();

      try {
        toast.dismiss(WARNING_TOAST_ID);
      } catch {}

      const role = getEffectiveRole();

      await signOut();

      const targetPath =
        role === 'super_admin'
          ? '/super-admin'
          : role === 'admin'
          ? '/admin'
          : '/customer-auth';

      navigate(targetPath, { replace: true });
      toast.info(reason, { duration: 5000 });
    } catch (error) {
      console.warn('[Inactivity] Logout error:', error);
      const role = getEffectiveRole();
      const targetPath =
        role === 'super_admin'
          ? '/super-admin'
          : role === 'admin'
          ? '/admin'
          : '/customer-auth';
      navigate(targetPath, { replace: true });
    } finally {
      isLoggingOutRef.current = false;
      warningShownRef.current = false;
    }
  }, [signOut, navigate, getEffectiveRole]);

  // Handle checking inactivity state
  const checkInactivityState = useCallback(() => {
    if (!isAuthenticated || isLoggingOutRef.current) return;

    const now = Date.now();

    // 1. Check JWT expiration if available
    const expiresAt = session?.expires_at;
    if (expiresAt && now / 1000 >= expiresAt) {
      performLogout('Your session expired. Please sign in again.');
      return;
    }

    // 2. Check idle elapsed time
    const last = readLastActivity();
    if (last === 0) {
      writeLastActivity(now);
      return;
    }

    const elapsed = now - last;

    if (elapsed >= INACTIVITY_TIMEOUT_MS) {
      performLogout('You were signed out due to 3 minutes of inactivity.');
      return;
    }

    // 3. Warning threshold (2.5 minutes)
    if (elapsed >= INACTIVITY_TIMEOUT_MS - WARNING_BEFORE_LOGOUT_MS) {
      if (!warningShownRef.current) {
        warningShownRef.current = true;
        const remainingSeconds = Math.max(1, Math.round((INACTIVITY_TIMEOUT_MS - elapsed) / 1000));
        toast.warning(`You will be signed out in ${remainingSeconds} seconds due to inactivity.`, {
          id: WARNING_TOAST_ID,
          duration: WARNING_BEFORE_LOGOUT_MS,
        });
      }
    } else {
      if (warningShownRef.current) {
        warningShownRef.current = false;
        try {
          toast.dismiss(WARNING_TOAST_ID);
        } catch {}
      }
    }
  }, [isAuthenticated, session?.expires_at, performLogout]);

  // Register user activity with throttling & anti-stomping guard
  const recordActivity = useCallback(() => {
    if (!isAuthenticated || isLoggingOutRef.current) return;

    const now = Date.now();

    // Anti-stomping: check if the session is ALREADY expired before touching the timestamp
    const last = readLastActivity();
    if (last > 0 && now - last >= INACTIVITY_TIMEOUT_MS) {
      performLogout('You were signed out due to 3 minutes of inactivity.');
      return;
    }

    // Throttle writes to once every 1.5 seconds
    if (now - lastRecordedEventRef.current < 1500) {
      return;
    }

    lastRecordedEventRef.current = now;
    writeLastActivity(now);

    if (warningShownRef.current) {
      warningShownRef.current = false;
      try {
        toast.dismiss(WARNING_TOAST_ID);
      } catch {}
    }
  }, [isAuthenticated, performLogout]);

  // 1. Heartbeat interval: checks every 2 seconds
  useEffect(() => {
    if (!isAuthenticated) {
      clearLastActivity();
      return;
    }

    // Initialize timestamp if missing
    if (readLastActivity() === 0) {
      writeLastActivity(Date.now());
    }

    checkInactivityState();

    const intervalId = window.setInterval(checkInactivityState, 2000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isAuthenticated, checkInactivityState]);

  // 2. Event listeners for user interaction
  useEffect(() => {
    if (!isAuthenticated) return;

    const handleEvent = () => recordActivity();

    ACTIVITY_EVENTS.forEach((event) => {
      document.addEventListener(event, handleEvent, { passive: true, capture: true });
    });

    return () => {
      ACTIVITY_EVENTS.forEach((event) => {
        document.removeEventListener(event, handleEvent, { capture: true });
      });
    };
  }, [isAuthenticated, recordActivity]);

  // 3. Tab visibility, page restore, focus
  useEffect(() => {
    if (!isAuthenticated) return;

    const handleSync = () => {
      checkInactivityState();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkInactivityState();
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted || document.visibilityState === 'visible') {
        checkInactivityState();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleSync);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleSync);
    };
  }, [isAuthenticated, checkInactivityState]);

  // 4. Cross-tab synchronization
  useEffect(() => {
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === LOGOUT_BROADCAST_KEY && e.newValue) {
        if (!isLoggingOutRef.current) {
          isLoggingOutRef.current = true;
          try {
            toast.dismiss(WARNING_TOAST_ID);
          } catch {}
          const role = getEffectiveRole();
          const target =
            role === 'super_admin'
              ? '/super-admin'
              : role === 'admin'
              ? '/admin'
              : '/customer-auth';
          navigate(target, { replace: true });
          toast.info('You were signed out due to inactivity in another window.');
          isLoggingOutRef.current = false;
        }
      }
    };

    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [getEffectiveRole, navigate]);
};

/**
 * InactivityWatcher Component
 * Mount once inside App.tsx to automatically monitor inactivity across all routes.
 */
export const InactivityWatcher: React.FC = () => {
  useInactivityLogout();
  return null;
};

export default useInactivityLogout;
