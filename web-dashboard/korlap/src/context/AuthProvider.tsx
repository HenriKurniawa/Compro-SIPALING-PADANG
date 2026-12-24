import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { korlapApi, USE_MOCK } from '../api';
import { TOKEN_KEY } from '../api/client';
import { handoffToken } from '../api/handoff';
import type { Korlap } from '../types';
import { AuthContext } from './auth';

const USER_KEY = 'sipaling_korlap_user';

const readStoredUser = (): Korlap | null => {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw && localStorage.getItem(TOKEN_KEY) ? (JSON.parse(raw) as Korlap) : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<Korlap | null>(readStoredUser);

  const [restoring, setRestoring] = useState(Boolean(handoffToken) && !USE_MOCK);

  // Masuk dari landing page: token sudah ada, tinggal mengambil data akunnya.
  useEffect(() => {
    if (!handoffToken || USE_MOCK) return;
    localStorage.setItem(TOKEN_KEY, handoffToken);
    korlapApi
      .getMe()
      .then((me) => {
        localStorage.setItem(USER_KEY, JSON.stringify(me));
        setUser(me);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setUser(null);
      })
      .finally(() => setRestoring(false));
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const { user: loggedIn, token } = await korlapApi.login(username, password);
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(loggedIn));
    setUser(loggedIn);
  }, []);

  const logout = useCallback(async () => {
    try {
      await korlapApi.logout();
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      setUser(null);
    }
  }, []);

  const changePassword = useCallback(
    async (oldPassword: string, newPassword: string) => {
      if (!user) throw new Error('Sesi berakhir, silakan masuk lagi.');
      await korlapApi.changePassword(user.username, oldPassword, newPassword);
    },
    [user],
  );

  const value = useMemo(() => ({ user, login, logout, changePassword }), [user, login, logout, changePassword]);

  if (restoring) return null;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
