import { useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes
const WARNING_BEFORE_LOGOUT_MS = 30 * 1000;  // warn 30s before
const LAST_ACTIVITY_KEY = 'sgv_last_activity_at';
const WARNING_TOAST_ID = 'sgv-idle-warning';

const ACTIVITY_EVENTS: (keyof DocumentEventMap)[] = [
  'mousedown',
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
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
    /* storage unavailable — fall through */
  }
};

const clearLastActivity = () => {
  try { localStorage.removeItem(LAST_ACTIVITY_KEY); } catch {}
};

export const useInactivityLogout = () => {
  const { user, userRole, session, signOut } = useAuth();
  const navigate = useNavigate();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoggingOut = useRef(false);

  const clearTimers = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    if (warningTimerRef.current) { clearTimeout(warningTimerRef.current); warningTimerRef.current = null; }
  };

  const performLogout = useCallback(async (reason: string) => {
    if (isLoggingOut.current || !user) return;
    isLoggingOut.current = true;

    try {
      // Clear any dev mode session
      sessionStorage.removeItem('dev_mode');
      sessionStorage.removeItem('dev_mode_customer_id');
      clearLastActivity();
      clearTimers();
      try { toast.dismiss(WARNING_TOAST_ID); } catch { /* noop */ }

      await signOut();

      navigate(userRole === 'super_admin' ? '/super-admin' : userRole === 'admin' ? '/admin' : '/customer-auth', { replace: true });
      toast.info(reason);
    } catch (error) {
      console.warn('[Inactivity] Logout error:', error);
      navigate(userRole === 'super_admin' ? '/super-admin' : userRole === 'admin' ? '/admin' : '/customer-auth', { replace: true });
    } finally {
      isLoggingOut.current = false;
    }
  }, [user, userRole, signOut, navigate]);

  const resetTimer = useCallback(() => {
    if (!user) return;
    writeLastActivity();
    clearTimers();
    try { toast.dismiss(WARNING_TOAST_ID); } catch { /* noop */ }

    // Pre-logout warning, 30s before forced logout
    warningTimerRef.current = setTimeout(() => {
      toast.warning('You will be signed out in 30 seconds due to inactivity', {
        id: WARNING_TOAST_ID,
        duration: WARNING_BEFORE_LOGOUT_MS,
      });
    }, INACTIVITY_TIMEOUT_MS - WARNING_BEFORE_LOGOUT_MS);

    timerRef.current = setTimeout(() => {
      performLogout('You were signed out due to inactivity');
    }, INACTIVITY_TIMEOUT_MS);
  }, [user, performLogout]);

  // Handle visibility change AND page-show (covers OS suspend / tab restore /
  // bfcache restore where setTimeout never fires while the tab is frozen).
  useEffect(() => {
    if (!user) return;

    const checkStaleSession = () => {
      // 1) JWT expired during sleep — force re-login
      const expiresAt = session?.expires_at; // seconds since epoch
      if (expiresAt && Date.now() / 1000 >= expiresAt) {
        performLogout('Your session expired. Please sign in again.');
        return true;
      }

      // 2) Last recorded activity older than the inactivity window — force logout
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
      // Restored from bfcache — timers are paused, must re-validate
      if (e.persisted || document.visibilityState === 'visible') {
        if (!checkStaleSession()) resetTimer();
      }
    };

    const handleFocus = () => {
      if (!checkStaleSession()) resetTimer();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, session?.expires_at, performLogout, resetTimer]);

  // Handle user activity events
  useEffect(() => {
    if (!user) {
      clearLastActivity();
      return;
    }

    resetTimer();

    const handler = () => resetTimer();
    ACTIVITY_EVENTS.forEach((event) => {
      document.addEventListener(event, handler, { passive: true });
    });

    return () => {
      clearTimers();
      try { toast.dismiss(WARNING_TOAST_ID); } catch { /* noop */ }
      ACTIVITY_EVENTS.forEach((event) => {
        document.removeEventListener(event, handler);
      });
    };
  }, [user, resetTimer]);
};
