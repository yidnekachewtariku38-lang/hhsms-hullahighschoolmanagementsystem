import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  CalendarCheck,
  GraduationCap,
  Landmark,
  FileText,
  Package,
  BookOpen,
  FlaskConical,
  ShieldCheck,
  Award,
  BarChart3,
  Settings,
  Menu,
  X,
  Bell,
  Moon,
  Sun,
  Globe,
  LogOut,
  Wifi,
  WifiOff,
  Download,
  RefreshCw,
  Calendar,
} from 'lucide-react';
import { HhsCrest } from './HhsCrest.tsx';
import { useApp } from './AppContext.tsx';
import { signOutUser, authFetch } from '../lib/firebase.ts';
import { canAccessModule, type ModuleKey } from '../shared/rbac.ts';
import { ROLE_LABELS } from '../shared/constants.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { formatDualDate, todayIso } from '../shared/ethiopianCalendar.ts';
import type { I18nKey } from '../shared/i18n.ts';

export type RouteKey =
  | 'dashboard'
  | 'students'
  | 'staff'
  | 'attendance'
  | 'academics'
  | 'finance'
  | 'registrar'
  | 'inventory'
  | 'library'
  | 'labs'
  | 'security'
  | 'clubs'
  | 'reports'
  | 'system';

interface NavGroup {
  labelKey: I18nKey;
  items: Array<{ key: RouteKey; labelKey: I18nKey; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'navOverview',
    items: [{ key: 'dashboard', labelKey: 'dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'navAcademicsGroup',
    items: [
      { key: 'students', labelKey: 'students', icon: Users },
      { key: 'staff', labelKey: 'staff', icon: UserCheck },
      { key: 'attendance', labelKey: 'attendance', icon: CalendarCheck },
      { key: 'academics', labelKey: 'academics', icon: GraduationCap },
      { key: 'registrar', labelKey: 'registrar', icon: FileText },
    ],
  },
  {
    labelKey: 'navOperations',
    items: [
      { key: 'finance', labelKey: 'finance', icon: Landmark },
      { key: 'inventory', labelKey: 'inventory', icon: Package },
      { key: 'library', labelKey: 'library', icon: BookOpen },
      { key: 'labs', labelKey: 'labs', icon: FlaskConical },
    ],
  },
  {
    labelKey: 'navCampus',
    items: [
      { key: 'security', labelKey: 'security', icon: ShieldCheck },
      { key: 'clubs', labelKey: 'clubs', icon: Award },
    ],
  },
  {
    labelKey: 'navSystemGroup',
    items: [
      { key: 'reports', labelKey: 'reports', icon: BarChart3 },
      { key: 'system', labelKey: 'system', icon: Settings },
    ],
  },
];

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  severity: string;
  isRead: boolean;
  createdAt: string;
}

export function Layout({
  activeRoute,
  onNavigate,
  wsConnected,
  presenceCount,
  children,
}: {
  activeRoute: RouteKey;
  onNavigate: (r: RouteKey) => void;
  wsConnected: boolean;
  presenceCount: number;
  children: React.ReactNode;
}) {
  const { lang, setLang, calendarMode, setCalendarMode, theme, toggleTheme, user, tr, isOnline, pendingSyncCount, triggerSync, dataVersion } = useApp();
  const { canInstall, install } = usePWAInstall();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<NotificationRow[]>([]);

  useEffect(() => {
    if (!user) return;
    authFetch('/api/system/notifications')
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => setNotifs(j.data || []))
      .catch(() => {});
  }, [user, dataVersion]);

  const unreadCount = notifs.filter((n) => !n.isRead).length;

  const markAllRead = async () => {
    await authFetch('/api/system/notifications/read-all', { method: 'POST' });
    setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const todayFormatted = formatDualDate(todayIso(), lang, calendarMode);
  const roleLabel = user ? ROLE_LABELS[user.role]?.[lang] ?? user.role : '';

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-4 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800">
        <HhsCrest className="w-9 h-9 shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate">{tr('schoolName')}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">HHSMS · {todayFormatted}</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessModule(user?.role, item.key as ModuleKey));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.labelKey}>
              <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {tr(group.labelKey)}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => {
                        onNavigate(item.key);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#166534] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{tr(item.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400">
          {lang === 'am' ? 'የመንግሥት ትምህርት ቤት · ያለ ክፍያ' : 'Government School · Tuition-Free'}
        </div>
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          {user?.photoUrl ? (
            <img src={user.photoUrl} alt={user.displayName} className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
          ) : (
            <div className="w-8 h-8 rounded-full bg-emerald-800 text-white flex items-center justify-center text-xs font-bold shrink-0">
              {(user?.displayName || 'U').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{user?.displayName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{roleLabel}</div>
          </div>
          <button
            onClick={() => signOutUser()}
            title={tr('signOut')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 no-print">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Bar (3-zone clean header) */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                {isOnline && wsConnected ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{tr('online')}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                    <span>{tr('offline')}</span>
                  </>
                )}
              </span>
              <span>·</span>
              <span>{presenceCount} {lang === 'am' ? 'ተጠቃሚዎች' : 'active'}</span>
            </div>
            {pendingSyncCount > 0 && (
              <button
                onClick={() => triggerSync()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/50 dark:border-amber-800 text-amber-800 dark:text-amber-300 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                {pendingSyncCount} {tr('queuedItems')} · {tr('syncNow')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {canInstall && (
              <button
                onClick={install}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-700/30 text-[#166534] dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {tr('installApp')}
              </button>
            )}

            <button
              onClick={() => setCalendarMode(calendarMode === 'eth' ? 'gc' : 'eth')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Toggle Ethiopian / Gregorian calendar"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{calendarMode === 'eth' ? 'EC' : 'GC'}</span>
            </button>

            <button
              onClick={() => setLang(lang === 'en' ? 'am' : 'en')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'አማ' : 'EN'}</span>
            </button>

            <button
              onClick={toggleTheme}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold">{tr('notifications')}</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-[11px] font-medium text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                        {tr('markAllRead')}
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifs.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">{tr('noNotifications')}</div>
                    ) : (
                      notifs.slice(0, 12).map((n) => (
                        <div key={n.id} className={`p-3 text-xs ${n.isRead ? 'opacity-70' : 'bg-emerald-50/40 dark:bg-emerald-950/20'}`}>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</div>
                          <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
