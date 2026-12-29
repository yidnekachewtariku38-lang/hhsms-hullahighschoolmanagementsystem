import React, { useCallback, useEffect, useState } from 'react';
import { Save, Plus, Trash2, Download } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { enqueueOfflineMutation } from '../../lib/offlineQueue.ts';
import { downloadExcel } from '../../lib/exportUtils.ts';
import { GRADES, SECTIONS } from '../../shared/constants.ts';
import { Button, EmptyState, Field, Input, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface SubjectItem {
  id: number;
  code: string;
  nameAm: string;
  nameEn: string;
  streamScope: string;
}

interface ColItem {
  id: number;
  key: string;
  labelAm: string;
  labelEn: string;
  maxScore: number;
  sortOrder: number;
}

interface MarkRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  stream: string;
  scores: Record<number, number | null>;
  totalScore: number;
  totalMax: number;
  percentage: number;
  passed: boolean;
  rank: number | null;
}

interface RosterRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  stream: string;
  subjectTotals: Record<number, number>;
  total: number;
  average: number;
  passed: boolean;
  rank: number | null;
}

export function AcademicsView() {
  const { lang, tr, notify, refreshSyncCount, dataVersion } = useApp();
  const [tab, setTab] = useState<'markbook' | 'roster' | 'config'>('markbook');
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [columns, setColumns] = useState<ColItem[]>([]);
  const [grade, setGrade] = useState(9);
  const [section, setSection] = useState('A');
  const [semester, setSemester] = useState(1);
  const [subjectId, setSubjectId] = useState<number>(0);

  const [markRows, setMarkRows] = useState<MarkRow[]>([]);
  const [rosterRows, setRosterRows] = useState<RosterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [newSubj, setNewSubj] = useState({ code: '', nameEn: '', nameAm: '', streamScope: 'ALL' });
  const [newCol, setNewCol] = useState({ key: '', labelEn: '', labelAm: '', maxScore: 10 });

  const loadConfig = useCallback(async () => {
    const res = await authFetch('/api/academics/config');
    const json = await res.json();
    if (res.ok) {
      setSubjects(json.subjects || []);
      setColumns(json.assessmentColumns || []);
      if (!subjectId && json.subjects?.length) {
        setSubjectId(json.subjects[0].id);
      }
    }
  }, [subjectId]);

  const loadMarkbook = useCallback(async () => {
    if (!subjectId) return;
    setLoading(true);
    try {
      const p = new URLSearchParams({ semester: String(semester), grade: String(grade), section, subjectId: String(subjectId) });
      const res = await authFetch(`/api/academics/markbook?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setMarkRows(json.rows || []);
      setColumns(json.columns || []);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load markbook', 'error');
    } finally {
      setLoading(false);
    }
  }, [grade, notify, section, semester, subjectId]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ semester: String(semester), grade: String(grade), section });
      const res = await authFetch(`/api/academics/roster?${p}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setRosterRows(json.rows || []);
    } finally {
      setLoading(false);
    }
  }, [grade, section, semester]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig, dataVersion]);

  useEffect(() => {
    if (tab === 'markbook' && subjectId) void loadMarkbook();
    if (tab === 'roster') void loadRoster();
  }, [tab, subjectId, loadMarkbook, loadRoster, dataVersion]);

  const updateCell = (studentId: number, colId: number, val: string) => {
    const num = val === '' ? null : Number(val);
    setMarkRows((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId) return r;
        const nextScores = { ...r.scores, [colId]: Number.isFinite(num) ? num : null };
        const totalScore = Object.values(nextScores).reduce<number>((acc, v) => acc + (v ?? 0), 0);
        const totalMax = columns.reduce((acc, c) => acc + c.maxScore, 0);
        const pct = totalMax > 0 ? Math.round((totalScore / totalMax) * 1000) / 10 : 0;
        return { ...r, scores: nextScores, totalScore, totalMax, percentage: pct, passed: pct >= 50 };
      }),
    );
  };

  const saveMarks = async () => {
    const entries: Array<{ studentId: number; columnId: number; score: number; clientMutationId: string }> = [];
    for (const r of markRows) {
      for (const c of columns) {
        const val = r.scores[c.id];
        if (val !== null && val !== undefined) {
          if (val > c.maxScore) {
            notify(`${r.fullName}: ${val} exceeds max ${c.maxScore} for ${c.labelEn}.`, 'error');
            return;
          }
          entries.push({
            studentId: r.studentId,
            columnId: c.id,
            score: val,
            clientMutationId: `mk-${semester}-${subjectId}-${r.studentId}-${c.id}-${Date.now()}`,
          });
        }
      }
    }
    if (entries.length === 0) {
      notify('Enter at least one score first.', 'warning');
      return;
    }

    const payload = { academicYear: '2018 EC', semester, subjectId, entries };
    if (!navigator.onLine) {
      await enqueueOfflineMutation('marks', payload);
      await refreshSyncCount();
      notify('Offline: Marks queued for sync.', 'warning');
      return;
    }

    setSaving(true);
    try {
      const res = await authFetch('/api/academics/marks/batch', { method: 'POST', body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      notify(`Saved ${json.savedCount} marks.`, 'success');
      await loadMarkbook();
    } catch {
      await enqueueOfflineMutation('marks', payload);
      await refreshSyncCount();
      notify('Network error: Marks queued offline.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const addSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/academics/subjects', { method: 'POST', body: JSON.stringify(newSubj) });
    if (res.ok) {
      setNewSubj({ code: '', nameEn: '', nameAm: '', streamScope: 'ALL' });
      notify('Subject added.', 'success');
      await loadConfig();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const addColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/academics/columns', { method: 'POST', body: JSON.stringify({ ...newCol, sortOrder: columns.length + 1 }) });
    if (res.ok) {
      setNewCol({ key: '', labelEn: '', labelAm: '', maxScore: 10 });
      notify('Assessment column added.', 'success');
      await loadConfig();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const exportRoster = () => {
    const cols = ['rank', 'studentCode', 'fullName', 'total', 'average', 'passed'];
    downloadExcel(`roster-g${grade}${section}-s${semester}.xlsx`, 'Roster', cols, rosterRows as unknown as Array<Record<string, unknown>>);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('academics')}
        subtitle="Markbook, automated ranking, pass/fail (>= 50%), and customizable assessment columns"
        actions={
          <div className="flex gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg p-1 bg-white dark:bg-slate-900">
            {(['markbook', 'roster', 'config'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  tab === k ? 'bg-[#166534] text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {k === 'markbook' ? 'Markbook' : k === 'roster' ? 'Summary Roster' : 'Subjects & Columns'}
              </button>
            ))}
          </div>
        }
      />

      {tab !== 'config' && (
        <Panel>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            <Select value={semester} onChange={(e) => setSemester(Number(e.target.value))}>
              <option value={1}>Semester 1</option>
              <option value={2}>Semester 2</option>
            </Select>
            <Select value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
              {GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </Select>
            <Select value={section} onChange={(e) => setSection(e.target.value)}>
              {SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
            </Select>
            {tab === 'markbook' ? (
              <>
                <Select value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))}>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{lang === 'am' ? s.nameAm : s.nameEn} ({s.code})</option>
                  ))}
                </Select>
                <Button onClick={saveMarks} disabled={saving}>
                  <Save className="w-4 h-4" /> {saving ? tr('loading') : 'Save Marks'}
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={exportRoster}>
                <Download className="w-4 h-4" /> Export Excel
              </Button>
            )}
          </div>

          {loading ? (
            <SkeletonRows rows={6} cols={6} />
          ) : tab === 'markbook' ? (
            markRows.length === 0 ? (
              <EmptyState title="No students in this class" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 px-3">Student</th>
                      {columns.map((c) => (
                        <th key={c.id} className="py-2 px-2 text-center whitespace-nowrap">
                          <div>{lang === 'am' ? c.labelAm : c.labelEn}</div>
                          <div className="text-[10px] text-slate-400">/{c.maxScore}</div>
                        </th>
                      ))}
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3 text-right">%</th>
                      <th className="py-2 pl-3 text-center">Rank / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {markRows.map((r) => (
                      <tr key={r.studentId}>
                        <td className="py-2 pr-3 font-mono text-xs">{r.studentCode}</td>
                        <td className="py-2 px-3 font-medium whitespace-nowrap">{r.fullName}</td>
                        {columns.map((c) => (
                          <td key={c.id} className="py-1.5 px-1.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={c.maxScore}
                              step="0.5"
                              value={r.scores[c.id] ?? ''}
                              onChange={(e) => updateCell(r.studentId, c.id, e.target.value)}
                              className="w-16 px-1.5 py-1 text-center text-xs tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                        ))}
                        <td className="py-2 px-3 text-right font-semibold tabular-nums">{r.totalScore}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{r.percentage}%</td>
                        <td className="py-2 pl-3 text-center">
                          <StatusDot label={`${r.rank ? `#${r.rank} · ` : ''}${r.passed ? 'PASS' : 'FAIL'}`} tone={r.passed ? 'success' : 'danger'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : rosterRows.length === 0 ? (
            <EmptyState title="No roster data for this class" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 px-3">ID</th>
                    <th className="py-2 px-3">Student</th>
                    <th className="py-2 px-3 text-right">Sum</th>
                    <th className="py-2 px-3 text-right">Average</th>
                    <th className="py-2 pl-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {rosterRows.map((r) => (
                    <tr key={r.studentId}>
                      <td className="py-2 pr-3 font-bold tabular-nums">{r.rank ? `#${r.rank}` : '—'}</td>
                      <td className="py-2 px-3 font-mono text-xs">{r.studentCode}</td>
                      <td className="py-2 px-3 font-medium">{r.fullName}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{r.total}</td>
                      <td className="py-2 px-3 text-right font-semibold tabular-nums">{r.average}%</td>
                      <td className="py-2 pl-3">
                        <StatusDot label={r.average > 0 ? (r.passed ? 'Promoted / Pass' : 'Below 50%') : 'Pending'} tone={r.average === 0 ? 'neutral' : r.passed ? 'success' : 'danger'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel title="Subjects (Grades 9–12)" subtitle="Stream-aware (Natural / Social / All)">
            <form onSubmit={addSubject} className="grid grid-cols-2 gap-2 mb-4">
              <Input required placeholder="Code (e.g. CIV)" value={newSubj.code} onChange={(e) => setNewSubj({ ...newSubj, code: e.target.value })} />
              <Select value={newSubj.streamScope} onChange={(e) => setNewSubj({ ...newSubj, streamScope: e.target.value })}>
                <option value="ALL">All Streams</option>
                <option value="N">Natural Science</option>
                <option value="S">Social Science</option>
              </Select>
              <Input required placeholder="English Name" value={newSubj.nameEn} onChange={(e) => setNewSubj({ ...newSubj, nameEn: e.target.value })} />
              <Input required placeholder="Amharic Name" value={newSubj.nameAm} onChange={(e) => setNewSubj({ ...newSubj, nameAm: e.target.value })} />
              <Button type="submit" size="sm" className="col-span-2"><Plus className="w-3.5 h-3.5" /> Add Subject</Button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {subjects.map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-semibold mr-2">{s.code}</span>
                    <span>{s.nameEn} / {s.nameAm}</span>
                    <span className="text-slate-400 ml-2">· {s.streamScope}</span>
                  </div>
                  <button onClick={async () => { await authFetch(`/api/academics/subjects/${s.id}`, { method: 'DELETE' }); await loadConfig(); }} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Assessment Columns" subtitle={`Total Max Score: ${columns.reduce((a, c) => a + c.maxScore, 0)}`}>
            <form onSubmit={addColumn} className="grid grid-cols-2 gap-2 mb-4">
              <Input required placeholder="Key (e.g. project)" value={newCol.key} onChange={(e) => setNewCol({ ...newCol, key: e.target.value })} />
              <Field label="">
                <Input type="number" required min={1} max={100} placeholder="Max" value={newCol.maxScore} onChange={(e) => setNewCol({ ...newCol, maxScore: Number(e.target.value) })} />
              </Field>
              <Input required placeholder="English Label" value={newCol.labelEn} onChange={(e) => setNewCol({ ...newCol, labelEn: e.target.value })} />
              <Input required placeholder="Amharic Label" value={newCol.labelAm} onChange={(e) => setNewCol({ ...newCol, labelAm: e.target.value })} />
              <Button type="submit" size="sm" className="col-span-2"><Plus className="w-3.5 h-3.5" /> Add Assessment Column</Button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {columns.map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">{c.labelEn} / {c.labelAm}</span>
                    <span className="text-slate-400 ml-2">Max {c.maxScore}</span>
                  </div>
                  <button onClick={async () => { await authFetch(`/api/academics/columns/${c.id}`, { method: 'DELETE' }); await loadConfig(); }} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
