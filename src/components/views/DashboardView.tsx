import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import {
  Users,
  UserCheck,
  CalendarCheck,
  Landmark,
  AlertTriangle,
  Database,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatDualDate, getEthHoliday, todayIso } from '../../shared/ethiopianCalendar.ts';
import { formatEtb } from '../../lib/exportUtils.ts';
import { hasPermission } from '../../shared/rbac.ts';
import { Button, MetricTile, PageHeader, Panel, SkeletonRows, StatusDot } from '../UI.tsx';
import type { RouteKey } from '../Layout.tsx';

interface DashboardSummary {
  students: { total: number; male: number; female: number; naturalScience: number; socialScience: number };
  staffCount: number;
  attendanceToday: { P: number; A: number; E: number; L: number; total: number; rate: number };
  attendanceTrend: Array<{ date: string; present: number; absent: number; excused: number; rate: number }>;
  gradeDistribution: Array<{ grade: string; total: number; male: number; female: number }>;
  finance: { allocatedEtb: number; spentEtb: number; remainingEtb: number; utilizationPct: number; pendingVouchers: number };
  alerts: { lowStockCount: number; overdueHoldsCount: number; openLabIncidentsCount: number };
}

export function DashboardView({ onNavigate }: { onNavigate: (r: RouteKey) => void }) {
  const { lang, calendarMode, tr, user, notify, dataVersion, bumpDataVersion } = useApp();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    authFetch('/api/dashboard/summary')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load dashboard'))))
      .then((json: DashboardSummary) => {
        if (active) setData(json);
      })
      .catch(() => {
        if (active) notify('Could not load dashboard metrics.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataVersion, notify]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await authFetch('/api/system/seed', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Seed failed');
      notify(json.seeded ? 'School starter data initialized!' : 'Database already contains records.', 'success');
      bumpDataVersion();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Seed failed', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const today = todayIso();
  const holiday = getEthHoliday(today);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr('dashboard')} subtitle={`${tr('schoolName')} · ${formatDualDate(today, lang, calendarMode)}`} />
        <Panel>
          <SkeletonRows rows={6} cols={4} />
        </Panel>
      </div>
    );
  }

  const isEmpty = (data?.students.total ?? 0) === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('dashboard')}
        subtitle={`${tr('schoolName')} · ${formatDualDate(today, lang, calendarMode)}${holiday ? ` · ${lang === 'am' ? holiday.am : holiday.en}` : ''}`}
        actions={
          isEmpty && hasPermission(user?.role, 'system', 'admin') ? (
            <Button onClick={handleSeed} disabled={seeding}>
              <Database className="w-4 h-4" />
              {seeding ? tr('loading') : tr('seedDemo')}
            </Button>
          ) : undefined
        }
      />

      {isEmpty && (
        <Panel className="bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-emerald-950 dark:text-emerald-200">
                {lang === 'am' ? 'መነሻ የትምህርት ቤት መረጃ ያስገቡ' : 'Initialize Hulla High School Workspace'}
              </h2>
              <p className="text-xs text-emerald-900/80 dark:text-emerald-300/80 mt-1">
                {lang === 'am'
                  ? 'ወይም የቀድሞ HHSMS v11 JSON ምትኬን ከ"ሥርዓት እና ሽግግር" ገጽ ይጫኑ።'
                  : 'Seed realistic Grades 9–12 starter records across all 11 modules, or import your existing HHSMS v11 backup JSON from System & Migration.'}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              {hasPermission(user?.role, 'system', 'admin') && (
                <Button onClick={handleSeed} disabled={seeding}>
                  {tr('seedDemo')}
                </Button>
              )}
              <Button variant="secondary" onClick={() => onNavigate('system')}>
                HHSMS v11 Import
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricTile
          label={lang === 'am' ? 'ጠቅላላ ተማሪዎች' : 'Active Students'}
          value={data?.students.total ?? 0}
          meta={`${data?.students.male ?? 0} M · ${data?.students.female ?? 0} F · ${data?.students.naturalScience ?? 0} N / ${data?.students.socialScience ?? 0} S`}
          icon={<Users className="w-4 h-4" />}
        />
        <MetricTile
          label={lang === 'am' ? 'መምህራን እና ሠራተኞች' : 'Active Staff'}
          value={data?.staffCount ?? 0}
          meta={lang === 'am' ? 'ንቁ ሠራተኞች' : 'Teaching & administrative'}
          icon={<UserCheck className="w-4 h-4" />}
        />
        <MetricTile
          label={lang === 'am' ? 'የዛሬ መገኘት' : "Today's Attendance"}
          value={`${data?.attendanceToday.rate ?? 0}%`}
          meta={`${data?.attendanceToday.P ?? 0} P · ${data?.attendanceToday.L ?? 0} L · ${data?.attendanceToday.A ?? 0} A · ${data?.attendanceToday.E ?? 0} E`}
          icon={<CalendarCheck className="w-4 h-4" />}
        />
        <MetricTile
          label={lang === 'am' ? 'የመንግሥት በጀት አጠቃቀም' : 'Gov. Budget Utilized'}
          value={`${data?.finance.utilizationPct ?? 0}%`}
          meta={`${formatEtb(data?.finance.spentEtb ?? 0)} / ${formatEtb(data?.finance.allocatedEtb ?? 0)}`}
          icon={<Landmark className="w-4 h-4" />}
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel
          title={lang === 'am' ? 'የመገኘት አዝማሚያ (7 ቀናት)' : '7-Day Attendance Rate Trend'}
          subtitle={lang === 'am' ? 'በመቶኛ' : 'Daily present + late percentage'}
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={(data?.attendanceTrend ?? []).map((t) => ({ ...t, label: formatDualDate(t.date, lang, calendarMode).split(',')[0] }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Line type="monotone" dataKey="rate" stroke="#166534" strokeWidth={2.5} dot={{ r: 4, fill: '#166534' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title={lang === 'am' ? 'ተማሪዎች በክፍል እና ጾታ' : 'Enrollment by Grade & Gender'}
          subtitle={lang === 'am' ? 'ከ9ኛ እስከ 12ኛ ክፍል' : 'Grades 9 through 12'}
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.gradeDistribution ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                <XAxis dataKey="grade" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="male" name={tr('male')} fill="#166534" radius={[4, 4, 0, 0]} />
                <Bar dataKey="female" name={tr('female')} fill="#b45309" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Operational Alerts & Quick Links */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title={lang === 'am' ? 'አስቸኳይ ማሳሰቢያዎች' : 'Operational Alerts'} className="lg:col-span-2">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{lang === 'am' ? 'ለመጽደቅ የቀሩ የወጪ ሰነዶች' : 'Pending Expenditure Vouchers'}</span>
              </div>
              <div className="flex items-center gap-3">
                <StatusDot label={`${data?.finance.pendingVouchers ?? 0}`} tone={(data?.finance.pendingVouchers ?? 0) > 0 ? 'warning' : 'success'} />
                <button onClick={() => onNavigate('finance')} className="text-xs text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                  Open
                </button>
              </div>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{lang === 'am' ? 'ያለቁ / ዝቅተኛ ንብረቶች' : 'Low Stock Inventory Alerts'}</span>
              </div>
              <div className="flex items-center gap-3">
                <StatusDot label={`${data?.alerts.lowStockCount ?? 0}`} tone={(data?.alerts.lowStockCount ?? 0) > 0 ? 'warning' : 'success'} />
                <button onClick={() => onNavigate('inventory')} className="text-xs text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                  Open
                </button>
              </div>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{lang === 'am' ? 'ጊዜያቸው ያለፈባቸው መጻሕፍት (እገዳ)' : 'Overdue Library Holds (No Fines)'}</span>
              </div>
              <div className="flex items-center gap-3">
                <StatusDot label={`${data?.alerts.overdueHoldsCount ?? 0}`} tone={(data?.alerts.overdueHoldsCount ?? 0) > 0 ? 'danger' : 'success'} />
                <button onClick={() => onNavigate('library')} className="text-xs text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                  Open
                </button>
              </div>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{lang === 'am' ? 'ያልተፈቱ የላቦራቶሪ ችግሮች' : 'Open Laboratory Safety Incidents'}</span>
              </div>
              <div className="flex items-center gap-3">
                <StatusDot label={`${data?.alerts.openLabIncidentsCount ?? 0}`} tone={(data?.alerts.openLabIncidentsCount ?? 0) > 0 ? 'danger' : 'success'} />
                <button onClick={() => onNavigate('labs')} className="text-xs text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                  Open
                </button>
              </div>
            </div>
          </div>
        </Panel>

        <Panel title={lang === 'am' ? 'ፈጣን አገናኞች' : 'Quick Actions'}>
          <div className="space-y-2">
            {[
              { key: 'attendance' as RouteKey, label: lang === 'am' ? 'የዕለት መገኘት መዝግብ' : 'Take Daily Attendance' },
              { key: 'academics' as RouteKey, label: lang === 'am' ? 'ውጤት እና ማርክቡክ' : 'Open Marks & Markbook' },
              { key: 'students' as RouteKey, label: lang === 'am' ? 'ተማሪዎችን አስተዳድር' : 'Manage Student Roster' },
              { key: 'security' as RouteKey, label: lang === 'am' ? 'ዲጂታል QR መታወቂያ' : 'Issue QR Digital IDs' },
              { key: 'reports' as RouteKey, label: lang === 'am' ? 'ሪፖርቶች እና ኤክስፖርት' : 'Export School Reports' },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => onNavigate(item.key)}
                className="w-full flex items-center justify-between px-3 py-2 text-sm text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <span>{item.label}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
