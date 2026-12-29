import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, Save, QrCode, History, Download } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { enqueueOfflineMutation } from '../../lib/offlineQueue.ts';
import { formatDualDate, getEthHoliday, todayIso } from '../../shared/ethiopianCalendar.ts';
import { GRADES, SECTIONS, type AttendanceStatus } from '../../shared/constants.ts';
import { downloadCsv } from '../../lib/exportUtils.ts';
import { Button, EmptyState, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface SheetRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  gender: string;
  grade: number;
  section: string;
  stream: string;
  status: AttendanceStatus | null;
  recordedTime: string | null;
  note: string;
}

interface AuditRow {
  id: number;
  action: string;
  actorEmail: string;
  summary: string;
  createdAt: string;
}

export function AttendanceView() {
  const { lang, calendarMode, tr, notify, refreshSyncCount, dataVersion } = useApp();
  const [date, setDate] = useState(todayIso());
  const [session, setSession] = useState<'AM' | 'PM'>('AM');
  const [grade, setGrade] = useState(9);
  const [section, setSection] = useState('A');
  const [stream, setStream] = useState('');
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scanCode, setScanCode] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyRows, setHistoryRows] = useState<AuditRow[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ date, session, grade: String(grade), section });
      if (grade >= 11 && stream) p.set('stream', stream);
      const res = await authFetch(`/api/attendance/sheet?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setRows(json.data || []);
    } catch {
      notify('Could not fetch attendance sheet.', 'error');
    } finally {
      setLoading(false);
    }
  }, [date, grade, notify, section, session, stream]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const setRowStatus = (studentId: number, status: AttendanceStatus) => {
    setRows((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, status } : r)));
  };

  const markAllPresent = () => {
    setRows((prev) => prev.map((r) => ({ ...r, status: 'P' })));
  };

  const handleSave = async () => {
    const entries = rows
      .filter((r) => r.status !== null)
      .map((r) => ({
        studentId: r.studentId,
        grade: r.grade,
        section: r.section,
        status: r.status as AttendanceStatus,
        note: r.note || '',
        clientMutationId: `att-${date}-${session}-${r.studentId}-${Date.now()}`,
      }));
    if (entries.length === 0) {
      notify('Mark at least one student before saving.', 'warning');
      return;
    }

    const payload = { date, session, entries };
    if (!navigator.onLine) {
      await enqueueOfflineMutation('attendance', payload);
      await refreshSyncCount();
      notify('Offline: Attendance saved to local sync queue.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const res = await authFetch('/api/attendance/batch', { method: 'POST', body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      notify(`Saved ${json.savedCount} attendance entries${json.correctionsCount ? ` (${json.correctionsCount} corrections audited)` : ''}.`, 'success');
      await load();
    } catch {
      await enqueueOfflineMutation('attendance', payload);
      await refreshSyncCount();
      notify('Network error: Queued locally for automatic sync.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanCode.trim()) return;
    try {
      const res = await authFetch('/api/attendance/scan', {
        method: 'POST',
        body: JSON.stringify({ code: scanCode.trim(), date, session, status: 'P' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      notify(`Scanned: ${json.student.fullName} marked Present (${json.recordedTime})`, 'success');
      setScanCode('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scan failed', 'error');
    }
  };

  const openHistory = async () => {
    setHistoryOpen(true);
    const res = await authFetch('/api/attendance/history?limit=40');
    const json = await res.json();
    setHistoryRows(json.data || []);
  };

  const holiday = getEthHoliday(date);
  const counts = rows.reduce(
    (acc, r) => {
      if (r.status) acc[r.status]++;
      return acc;
    },
    { P: 0, A: 0, E: 0, L: 0 },
  );

  const statusButtons: Array<{ code: AttendanceStatus; label: string; activeCls: string }> = [
    { code: 'P', label: 'P', activeCls: 'bg-emerald-700 text-white border-emerald-700' },
    { code: 'A', label: 'A', activeCls: 'bg-rose-600 text-white border-rose-600' },
    { code: 'E', label: 'E', activeCls: 'bg-sky-600 text-white border-sky-600' },
    { code: 'L', label: 'L', activeCls: 'bg-amber-500 text-white border-amber-500' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('attendance')}
        subtitle={`${formatDualDate(date, lang, calendarMode)} · ${session === 'AM' ? tr('morning') : tr('afternoon')}${holiday ? ` · ${lang === 'am' ? holiday.am : holiday.en}` : ''}`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openHistory}>
              <History className="w-3.5 h-3.5" /> Audit Log
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => downloadCsv(`attendance-${date}-${session}-${grade}${section}.csv`, ['studentCode', 'fullName', 'grade', 'section', 'status', 'recordedTime'], rows as unknown as Array<Record<string, unknown>>)}
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={markAllPresent}>
              <CheckCheck className="w-3.5 h-3.5" /> {tr('markAllPresent')}
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              <Save className="w-3.5 h-3.5" /> {saving ? tr('loading') : tr('save')}
            </Button>
          </>
        }
      />

      <Panel>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 mb-4">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Select value={session} onChange={(e) => setSession(e.target.value as 'AM' | 'PM')}>
            <option value="AM">{tr('morning')}</option>
            <option value="PM">{tr('afternoon')}</option>
          </Select>
          <Select value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
            {GRADES.map((g) => <option key={g} value={g}>{tr('grade')} {g}</option>)}
          </Select>
          <Select value={section} onChange={(e) => setSection(e.target.value)}>
            {SECTIONS.map((s) => <option key={s} value={s}>{tr('section')} {s}</option>)}
          </Select>
          {grade >= 11 ? (
            <Select value={stream} onChange={(e) => setStream(e.target.value)}>
              <option value="">{tr('all')} Streams</option>
              <option value="N">{tr('naturalScience')}</option>
              <option value="S">{tr('socialScience')}</option>
            </Select>
          ) : (
            <div className="hidden lg:block" />
          )}
          <form onSubmit={handleScan} className="flex gap-1.5">
            <div className="relative flex-1">
              <QrCode className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <Input
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="ID / QR"
                className="pl-8 text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">Go</Button>
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-4 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
          <StatusDot label={`${tr('attP')}: ${counts.P}`} tone="success" />
          <StatusDot label={`${tr('attA')}: ${counts.A}`} tone="danger" />
          <StatusDot label={`${tr('attE')}: ${counts.E}`} tone="info" />
          <StatusDot label={`${tr('attL')}: ${counts.L}`} tone="warning" />
          <span className="text-slate-400 ml-auto">{rows.length} students in class</span>
        </div>

        {loading ? (
          <SkeletonRows rows={6} cols={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No students in this class section" description="Select another grade/section or register students first." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 px-3">Student Name</th>
                  <th className="py-2 px-3">Status (P / A / E / L)</th>
                  <th className="py-2 px-3">Time</th>
                  <th className="py-2 pl-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {rows.map((r) => (
                  <tr key={r.studentId}>
                    <td className="py-2 pr-3 font-mono text-xs tabular-nums">{r.studentCode}</td>
                    <td className="py-2 px-3 font-medium">
                      {r.fullName}
                      {r.stream && <span className="ml-2 text-xs text-slate-400">({r.stream})</span>}
                    </td>
                    <td className="py-2 px-3">
                      <div className="inline-flex gap-1">
                        {statusButtons.map((b) => (
                          <button
                            key={b.code}
                            type="button"
                            onClick={() => setRowStatus(r.studentId, b.code)}
                            className={`w-8 h-7 text-xs font-semibold rounded border transition-colors cursor-pointer ${
                              r.status === b.code
                                ? b.activeCls
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-500">{r.recordedTime || '—'}</td>
                    <td className="py-2 pl-3">
                      <Input
                        value={r.note}
                        onChange={(e) => setRows((prev) => prev.map((x) => (x.studentId === r.studentId ? { ...x, note: e.target.value } : x)))}
                        placeholder="Optional note"
                        className="py-1 text-xs"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal open={historyOpen} title="Attendance Correction & Audit History" onClose={() => setHistoryOpen(false)} size="lg">
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {historyRows.length === 0 ? (
            <EmptyState title="No attendance audit records yet" />
          ) : (
            historyRows.map((h) => (
              <div key={h.id} className="py-2.5 flex justify-between gap-4">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">{h.summary}</div>
                  <div className="text-slate-500 mt-0.5">{h.actorEmail} · {h.action}</div>
                </div>
                <div className="text-slate-400 font-mono whitespace-nowrap">{h.createdAt.slice(0, 16).replace('T', ' ')}</div>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
