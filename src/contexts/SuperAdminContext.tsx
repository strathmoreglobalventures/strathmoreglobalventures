import React, { createContext, useContext, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import type { LogActivityParams } from '@/lib/superAdminSession';

interface SuperAdminContextType {
  superAdminUser: User | null;
  sessionId: string | null;
  setSuperAdminUser: (user: User | null) => void;
  setSessionId: (id: string | null) => void;
  logActivity: (params: LogActivityParams) => Promise<void>;
}

const SuperAdminContext = createContext<SuperAdminContextType | undefined>(undefined);

export const useSuperAdmin = () => {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) throw new Error('useSuperAdmin must be used within SuperAdminProvider');
  return ctx;
};

export const SuperAdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [superAdminUser, setSuperAdminUser] = useState<User | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(() => {
    try { return localStorage.getItem('strathmore_session_id'); } catch { return null; }
  });

  // Lazy-load superAdminSession on first call — keeps the UA parser, geo
  // tables, and supabase client OUT of the homepage critical path.
  const logActivity = useCallback(async (params: LogActivityParams) => {
    const { logSuperAdminActivity } = await import('@/lib/superAdminSession');
    await logSuperAdminActivity(params);
  }, []);

  return (
    <SuperAdminContext.Provider value={{ superAdminUser, sessionId, setSuperAdminUser, setSessionId, logActivity }}>
      {children}
    </SuperAdminContext.Provider>
  );
};
