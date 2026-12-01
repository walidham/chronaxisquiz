import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from '../lib/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api.auth
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('qm:logout', onLogout);
    return () => window.removeEventListener('qm:logout', onLogout);
  }, []);

  const authenticate = useCallback((res) => {
    setToken(res.token);
    setUser(res.user);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      login: async (body) => authenticate(await api.auth.login(body)),
      register: async (body) => authenticate(await api.auth.register(body)),
      logout: () => {
        setToken(null);
        setUser(null);
      },
    }),
    [user, loading, authenticate]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
