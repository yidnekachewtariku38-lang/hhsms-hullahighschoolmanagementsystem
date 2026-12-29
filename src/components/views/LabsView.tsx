import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatDualDate, todayIso } from '../../shared/ethiopianCalendar.ts';
import { Button, Field, Input, Modal, PageHeader, Panel, Select, StatusDot } from '../UI.tsx';

interface LabRow {
  id: number;
  labCode: string;
  name: string;
  labType: string;
  roomNumber: string;
  capacity: number;
  technicianName: string;
  status: string;
}

interface ResourceRow {
  id: number;
  labId: number;
  name: string;
  resourceType: string;
  quantity: number;
  unit: string;
  condition: string;
}

interface SessionRow {
  id: number;
  labId: number;
  title: string;
  classLabel: string;
  teacherName: string;
  sessionDate: string;
  periodTime: string;
}

interface IncidentRow {
  id: number;
  labId: number;
  incidentDate: string;
  severity: string;
  summary: string;
  resolved: boolean;
}

export function LabsView() {
  const { lang, calendarMode, tr, notify, dataVersion } = useApp();
  const [labs, setLabs] = useState<LabRow[]>([]);
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [modal, setModal] = useState<'resource' | 'session' | 'incident' | null>(null);
  const [labId, setLabId] = useState('');
  const [rForm, setRForm] = useState({ name: '', resourceType: 'EQUIPMENT', quantity: '1', unit: 'pcs', safetyNote: '' });
  const [sForm, setSForm] = useState({ title: '', classLabel: '11A-N', teacherName: '', sessionDate: todayIso(), periodTime: '09:30 - 10:30' });
  const [iForm, setIForm] = useState({ severity: 'LOW', summary: '', actionTaken: '' });

  const load = useCallback(async () => {
    const res = await authFetch('/api/labs');
    const json = await res.json();
    setLabs(json.labs || []);
    setResources(json.resources || []);
    setSessions(json.sessions || []);
    setIncidents(json.incidents || []);
    if (!labId && json.labs?.length) setLabId(String(json.labs[0].id));
  }, [labId]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const submitResource = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/labs/resources', { method: 'POST', body: JSON.stringify({ ...rForm, labId: Number(labId), quantity: Number(rForm.quantity) }) });
    if (res.ok) {
      notify('Resource added.', 'success');
      setModal(null);
      await load();
    }
  };

  const submitSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/labs/sessions', { method: 'POST', body: JSON.stringify({ ...sForm, labId: Number(labId) }) });
    if (res.ok) {
      notify('Lab session scheduled.', 'success');
      setModal(null);
      await load();
    }
  };

  const submitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/labs/incidents', { method: 'POST', body: JSON.stringify({ ...iForm, labId: Number(labId) }) });
    if (res.ok) {
      notify('Safety incident logged.', 'warning');
      setModal(null);
      await load();
    }
  };

  const labName = (id: number) => labs.find((l) => l.id === id)?.name ?? `Lab #${id}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('labs')}
        subtitle="Physics, Chemistry, Biology & ICT labs, equipment, schedules, and safety logs"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModal('session')}><Plus className="w-3.5 h-3.5" /> Schedule</Button>
            <Button variant="secondary" size="sm" onClick={() => setModal('incident')}>Report Incident</Button>
            <Button size="sm" onClick={() => setModal('resource')}><Plus className="w-4 h-4" /> Add Equipment</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {labs.map((l) => (
          <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-slate-500">{l.labCode}</span>
              <StatusDot label={l.status} tone={l.status === 'OPERATIONAL' ? 'success' : 'warning'} />
            </div>
            <div className="font-semibold text-sm">{l.name}</div>
            <div className="text-xs text-slate-500">{l.roomNumber} · Cap {l.capacity} · {l.technicianName}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title="Equipment & Chemicals">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {resources.map((r) => (
              <div key={r.id} className="py-2 flex justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-100">{r.name}</div>
                  <div className="text-slate-500">{labName(r.labId)} · {r.resourceType}</div>
                </div>
                <span className="font-mono font-semibold">{r.quantity} {r.unit}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Scheduled Lab Sessions">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {sessions.map((s) => (
              <div key={s.id} className="py-2">
                <div className="font-medium text-slate-800 dark:text-slate-100">{s.title}</div>
                <div className="text-slate-500">{labName(s.labId)} · {s.classLabel} · {s.teacherName}</div>
                <div className="text-slate-400 mt-0.5 tabular-nums">{formatDualDate(s.sessionDate, lang, calendarMode)} · {s.periodTime}</div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Safety Incidents">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {incidents.map((inc) => (
              <div key={inc.id} className="py-2 space-y-1">
                <div className="flex items-center justify-between">
                  <StatusDot label={inc.resolved ? 'RESOLVED' : inc.severity} tone={inc.resolved ? 'success' : inc.severity === 'HIGH' || inc.severity === 'CRITICAL' ? 'danger' : 'warning'} />
                  <span className="text-slate-400 tabular-nums">{formatDualDate(inc.incidentDate, lang, calendarMode)}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-200">{inc.summary}</div>
                {!inc.resolved && (
                  <button
                    onClick={async () => { await authFetch(`/api/labs/incidents/${inc.id}/resolve`, { method: 'PATCH' }); notify('Marked resolved.', 'success'); await load(); }}
                    className="inline-flex items-center gap-1 text-[#166534] dark:text-emerald-400 font-medium cursor-pointer"
                  >
                    <CheckCircle className="w-3 h-3" /> Resolve
                  </button>
                )}
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Modal open={modal !== null} title={modal === 'resource' ? 'Add Lab Equipment' : modal === 'session' ? 'Schedule Lab Session' : 'Report Safety Incident'} onClose={() => setModal(null)}>
        {modal === 'resource' && (
          <form onSubmit={submitResource} className="space-y-3">
            <Field label="Laboratory"><Select value={labId} onChange={(e) => setLabId(e.target.value)}>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            <Field label="Name" required><Input required value={rForm.name} onChange={(e) => setRForm({ ...rForm, name: e.target.value })} /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Type"><Select value={rForm.resourceType} onChange={(e) => setRForm({ ...rForm, resourceType: e.target.value })}><option value="EQUIPMENT">EQUIPMENT</option><option value="CHEMICAL">CHEMICAL</option><option value="COMPUTER">COMPUTER</option></Select></Field>
              <Field label="Qty"><Input type="number" min="0" value={rForm.quantity} onChange={(e) => setRForm({ ...rForm, quantity: e.target.value })} /></Field>
              <Field label="Unit"><Input value={rForm.unit} onChange={(e) => setRForm({ ...rForm, unit: e.target.value })} /></Field>
            </div>
            <Field label="Safety Note"><Input value={rForm.safetyNote} onChange={(e) => setRForm({ ...rForm, safetyNote: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
          </form>
        )}
        {modal === 'session' && (
          <form onSubmit={submitSession} className="space-y-3">
            <Field label="Laboratory"><Select value={labId} onChange={(e) => setLabId(e.target.value)}>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            <Field label="Experiment / Title" required><Input required value={sForm.title} onChange={(e) => setSForm({ ...sForm, title: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Class" required><Input required value={sForm.classLabel} onChange={(e) => setSForm({ ...sForm, classLabel: e.target.value })} /></Field>
              <Field label="Teacher" required><Input required value={sForm.teacherName} onChange={(e) => setSForm({ ...sForm, teacherName: e.target.value })} /></Field>
              <Field label="Date" required><Input type="date" required value={sForm.sessionDate} onChange={(e) => setSForm({ ...sForm, sessionDate: e.target.value })} /></Field>
              <Field label="Period"><Input value={sForm.periodTime} onChange={(e) => setSForm({ ...sForm, periodTime: e.target.value })} /></Field>
            </div>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
          </form>
        )}
        {modal === 'incident' && (
          <form onSubmit={submitIncident} className="space-y-3">
            <Field label="Laboratory"><Select value={labId} onChange={(e) => setLabId(e.target.value)}>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            <Field label="Severity"><Select value={iForm.severity} onChange={(e) => setIForm({ ...iForm, severity: e.target.value })}><option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="CRITICAL">CRITICAL</option></Select></Field>
            <Field label="Summary" required><Input required value={iForm.summary} onChange={(e) => setIForm({ ...iForm, summary: e.target.value })} /></Field>
            <Field label="Action Taken"><Input value={iForm.actionTaken} onChange={(e) => setIForm({ ...iForm, actionTaken: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
