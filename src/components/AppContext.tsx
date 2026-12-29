import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Lang } from '../shared/i18n.ts';
import { t, type I18nKey } from '../shared/i18n.ts';
import type { UserRole } from '../shared/constants.ts';
import { listOfflineMutations, flushOfflineQueue } from '../lib/offlineQueue.ts';

export type CalendarMode = 'eth' | 'gc';
export type ThemeMode = 'light' | 'dark';

export interface ToastItem {
  id: string;
  message: string;
  kind: 'success' | 'error' | 'info' | 'warning';
}

export interface ClientUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  role: UserRole;
  active: boolean;
}

interface AppContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  calendarMode: CalendarMode;
  setCalendarMode: (m: CalendarMode) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  user: ClientUser | null;
  setUser: (u: ClientUser | null) => void;
  tr: (key: I18nKey) => string;
  toasts: ToastItem[];
  notify: (message: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
  isOnline: boolean;
  pendingSyncCount: number;
  refreshSyncCount: () => Promise<void>;
  triggerSync: () => Promise<void>;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('hhsms_lang');
    return saved === 'am' ? 'am' : 'en';
  });
  const [calendarMode, setCalState] = useState<CalendarMode>(() => {
    const saved = localStorage.getItem('hhsms_cal');
    return saved === 'gc' ? 'gc' : 'eth';
  });
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('hhsms_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [user, setUser] = useState<ClientUser | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('hhsms_theme', theme);
  }, [theme]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem('hhsms_lang', l);
  }, []);

  const setCalendarMode = useCallback((m: CalendarMode) => {
    setCalState(m);
    localStorage.setItem('hhsms_cal', m);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const tr = useCallback((key: I18nKey) => t(key, lang), [lang]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refreshSyncCount = useCallback(async () => {
    const items = await listOfflineMutations();
    setPendingSyncCount(items.length);
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const triggerSync = useCallback(async () => {
    if (!navigator.onLine) {
      notify(lang === 'am' ? 'ኢንተርኔት የለም። በመስመር ላይ ሲሆኑ ይላካል።' : 'Currently offline. Queued edits will sync automatically when reconnected.', 'warning');
      return;
    }
    const { synced, failed } = await flushOfflineQueue();
    await refreshSyncCount();
    if (synced > 0) {
      notify(lang === 'am' ? `${synced} ከመስመር ውጭ የቆዩ መረጃዎች ተመሳስለዋል።` : `Synced ${synced} offline update(s) to database.`, 'success');
      bumpDataVersion();
    } else if (failed > 0) {
      notify(lang === 'am' ? `${failed} መረጃዎችን መላክ አልተቻለም።` : `${failed} queued item(s) could not be synced.`, 'error');
    }
  }, [bumpDataVersion, lang, notify, refreshSyncCount]);

  useEffect(() => {
    refreshSyncCount();
    const onOnline = () => {
      setIsOnline(true);
      if (user) void triggerSync();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshSyncCount, triggerSync, user]);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        calendarMode,
        setCalendarMode,
        theme,
        toggleTheme,
        user,
        setUser,
        tr,
        toasts,
        notify,
        dismissToast,
        isOnline,
        pendingSyncCount,
        refreshSyncCount,
        triggerSync,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
