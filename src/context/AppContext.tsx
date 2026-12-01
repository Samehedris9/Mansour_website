import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { translations, type Lang } from '../i18n/translations';

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  full_name_ar: string | null;
  role: 'super_admin' | 'head_coach' | 'coach' | 'trainee';
  coach_id: number | null;
  trainee_id: number | null;
  preferred_lang: Lang;
  avatar_url: string | null;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  t: (typeof translations)[Lang];
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  user: UserProfile | null;
  token: string | null;
  setSession: (token: string, user: UserProfile) => void;
  clearSession: () => void;
  apiFetch: <T = unknown>(path: string, init?: RequestInit) => Promise<T>;
  toasts: ToastItem[];
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>('ar');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => dismissToast(id), 4500);
  }, [dismissToast]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'ar' ? 'en' : 'ar'));
  }, []);

  const setSession = useCallback((nextToken: string, nextUser: UserProfile) => {
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const apiFetch = useCallback(async <T = unknown>(urlPath: string, init: RequestInit = {}): Promise<T> => {
    const headers = new Headers(init.headers || {});
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(urlPath, { ...init, headers });
    const json = await res.json().catch(() => ({ success: false, message: 'Server error' }));
    if (!res.ok || json.success === false) {
      const msg = (lang === 'ar' ? json.message_ar : json.message) || json.message || json.message_ar || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return json.data as T;
  }, [token, lang]);

  return (
    <AppContext.Provider
      value={{
        lang,
        dir,
        t: translations[lang],
        setLang,
        toggleLang,
        user,
        token,
        setSession,
        clearSession,
        apiFetch,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function localizedText(lang: Lang, en?: string | null, ar?: string | null): string {
  if (lang === 'ar') return ar || en || '';
  return en || ar || '';
}
