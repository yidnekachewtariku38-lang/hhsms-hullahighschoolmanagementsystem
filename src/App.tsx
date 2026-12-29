import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch } from './lib/firebase.ts';
import { AppProvider, useApp, type ClientUser } from './components/AppContext.tsx';
import { useRealtime, type RealtimeMessage } from './hooks/useRealtime.ts';
import { SignInView } from './components/SignInView.tsx';
import { Layout, type RouteKey } from './components/Layout.tsx';
import { ToastContainer } from './components/UI.tsx';
import { HhsCrest } from './components/HhsCrest.tsx';
import { DashboardView } from './components/views/DashboardView.tsx';
import { StudentsView } from './components/views/StudentsView.tsx';
import { StaffView } from './components/views/StaffView.tsx';
import { AttendanceView } from './components/views/AttendanceView.tsx';
import { AcademicsView } from './components/views/AcademicsView.tsx';
import { FinanceView } from './components/views/FinanceView.tsx';
import { RegistrarView } from './components/views/RegistrarView.tsx';
import { InventoryView } from './components/views/InventoryView.tsx';
import { LibraryView } from './components/views/LibraryView.tsx';
import { LabsView } from './components/views/LabsView.tsx';
import { SecurityIdView } from './components/views/SecurityIdView.tsx';
import { ClubsView } from './components/views/ClubsView.tsx';
import { ReportsView } from './components/views/ReportsView.tsx';
import { SystemView } from './components/views/SystemView.tsx';

function HhsmsShell() {
  const { user, setUser, notify, bumpDataVersion, triggerSync } = useApp();
  const [authReady, setAuthReady] = useState(false);
  const [route, setRoute] = useState<RouteKey>('dashboard');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const res = await authFetch('/api/auth/me');
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          notify(j.error || 'Could not load user profile.', 'error');
          setUser(null);
        } else {
          const json = await res.json();
          setUser(json.user as ClientUser);
          void triggerSync();
        }
      } catch {
        notify('Network error loading account profile.', 'error');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [notify, setUser, triggerSync]);

  const handleRealtime = useCallback(
    (msg: RealtimeMessage) => {
      if (msg.type === 'data_changed') {
        bumpDataVersion();
      } else if (msg.type === 'notification' && msg.summary) {
        notify(msg.summary, 'info');
        bumpDataVersion();
      }
    },
    [bumpDataVersion, notify],
  );

  const { connected, presenceCount } = useRealtime(Boolean(user), handleRealtime);

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F8FAFC] dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <HhsCrest className="w-12 h-12" />
        <div className="text-sm font-medium">Loading Hulla High School Management System...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <SignInView />
        <ToastContainer />
      </>
    );
  }

  return (
    <>
      <Layout activeRoute={route} onNavigate={setRoute} wsConnected={connected} presenceCount={presenceCount}>
        {route === 'dashboard' && <DashboardView onNavigate={setRoute} />}
        {route === 'students' && <StudentsView />}
        {route === 'staff' && <StaffView />}
        {route === 'attendance' && <AttendanceView />}
        {route === 'academics' && <AcademicsView />}
        {route === 'finance' && <FinanceView />}
        {route === 'registrar' && <RegistrarView />}
        {route === 'inventory' && <InventoryView />}
        {route === 'library' && <LibraryView />}
        {route === 'labs' && <LabsView />}
        {route === 'security' && <SecurityIdView />}
        {route === 'clubs' && <ClubsView />}
        {route === 'reports' && <ReportsView />}
        {route === 'system' && <SystemView />}
      </Layout>
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <HhsmsShell />
    </AppProvider>
  );
}
