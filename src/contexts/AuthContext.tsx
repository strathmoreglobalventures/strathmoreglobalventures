import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';

// Lazy supabase client — keeps the ~190KB supabase vendor chunk OUT of the
// homepage critical path. Only loads when auth is actually needed.
type SupabaseClientType = typeof import('@/integrations/supabase/client')['supabase'];
let supabaseClientPromise: Promise<SupabaseClientType> | null = null;
const getSupabase = (): Promise<SupabaseClientType> => {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('@/integrations/supabase/client').then(m => m.supabase);
  }
  return supabaseClientPromise;
};

type UserRole = 'super_admin' | 'admin' | 'customer' | null;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  userRole: UserRole;
  loading: boolean;
  signUp: (email: string, password: string, fullName: string, phoneNumber: string, alternativePhoneNumber?: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Cached role hint, used to render protected dashboards instantly on
// refresh without a blank flash. Always re-verified by the live session.
const ROLE_CACHE_KEY = 'sgv_last_role';
const readCachedRole = (): UserRole => {
  try {
    const v = localStorage.getItem(ROLE_CACHE_KEY);
    return v === 'super_admin' || v === 'admin' || v === 'customer' ? v : null;
  } catch { return null; }
};
const writeCachedRole = (r: UserRole) => {
  try {
    if (r) localStorage.setItem(ROLE_CACHE_KEY, r);
    else localStorage.removeItem(ROLE_CACHE_KEY);
  } catch { /* noop */ }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<UserRole>(() => readCachedRole());
  const [loading, setLoading] = useState(true);

  const fetchUserRole = async (userId: string): Promise<UserRole> => {
    try {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);

      if (error) return null;

      const roles = new Set((data ?? []).map(({ role }) => role));
      if (roles.has('super_admin')) return 'super_admin';
      if (roles.has('admin')) return 'admin';
      return 'customer';
    } catch (error) {
      return null;
    }
  };

  useEffect(() => {
    let isMounted = true;
    let activeRoleRequest = 0;
    let unsubscribe: (() => void) | null = null;
    let cancelIdle: (() => void) | null = null;

    const applySignedOutState = () => {
      setSession(null);
      setUser(null);
      setUserRole(null);
      writeCachedRole(null);
      setLoading(false);
    };

    const resolveRole = async (nextSession: Session | null) => {
      if (!isMounted) return;

      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (!nextSession?.user) {
        applySignedOutState();
        return;
      }

      // Check user_metadata for customer role hint to skip DB query
      const metaRole = nextSession.user.user_metadata?.role;
      if (metaRole === 'customer') {
        const requestId = ++activeRoleRequest;
        setUserRole('customer');
        writeCachedRole('customer');
        setLoading(false);
        // Still verify from DB in background
        const role = await fetchUserRole(nextSession.user.id);
        if (isMounted && requestId === activeRoleRequest && role && role !== 'customer') {
          setUserRole(role);
          writeCachedRole(role);
        }
        return;
      }

      const requestId = ++activeRoleRequest;
      setLoading(true);
      const role = await fetchUserRole(nextSession.user.id);

      if (!isMounted || requestId !== activeRoleRequest) return;

      setUserRole(role);
      writeCachedRole(role);
      setLoading(false);
    };

    const initializeAuth = async () => {
      const supabase = await getSupabase();
      if (!isMounted) return;
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        void resolveRole(nextSession);
      });
      unsubscribe = () => subscription.unsubscribe();
      const { data: { session } } = await supabase.auth.getSession();
      await resolveRole(session);
    };

    // On the homepage, defer auth (and the entire supabase chunk) until idle
    // so the page renders instantly without waiting for any backend code.
    const isHomepage = window.location.pathname === '/' || window.location.pathname === '';

    if (isHomepage) {
      setLoading(false);
      const scheduleInit = typeof requestIdleCallback !== 'undefined'
        ? requestIdleCallback
        : (cb: () => void) => setTimeout(cb, 50);
      const idleHandle = scheduleInit(() => {
        if (isMounted) void initializeAuth();
      });
      cancelIdle = () => {
        if (typeof cancelIdleCallback !== 'undefined') cancelIdleCallback(idleHandle as number);
      };
    } else {
      void initializeAuth();
    }

    // Cross-tab sync: when the supabase session token is removed in any tab
    // (sign-out, expiry cleanup), mirror it here so dashboards in other tabs
    // also flip to signed-out and don't keep showing protected content.
    const SUPABASE_TOKEN_KEY = 'sb-nllkahqtlghehndclpjw-auth-token';
    const handleStorage = (e: StorageEvent) => {
      if (e.key === SUPABASE_TOKEN_KEY && e.newValue === null) {
        if (isMounted) applySignedOutState();
      }
      if (e.key === ROLE_CACHE_KEY && e.newValue === null) {
        if (isMounted) {
          setUserRole(null);
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      isMounted = false;
      activeRoleRequest += 1;
      unsubscribe?.();
      cancelIdle?.();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const signUp = async (email: string, password: string, fullName: string, phoneNumber: string, alternativePhoneNumber?: string) => {
    const redirectUrl = `${window.location.origin}/`;
    const supabase = await getSupabase();
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          full_name: fullName,
          phone_number: phoneNumber,
          alternative_phone_number: alternativePhoneNumber,
        },
      },
    });

    return { error: error as Error | null };
  };

  const signIn = async (email: string, password: string) => {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return { error: error as Error | null };
  };

  const signOut = async () => {
    try {
      setUser(null);
      setSession(null);
      setUserRole(null);
      setLoading(false);
      const supabase = await getSupabase();
      await supabase.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.warn('[Auth] signOut error (session may already be expired):', error);
    }
    writeCachedRole(null);
    try {
      localStorage.removeItem(`sb-nllkahqtlghehndclpjw-auth-token`);
      localStorage.removeItem('sgv_last_activity_at');
    } catch { /* noop */ }
  };

  return (
    <AuthContext.Provider value={{ user, session, userRole, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};
