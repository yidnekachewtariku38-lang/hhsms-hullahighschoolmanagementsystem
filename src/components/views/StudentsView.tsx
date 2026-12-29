import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Archive, RotateCcw, Edit2, Trash2, Download } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { hasPermission } from '../../shared/rbac.ts';
import { downloadCsv, downloadExcel } from '../../lib/exportUtils.ts';
import { formatDualDate } from '../../shared/ethiopianCalendar.ts';
import { GRADES, SECTIONS } from '../../shared/constants.ts';
import { Button, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface StudentRow {
  id: number;
  studentCode: string;
  fullName: string;
  grade: number;
  section: string;
  stream: string;
  gender: 'M' | 'F';
  dob: string | null;
  academicYear: string;
  guardianName: string;
  guardianPhone: string;
  address: string;
  emergencyContact: string;
  archived: boolean;
}

const EMPTY_FORM = {
  studentCode: '',
  fullName: '',
  grade: 9,
  section: 'A',
  stream: '',
  gender: 'M' as 'M' | 'F',
  dob: '',
  academicYear: '2018 EC',
  guardianName: '',
  guardianPhone: '',
  address: '',
  emergencyContact: '',
};

export function StudentsView() {
  const { lang, calendarMode, tr, user, notify, dataVersion } = useApp();
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [grade, setGrade] = useState('');
  const [section, setSection] = useState('');
  const [stream, setStream] = useState('');
  const [archived, setArchived] = useState('false');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);

  const canWrite = hasPermission(user?.role, 'students', 'write');
  const canDelete = hasPermission(user?.role, 'students', 'delete');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '20', archived });
      if (q.trim()) params.set('q', q.trim());
      if (grade) params.set('grade', grade);
      if (section) params.set('section', section);
      if (stream) params.set('stream', stream);
      const res = await authFetch(`/api/students?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load students');
      setRows(json.data || []);
      setTotal(json.total || 0);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load failed', 'error');
    } finally {
      setLoading(false);
    }
  }, [archived, grade, notify, page, q, section, stream]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (s: StudentRow) => {
    setEditing(s);
    setForm({
      studentCode: s.studentCode,
      fullName: s.fullName,
      grade: s.grade,
      section: s.section,
      stream: s.stream,
      gender: s.gender,
      dob: s.dob || '',
      academicYear: s.academicYear,
      guardianName: s.guardianName,
      guardianPhone: s.guardianPhone,
      address: s.address,
      emergencyContact: s.emergencyContact,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        studentCode: form.studentCode.trim() || undefined,
        stream: form.grade >= 11 ? form.stream : '',
        dob: form.dob || null,
      };
      const res = await authFetch(editing ? `/api/students/${editing.id}` : '/api/students', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Save failed');
      notify(editing ? 'Student updated.' : 'Student registered.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (s: StudentRow) => {
    try {
      const res = await authFetch(`/api/students/${s.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !s.archived }),
      });
      if (!res.ok) throw new Error('Archive update failed');
      notify(s.archived ? 'Student restored.' : 'Student archived.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      notify('Student deleted.', 'success');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const exportCols = ['studentCode', 'fullName', 'grade', 'section', 'stream', 'gender', 'guardianName', 'guardianPhone', 'academicYear'];
  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('students')}
        subtitle={`${total} ${lang === 'am' ? 'ተማሪዎች' : 'total records'} · Grades 9–12`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => downloadCsv('hhsms-students.csv', exportCols, rows as unknown as Array<Record<string, unknown>>)}>
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => downloadExcel('hhsms-students.xlsx', 'Students', exportCols, rows as unknown as Array<Record<string, unknown>>)}>
              <Download className="w-3.5 h-3.5" /> Excel
            </Button>
            {canWrite && (
              <Button size="sm" onClick={openCreate}>
                <Plus className="w-4 h-4" /> {tr('add')} {lang === 'am' ? 'ተማሪ' : 'Student'}
              </Button>
            )}
          </>
        }
      />

      <Panel>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 mb-4">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder={lang === 'am' ? 'በስም፣ መታወቂያ ወይም ስልክ ፈልግ...' : 'Search name, ID, or phone...'}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select value={grade} onChange={(e) => { setGrade(e.target.value); setPage(1); }}>
            <option value="">{tr('all')} {tr('grade')}s</option>
            {GRADES.map((g) => <option key={g} value={g}>{tr('grade')} {g}</option>)}
          </Select>
          <Select value={section} onChange={(e) => { setSection(e.target.value); setPage(1); }}>
            <option value="">{tr('all')} {tr('section')}s</option>
            {SECTIONS.map((s) => <option key={s} value={s}>{tr('section')} {s}</option>)}
          </Select>
          <Select value={stream} onChange={(e) => { setStream(e.target.value); setPage(1); }}>
            <option value="">{tr('all')} {tr('stream')}s</option>
            <option value="N">{tr('naturalScience')} (N)</option>
            <option value="S">{tr('socialScience')} (S)</option>
          </Select>
          <Select value={archived} onChange={(e) => { setArchived(e.target.value); setPage(1); }}>
            <option value="false">{tr('active')}</option>
            <option value="true">{tr('archived')}</option>
            <option value="all">{tr('all')}</option>
          </Select>
        </div>

        {loading ? (
          <SkeletonRows rows={6} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState title={tr('noData')} description="Try clearing filters or register a new student." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3">ID</th>
                    <th className="py-2.5 px-3">{lang === 'am' ? 'ሙሉ ስም' : 'Full Name'}</th>
                    <th className="py-2.5 px-3">{tr('grade')}</th>
                    <th className="py-2.5 px-3">{tr('gender')}</th>
                    <th className="py-2.5 px-3">{lang === 'am' ? 'የትውልድ ቀን' : 'DOB'}</th>
                    <th className="py-2.5 px-3">{lang === 'am' ? 'ወላጅ / ስልክ' : 'Guardian'}</th>
                    <th className="py-2.5 px-3">{tr('status')}</th>
                    {(canWrite || canDelete) && <th className="py-2.5 pl-3 text-right">{tr('actions')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {rows.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">{s.studentCode}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{s.fullName}</td>
                      <td className="py-2.5 px-3 text-xs tabular-nums">
                        {s.grade}{s.section}
                        {s.stream ? ` · ${s.stream === 'N' ? 'Natural' : 'Social'}` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-xs">{s.gender === 'F' ? tr('female') : tr('male')}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 tabular-nums">{formatDualDate(s.dob, lang, calendarMode)}</td>
                      <td className="py-2.5 px-3 text-xs">
                        <div>{s.guardianName || '—'}</div>
                        <div className="text-slate-500 font-mono">{s.guardianPhone}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusDot label={s.archived ? tr('archived') : tr('active')} tone={s.archived ? 'neutral' : 'success'} />
                      </td>
                      {(canWrite || canDelete) && (
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          {canWrite && (
                            <>
                              <button onClick={() => openEdit(s)} className="p-1.5 text-slate-500 hover:text-emerald-700 cursor-pointer" title={tr('edit')}>
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => toggleArchive(s)} className="p-1.5 text-slate-500 hover:text-amber-700 cursor-pointer" title={s.archived ? tr('restore') : tr('archive')}>
                                {s.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button onClick={() => setDeleteTarget(s)} className="p-1.5 text-slate-500 hover:text-rose-600 cursor-pointer" title={tr('delete')}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
              <span>{tr('page')} {page} / {totalPages} · {total} {tr('total')}</span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{tr('prev')}</Button>
                <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>{tr('next')}</Button>
              </div>
            </div>
          </>
        )}
      </Panel>

      <Modal open={modalOpen} title={editing ? `Edit ${editing.studentCode}` : 'Register Student'} onClose={() => setModalOpen(false)} size="lg">
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Student ID (auto if blank)">
            <Input value={form.studentCode} onChange={(e) => setForm({ ...form, studentCode: e.target.value })} placeholder="HHS-0017" />
          </Field>
          <Field label="Full Name" required>
            <Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <Field label={tr('grade')} required>
            <Select value={form.grade} onChange={(e) => setForm({ ...form, grade: Number(e.target.value) })}>
              {GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </Select>
          </Field>
          <Field label={tr('section')} required>
            <Select value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })}>
              {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          {form.grade >= 11 && (
            <Field label={tr('stream')}>
              <Select value={form.stream} onChange={(e) => setForm({ ...form, stream: e.target.value })}>
                <option value="">Select Stream</option>
                <option value="N">{tr('naturalScience')} (N)</option>
                <option value="S">{tr('socialScience')} (S)</option>
              </Select>
            </Field>
          )}
          <Field label={tr('gender')} required>
            <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'M' | 'F' })}>
              <option value="M">{tr('male')}</option>
              <option value="F">{tr('female')}</option>
            </Select>
          </Field>
          <Field label="Date of Birth (ISO)">
            <Input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
          </Field>
          <Field label={tr('academicYear')}>
            <Input value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
          </Field>
          <Field label="Guardian Name">
            <Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
          </Field>
          <Field label="Guardian Phone">
            <Input value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
          </Field>
          <Field label="Address">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="Emergency Contact">
            <Input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} />
          </Field>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{tr('cancel')}</Button>
            <Button type="submit" disabled={saving}>{saving ? tr('loading') : tr('save')}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={tr('confirmDelete')}
        message={`Permanently delete ${deleteTarget?.fullName} (${deleteTarget?.studentCode}) and associated attendance/marks? Consider archiving instead.`}
        confirmLabel={tr('delete')}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
