import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Edit2, Trash2, Download } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { hasPermission } from '../../shared/rbac.ts';
import { downloadCsv, downloadExcel } from '../../lib/exportUtils.ts';
import { Button, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface StaffRow {
  id: number;
  staffCode: string;
  fullName: string;
  gender: 'M' | 'F';
  roleTitle: string;
  department: string;
  assignedSubjects: string;
  assignedClasses: string;
  phone: string;
  email: string;
  qualification: string;
  employmentStatus: 'ACTIVE' | 'ON_LEAVE' | 'ARCHIVED';
}

const EMPTY_STAFF = {
  staffCode: '',
  fullName: '',
  gender: 'M' as 'M' | 'F',
  roleTitle: 'Teacher',
  department: 'Natural Science',
  assignedSubjects: '',
  assignedClasses: '',
  phone: '',
  email: '',
  qualification: 'BSc',
  employmentStatus: 'ACTIVE' as 'ACTIVE' | 'ON_LEAVE' | 'ARCHIVED',
};

export function StaffView() {
  const { tr, user, notify, dataVersion } = useApp();
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [form, setForm] = useState(EMPTY_STAFF);
  const [delTarget, setDelTarget] = useState<StaffRow | null>(null);

  const canWrite = hasPermission(user?.role, 'staff', 'write');
  const canDelete = hasPermission(user?.role, 'staff', 'delete');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/staff${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setRows(json.data || []);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load staff', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, q]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch(editing ? `/api/staff/${editing.id}` : '/api/staff', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({ ...form, staffCode: form.staffCode.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      notify(editing ? 'Staff updated.' : 'Staff member added.', 'success');
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleDelete = async () => {
    if (!delTarget) return;
    await authFetch(`/api/staff/${delTarget.id}`, { method: 'DELETE' });
    setDelTarget(null);
    notify('Staff record removed.', 'success');
    await load();
  };

  const cols = ['staffCode', 'fullName', 'roleTitle', 'department', 'assignedSubjects', 'assignedClasses', 'qualification', 'phone', 'employmentStatus'];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('staff')}
        subtitle={`${rows.length} staff members`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => downloadCsv('hhsms-staff.csv', cols, rows as unknown as Array<Record<string, unknown>>)}>
              <Download className="w-3.5 h-3.5" /> CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => downloadExcel('hhsms-staff.xlsx', 'Staff', cols, rows as unknown as Array<Record<string, unknown>>)}>
              <Download className="w-3.5 h-3.5" /> Excel
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => { setEditing(null); setForm(EMPTY_STAFF); setModalOpen(true); }}>
                <Plus className="w-4 h-4" /> {tr('add')}
              </Button>
            )}
          </>
        }
      />

      <Panel>
        <div className="mb-4 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <Input placeholder="Search name, code, or role..." value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        {loading ? (
          <SkeletonRows rows={5} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState title={tr('noData')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 px-3">Full Name</th>
                  <th className="py-2.5 px-3">Role / Dept</th>
                  <th className="py-2.5 px-3">Subjects & Classes</th>
                  <th className="py-2.5 px-3">Contact</th>
                  <th className="py-2.5 px-3">Status</th>
                  {(canWrite || canDelete) && <th className="py-2.5 pl-3 text-right">{tr('actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {rows.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono text-xs">{st.staffCode}</td>
                    <td className="py-2.5 px-3 font-medium">
                      <div>{st.fullName}</div>
                      <div className="text-xs text-slate-500">{st.qualification}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <div className="font-medium">{st.roleTitle}</div>
                      <div className="text-slate-500">{st.department}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <div>{st.assignedSubjects || '—'}</div>
                      <div className="text-slate-500">{st.assignedClasses || '—'}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono">{st.phone || '—'}</td>
                    <td className="py-2.5 px-3">
                      <StatusDot
                        label={st.employmentStatus}
                        tone={st.employmentStatus === 'ACTIVE' ? 'success' : st.employmentStatus === 'ON_LEAVE' ? 'warning' : 'neutral'}
                      />
                    </td>
                    {(canWrite || canDelete) && (
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        {canWrite && (
                          <button onClick={() => { setEditing(st); setForm({ ...st }); setModalOpen(true); }} className="p-1.5 text-slate-500 hover:text-emerald-700 cursor-pointer">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button onClick={() => setDelTarget(st)} className="p-1.5 text-slate-500 hover:text-rose-600 cursor-pointer">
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
        )}
      </Panel>

      <Modal open={modalOpen} title={editing ? `Edit ${editing.staffCode}` : 'Add Teacher / Staff'} onClose={() => setModalOpen(false)} size="lg">
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Staff Code (auto if blank)">
            <Input value={form.staffCode} onChange={(e) => setForm({ ...form, staffCode: e.target.value })} placeholder="HHS-T-009" />
          </Field>
          <Field label="Full Name" required>
            <Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <Field label="Role Title" required>
            <Input required value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} />
          </Field>
          <Field label="Department">
            <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
          </Field>
          <Field label="Assigned Subjects">
            <Input value={form.assignedSubjects} onChange={(e) => setForm({ ...form, assignedSubjects: e.target.value })} />
          </Field>
          <Field label="Assigned Classes">
            <Input value={form.assignedClasses} onChange={(e) => setForm({ ...form, assignedClasses: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Qualification">
            <Input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
          </Field>
          <Field label="Status">
            <Select value={form.employmentStatus} onChange={(e) => setForm({ ...form, employmentStatus: e.target.value as StaffRow['employmentStatus'] })}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="ON_LEAVE">ON_LEAVE</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </Select>
          </Field>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{tr('cancel')}</Button>
            <Button type="submit">{tr('save')}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(delTarget)}
        title={tr('confirmDelete')}
        message={`Delete ${delTarget?.fullName} (${delTarget?.staffCode})?`}
        confirmLabel={tr('delete')}
        onConfirm={handleDelete}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}
