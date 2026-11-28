/** Authentication state, preferences, theme and reduced-motion — app-wide context. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, get, onUnauthorized, patch, post, resetCsrf } from './api';
import { clearCache } from './query';
import type { Preferences, User } from './types';

type Theme = 'system' | 'light' | 'dark';

interface SessionValue {
  user: User | null;
  preferences: Preferences | null;
  status: 'loading' | 'signed-in' | 'signed-out';
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: { email: string; password: string; displayName: string }) => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
  updatePreferences: (p: Partial<Preferences>) => Promise<void>;
  setUser: (u: User) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  resolvedTheme: 'light' | 'dark';
  reducedMotion: boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

function systemDark() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [status, setStatus] = useState<SessionValue['status']>('loading');
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      return (localStorage.getItem('momentum-theme') as Theme) || 'system';
    } catch {
      return 'system';
    }
  });
  const [sysDark, setSysDark] = useState(systemDark);
  const [osReduced, setOsReduced] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const mr = matchMedia('(prefers-reduced-motion: reduce)');
    const a = () => setSysDark(mq.matches);
    const b = () => setOsReduced(mr.matches);
    mq.addEventListener('change', a);
    mr.addEventListener('change', b);
    return () => {
      mq.removeEventListener('change', a);
      mr.removeEventListener('change', b);
    };
  }, []);

  const resolvedTheme = theme === 'system' ? (sysDark ? 'dark' : 'light') : theme;
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  const reducedMotion = osReduced || !!preferences?.reducedMotion;
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reducedMotion);
  }, [reducedMotion]);

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      try {
        localStorage.setItem('momentum-theme', t);
      } catch {
        /* storage may be unavailable */
      }
      if (user) void patch<Preferences>('/users/me/preferences', { theme: t }).then(setPreferences).catch(() => undefined);
    },
    [user],
  );

  const refresh = useCallback(async () => {
    try {
      const me = await get<{ user: User | null; preferences: Preferences | null }>('/auth/session');
      if (!me.user || !me.preferences) {
        setUser(null);
        setPreferences(null);
        setStatus('signed-out');
        return;
      }
      setUser(me.user);
      setPreferences(me.preferences);
      setStatus('signed-in');
      // The server-side preference wins once signed in (syncs theme across devices).
      setThemeState(me.preferences.theme);
      try {
        localStorage.setItem('momentum-theme', me.preferences.theme);
      } catch {
        /* ignore */
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
        setPreferences(null);
        setStatus('signed-out');
      } else {
        setStatus('signed-out');
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    return onUnauthorized(() => {
      setUser(null);
      setStatus('signed-out');
    });
  }, [refresh]);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      preferences,
      status,
      refresh,
      theme,
      setTheme,
      resolvedTheme,
      reducedMotion,
      setUser,
      signIn: async (email, password) => {
        await post('/auth/login', { email, password });
        clearCache();
        await refresh();
      },
      signUp: async (input) => {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        await post('/auth/register', { ...input, timeZone });
        clearCache();
        await refresh();
      },
      signInDemo: async () => {
        await post('/auth/demo');
        clearCache();
        await refresh();
      },
      signOut: async () => {
        await post('/auth/logout').catch(() => undefined);
        resetCsrf();
        clearCache();
        setUser(null);
        setPreferences(null);
        setStatus('signed-out');
      },
      updatePreferences: async (p) => {
        setPreferences((old) => (old ? { ...old, ...p } : old)); // optimistic
        try {
          setPreferences(await patch<Preferences>('/users/me/preferences', p));
        } catch (e) {
          await refresh();
          throw e;
        }
      },
    }),
    [user, preferences, status, refresh, theme, setTheme, resolvedTheme, reducedMotion],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}
