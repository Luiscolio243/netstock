import type { AuthResponse, LoginInput, UserDto } from '@netstock/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, refreshSession, setAccessToken, setSessionLostHandler } from './api';

interface AuthContextValue {
  user: UserDto | null;
  /** True while restoring the session from the refresh cookie on first load. */
  loading: boolean;
  /** Can change catalog, users, branches and agent keys. */
  isAdmin: boolean;
  /** Sees the admin screens and the dashboard (ADMIN, or the read-only demo account). */
  canSeeAdmin: boolean;
  /** Demo account: everything is visible, nothing can be saved. */
  readOnly: boolean;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setSessionLostHandler(clear);
    refreshSession()
      .then((session) => setUser(session?.user ?? null))
      .finally(() => setLoading(false));
    return () => setSessionLostHandler(null);
  }, [clear]);

  const login = useCallback(async (input: LoginInput) => {
    const session = await api<AuthResponse>('/auth/login', { method: 'POST', body: input, noRetry: true });
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST', noRetry: true }).catch(() => undefined);
    clear();
  }, [clear]);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAdmin: user?.role === 'ADMIN',
      canSeeAdmin: user?.role === 'ADMIN' || user?.role === 'VIEWER',
      readOnly: user?.role === 'VIEWER',
      login,
      logout,
    }),
    [user, loading, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
