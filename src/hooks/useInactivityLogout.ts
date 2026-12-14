import { useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // Strictly 3 minutes
const WARNING_BEFORE_LOGOUT_MS = 30 * 1000;  // Warn 30 seconds before timeout
const LAST_ACTIVITY_KEY = 'sgv_last_activity_at';
const LOGOUT_BROADCAST_KEY = 'sgv_inactivity_logout_broadcast';
const WARNING_TOAST_ID = 'sgv-idle-warning';

const ACTIVITY_EVENTS: (keyof WindowEventMap)[] = [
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

const writeLastActivity = () => {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
};

const clearLastActivity = () => {
  try {
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {
    /* noop */
  }
};

export const useInactivityLogout = () => {
  const { user, userRole, session, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isLoggingOut = useRef(false);
  const lastWriteTimeRef = useRef<number>(0);

  // Consider authenticated if Supabase user exists or dev_mode is active
  const isDevMode = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('dev_mode') === 'true';
  const isAuthenticated = Boolean(user || isDevMode);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  }, []);

  const resolveTargetRoute = useCallback((): string => {
    const pathname = location.pathname;
    const cachedRole = localStorage.getItem('sgv_last_role');

    if (userRole === 'super_admin' || cachedRole === 'super_admin' || pathname.startsWith('/super-admin')) {
      return '/super-admin';
    }
    if (userRole === 'admin' || cachedRole === 'admin' || pathname.startsWith('/admin')) {
      return '/admin';
    }
    return '/customer-auth';
  }, [location.pathname, userRole]);

  const performLogout = useCallback(
    async (reason: string) => {
      if (isLoggingOut.current) return;
      isLoggingOut.current = true;

      const targetRoute = resolveTargetRoute();

      try {
        // Broadcast to other open tabs so they sign out simultaneously
        try {
          localStorage.setItem(LOGOUT_BROADCAST_KEY, String(Date.now()));
        } catch {
          /* noop */
        }

        // Clean up dev mode & session storage
        sessionStorage.removeItem('dev_mode');
        sessionStorage.removeItem('dev_mode_customer_id');

        // Clean up local storage credentials and session caches
        clearLastActivity();
        localStorage.removeItem('sgv_last_role');
        localStorage.removeItem('strathmore_session_id');

        clearTimers();
        try {
          toast.dismiss(WARNING_TOAST_ID);
        } catch {
          /* noop */
        }

        await signOut();
        navigate(targetRoute, { replace: true });
        toast.info(reason);
      } catch (error) {
        console.warn('[Inactivity] Logout error:', error);
        navigate(targetRoute, { replace: true });
      } finally {
        isLoggingOut.current = false;
      }
    },
    [resolveTargetRoute, signOut, navigate, clearTimers]
  );

  const resetTimer = useCallback(() => {
    if (!isAuthenticated) return;

    writeLastActivity();
    lastWriteTimeRef.current = Date.now();

    // Clear active timeouts
    if (timerRef.current) clearTimeout(timerRef.current);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);

    try {
      toast.dismiss(WARNING_TOAST_ID);
    } catch {
      /* noop */
    }

    // Pre-logout warning 30 seconds before forced signout
    warningTimerRef.current = setTimeout(() => {
      toast.warning('You will be signed out in 30 seconds due to inactivity', {
        id: WARNING_TOAST_ID,
        duration: WARNING_BEFORE_LOGOUT_MS,
      });
    }, INACTIVITY_TIMEOUT_MS - WARNING_BEFORE_LOGOUT_MS);

    // Final forced logout at exactly 3 minutes
    timerRef.current = setTimeout(() => {
      performLogout('You were signed out due to inactivity');
    }, INACTIVITY_TIMEOUT_MS);
  }, [isAuthenticated, performLogout]);

  // Validate stale sessions across OS sleep, background tabs, and window focus
  useEffect(() => {
    if (!isAuthenticated) return;

    const checkStaleSession = (): boolean => {
      // 1) JWT expired during sleep
      const expiresAt = session?.expires_at;
      if (expiresAt && Date.now() / 1000 >= expiresAt) {
        performLogout('Your session expired. Please sign in again.');
        return true;
      }

      // 2) Last recorded activity older than 3 minutes
      const last = readLastActivity();
      if (last > 0 && Date.now() - last >= INACTIVITY_TIMEOUT_MS) {
        performLogout('You were signed out because the app was inactive');
        return true;
      }
      return false;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (!checkStaleSession()) resetTimer();
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted || document.visibilityState === 'visible') {
        if (!checkStaleSession()) resetTimer();
      }
    };

    const handleFocus = () => {
      if (!checkStaleSession()) resetTimer();
    };

    // Cross-tab synchronization via localStorage events
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LAST_ACTIVITY_KEY) {
        // Another tab had activity; refresh this tab's timer
        resetTimer();
      } else if (e.key === LOGOUT_BROADCAST_KEY) {
        // Another tab timed out; sign out here immediately
        performLogout('You were signed out due to inactivity in another tab');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('storage', handleStorage);

    // 10-second heartbeat check (catches idle state even if setTimeout is throttled)
    heartbeatRef.current = setInterval(() => {
      checkStaleSession();
    }, 10_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };
  }, [isAuthenticated, session?.expires_at, performLogout, resetTimer]);

  // Attach user activity listeners (throttled to 1.5s to prevent CPU thrash)
  useEffect(() => {
    if (!isAuthenticated) {
      clearLastActivity();
      clearTimers();
      return;
    }

    resetTimer();

    const throttledHandler = () => {
      const now = Date.now();
      if (now - lastWriteTimeRef.current >= 1500) {
        resetTimer();
      }
    };

    ACTIVITY_EVENTS.forEach((event) => {
      window.addEventListener(event, throttledHandler, { passive: true, capture: true });
    });

    return () => {
      clearTimers();
      try {
        toast.dismiss(WARNING_TOAST_ID);
      } catch {
        /* noop */
      }
      ACTIVITY_EVENTS.forEach((event) => {
        window.removeEventListener(event, throttledHandler, true);
      });
    };
  }, [isAuthenticated, resetTimer, clearTimers]);
};

/**
 * Global component that mounts useInactivityLogout inside AppRoutes.
 */
export const InactivityWatcher = () => {
  useInactivityLogout();
  return null;
};
