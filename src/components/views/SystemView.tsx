import React, { useCallback, useEffect, useState } from 'react';
import { Download, Upload, Database, ShieldCheck, Info } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { downloadJson } from '../../lib/exportUtils.ts';
import { ROLES, ROLE_LABELS, type UserRole } from '../../shared/constants.ts';
import { hasPermission } from '../../shared/rbac.ts';
import { HhsCrest } from '../HhsCrest.tsx';
import { Button, PageHeader, Panel, Select, StatusDot } from '../UI.tsx';

interface UserRow {
  id: number;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  lastLoginAt: string;
}

interface AuditRow {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entity: string;
  summary: string;
  createdAt: string;
}

interface BackupSnap {
  id: number;
  label: string;
  source: string;
  recordCounts: Record<string, number>;
  createdBy: string;
  createdAt: string;
}

export function SystemView() {
  const { tr, user, notify, bumpDataVersion, dataVersion } = useApp();
  const [tab, setTab] = useState<'migration' | 'users' | 'audit' | 'about'>('migration');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [snaps, setSnaps] = useState<BackupSnap[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: Record<string, number>; warnings: string[] } | null>(null);

  const isAdmin = hasPermission(user?.role, 'system', 'admin');

  const loadAll = useCallback(async () => {
    const [aRes, bRes] = await Promise.all([
      authFetch('/api/system/audit-logs?limit=80'),
      authFetch('/api/system/backups'),
    ]);
    if (aRes.ok) setAudits((await aRes.json()).data || []);
    if (bRes.ok) setSnaps((await bRes.json()).data || []);
    if (hasPermission(user?.role, 'users', 'read')) {
      const uRes = await authFetch('/api/users');
      if (uRes.ok) setUsers((await uRes.json()).data || []);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, dataVersion]);

  const handleBackupExport = async () => {
    try {
      const res = await authFetch('/api/system/backup/export');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      downloadJson(`hhsms-cloud-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
      notify('Full PostgreSQL backup exported.', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup failed', 'error');
    }
  };

  const handleV11Upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportResult(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await authFetch('/api/system/import-v11', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Import failed');
      setImportResult(json);
      notify('HHSMS v11 backup migrated into PostgreSQL!', 'success');
      bumpDataVersion();
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid HHSMS v11 JSON file', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    const res = await authFetch(`/api/users/${userId}`, { method: 'PATCH', body: JSON.stringify({ role }) });
    if (res.ok) {
      notify('User role updated.', 'success');
      await loadAll();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const handleSeed = async () => {
    const res = await authFetch('/api/system/seed', { method: 'POST' });
    const j = await res.json();
    if (res.ok) {
      notify(j.seeded ? 'Starter data initialized.' : 'Database already populated.', 'success');
      bumpDataVersion();
      await loadAll();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('system')}
        subtitle="HHSMS v11 migration wizard, full database backup, role-based access control & audit logs"
        actions={
          <div className="flex flex-wrap gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-white dark:bg-slate-900">
            {([
              ['migration', 'Backup & v11 Import'],
              ['users', 'Users & Roles'],
              ['audit', 'Audit Logs'],
              ['about', 'About HHS'],
            ] as const).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${tab === k ? 'bg-[#166534] text-white' : 'text-slate-600 dark:text-slate-300'}`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      />

      {tab === 'migration' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel title="Import Legacy HHSMS v11 Backup (JSON)" subtitle="Preserves students, AM/PM attendance, marks, subjects, assessment columns & stream settings">
            <div className="space-y-4 text-sm">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Upload the JSON backup file exported from HHSMS v11 (<code className="font-mono">localStorage[&quot;hh&quot;]</code>). Records are validated, deduplicated by student ID, and safely merged into Cloud SQL PostgreSQL.
              </p>
              <label className="flex items-center justify-center gap-2 px-4 py-6 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer hover:border-[#166534] transition-colors">
                <Upload className="w-5 h-5 text-[#166534]" />
                <span className="font-medium text-sm">{importing ? 'Importing into PostgreSQL...' : 'Select HHSMS v11 .json Backup File'}</span>
                <input type="file" accept=".json,application/json" onChange={handleV11Upload} disabled={!isAdmin || importing} className="sr-only" />
              </label>
              {!isAdmin && <p className="text-xs text-amber-700">Only Principal Administrators can run v11 imports.</p>}
              {importResult && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">Migration Completed</div>
                  <div>Students: {importResult.imported.students} · Attendance: {importResult.imported.attendance} · Marks: {importResult.imported.marks} · Subjects: {importResult.imported.subjects}</div>
                  {importResult.warnings.length > 0 && (
                    <div className="text-amber-700 mt-1">Warnings: {importResult.warnings.length}</div>
                  )}
                </div>
              )}
            </div>
          </Panel>

          <Panel
            title="Database Backup & Snapshots"
            actions={
              <div className="flex gap-2">
                {isAdmin && <Button variant="secondary" size="sm" onClick={handleSeed}><Database className="w-3.5 h-3.5" /> Seed Starter</Button>}
                <Button size="sm" onClick={handleBackupExport}><Download className="w-3.5 h-3.5" /> Export JSON</Button>
              </div>
            }
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {snaps.length === 0 ? (
                <div className="py-6 text-center text-slate-500">No backup snapshots recorded yet.</div>
              ) : (
                snaps.map((s) => (
                  <div key={s.id} className="py-2.5 flex justify-between gap-2">
                    <div>
                      <div className="font-medium">{s.label}</div>
                      <div className="text-slate-500">{s.source} · {s.createdBy}</div>
                    </div>
                    <span className="font-mono text-slate-400">{s.createdAt.slice(0, 10)}</span>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {tab === 'users' && (
        <Panel title="Role-Based Access Control (RBAC)" subtitle="Manage authorized school staff accounts and roles">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Name & Email</th>
                  <th className="py-2 px-3">Role</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3">Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{u.displayName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {isAdmin ? (
                        <Select value={u.role} onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)} className="text-xs py-1">
                          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r].en}</option>)}
                        </Select>
                      ) : (
                        <span className="text-xs">{ROLE_LABELS[u.role]?.en ?? u.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3"><StatusDot label={u.active ? 'Active' : 'Disabled'} tone={u.active ? 'success' : 'danger'} /></td>
                    <td className="py-2.5 pl-3 font-mono text-xs text-slate-500">{u.lastLoginAt.slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'audit' && (
        <Panel title="System Audit Logs" subtitle="Immutable trail of administrative mutations">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {audits.map((a) => (
              <div key={a.id} className="py-2.5 flex justify-between gap-4">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{a.action}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span>{a.summary}</span>
                  <div className="text-slate-500 mt-0.5">{a.actorEmail} ({a.actorRole}) · {a.entity}</div>
                </div>
                <span className="font-mono text-slate-400 whitespace-nowrap">{a.createdAt.slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'about' && (
        <Panel>
          <div className="space-y-6 max-w-2xl">
            <div className="flex items-center gap-4">
              <HhsCrest className="w-16 h-16 shrink-0" />
              <div>
                <h2 className="text-xl font-bold">{tr('schoolName')}</h2>
                <p className="text-sm text-slate-500">{tr('schoolLocation')} · {tr('govSchoolNotice')}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5"><Info className="w-4 h-4 text-[#166534]" /> {tr('visionTitle')}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{tr('visionText')}</p>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-[#166534]" /> {tr('missionTitle')}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{tr('missionText')}</p>
              </div>
            </div>
            <div className="text-xs text-slate-500 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div><span className="font-semibold text-slate-700 dark:text-slate-200">{tr('valuesTitle')}:</span> {tr('valuesText')}</div>
              <div>{tr('developerCredit')}</div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
