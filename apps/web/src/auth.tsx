import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { disablePush } from './pwa.js';

import type { SessionUser as AuthUser } from '@service-desk/shared';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let ended = false;
    const expire = () => {
      ended = true;
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('staff-session-ended', expire);
    api.auth.me()
      .then((user) => { if (active && !ended) setUser(user); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      window.removeEventListener('staff-session-ended', expire);
    };
  }, [queryClient]);

  async function login(login: string, password: string) {
    const u = await api.auth.login({ login, password });
    queryClient.clear();
    setUser(u);
  }

  async function logout() {
    await disablePush().catch(() => {});
    await api.auth.logout();
    queryClient.clear();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
