import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import api from '../api/client';

export interface User {
  id: string;
  email: string;
  display_name: string;
  role: string;
  org_id: string | null;
  effective_tier: 'BASIC' | 'PRO' | 'ENTERPRISE';
  is_demo_account: boolean;
  created_at?: string;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({} as AuthCtx);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (token) {
      api.get('/auth/me')
        .then((r) => setUser(r.data))
        .catch(() => localStorage.removeItem('access_token'))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await api.post('/auth/login', { email, password }, { withCredentials: true });
    localStorage.setItem('access_token', data.access_token);
    const me = await api.get('/auth/me');
    setUser(me.data);
  };

  const refreshUser = async () => {
    const me = await api.get('/auth/me');
    setUser(me.data);
  };

  const logout = () => {
    api.post('/auth/logout', {}, { withCredentials: true }).catch(() => {});
    localStorage.removeItem('access_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
