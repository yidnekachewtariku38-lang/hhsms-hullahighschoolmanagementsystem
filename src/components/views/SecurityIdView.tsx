import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Plus, Printer, QrCode, ShieldOff, ShieldCheck } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { HhsCrest } from '../HhsCrest.tsx';
import { Button, Field, Input, Modal, PageHeader, Panel, Select, StatusDot } from '../UI.tsx';

interface DigitalIdRow {
  id: number;
  holderType: string;
  holderCode: string;
  holderName: string;
  qrToken: string;
  issuedDate: string;
  expiryDate: string;
  status: string;
}

interface SecurityLogRow {
  id: number;
  logType: string;
  personCode: string;
  personName: string;
  purpose: string;
  gateName: string;
  severity: string;
  loggedAt: string;
  loggedBy: string;
}

function QrImage({ token }: { token: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(token, { width: 120, margin: 1 })
      .then(setSrc)
      .catch(() => {});
  }, [token]);
  if (!src) return <div className="w-20 h-20 bg-slate-100 rounded" />;
  return <img src={src} alt={token} className="w-20 h-20 rounded border border-slate-200 bg-white p-0.5" />;
}

export function SecurityIdView() {
  const { tr, notify, dataVersion } = useApp();
  const [ids, setIds] = useState<DigitalIdRow[]>([]);
  const [logs, setLogs] = useState<SecurityLogRow[]>([]);
  const [tab, setTab] = useState<'ids' | 'logs'>('ids');
  const [idModal, setIdModal] = useState(false);
  const [logModal, setLogModal] = useState(false);
  const [iForm, setIForm] = useState({ holderType: 'STUDENT', holderCode: '' });
  const [lForm, setLForm] = useState({ logType: 'GATE_ENTRY', personCode: '', personName: '', purpose: '', gateName: 'Main Gate', severity: 'LOW' });

  const load = useCallback(async () => {
    const res = await authFetch('/api/security');
    const json = await res.json();
    setIds(json.digitalIds || []);
    setLogs(json.logs || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const issueId = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/security/digital-ids/issue', { method: 'POST', body: JSON.stringify(iForm) });
    const j = await res.json();
    if (res.ok) {
      notify('Digital QR ID issued.', 'success');
      setIdModal(false);
      setIForm({ holderType: 'STUDENT', holderCode: '' });
      await load();
    } else {
      notify(j.error || 'Failed', 'error');
    }
  };

  const toggleId = async (row: DigitalIdRow) => {
    const next = row.status === 'ACTIVE' ? 'REVOKED' : 'ACTIVE';
    await authFetch(`/api/security/digital-ids/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    notify(`ID ${next}.`, 'info');
    await load();
  };

  const submitLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/security/logs', { method: 'POST', body: JSON.stringify(lForm) });
    if (res.ok) {
      notify('Security log recorded.', 'success');
      setLogModal(false);
      setLForm({ logType: 'GATE_ENTRY', personCode: '', personName: '', purpose: '', gateName: 'Main Gate', severity: 'LOW' });
      await load();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('security')}
        subtitle="Printable QR Digital ID cards, gate entry/exit logs, visitor register & safety incidents"
        actions={
          <>
            <div className="flex gap-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-white dark:bg-slate-900">
              <button onClick={() => setTab('ids')} className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${tab === 'ids' ? 'bg-[#166534] text-white' : ''}`}>Digital IDs</button>
              <button onClick={() => setTab('logs')} className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${tab === 'logs' ? 'bg-[#166534] text-white' : ''}`}>Gate & Visitor Logs</button>
            </div>
            {tab === 'ids' ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer className="w-3.5 h-3.5" /> Print Cards</Button>
                <Button size="sm" onClick={() => setIdModal(true)}><QrCode className="w-3.5 h-3.5" /> Issue QR ID</Button>
              </>
            ) : (
              <Button size="sm" onClick={() => setLogModal(true)}><Plus className="w-4 h-4" /> Log Entry</Button>
            )}
          </>
        }
      />

      {tab === 'ids' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ids.map((card) => (
            <div key={card.id} className="print-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="bg-[#166534] text-white px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HhsCrest className="w-7 h-7" />
                  <div>
                    <div className="text-xs font-bold leading-tight">{tr('schoolName')}</div>
                    <div className="text-[10px] text-emerald-100">{card.holderType} DIGITAL ID</div>
                  </div>
                </div>
                <span className="font-mono text-[10px] bg-white/15 px-1.5 py-0.5 rounded">{card.holderCode}</span>
              </div>
              <div className="p-4 flex items-center justify-between gap-3 flex-1">
                <div className="space-y-1 min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-slate-50 truncate">{card.holderName}</div>
                  <div className="text-[11px] text-slate-500 font-mono">Valid thru: {card.expiryDate}</div>
                  <StatusDot label={card.status} tone={card.status === 'ACTIVE' ? 'success' : 'danger'} />
                </div>
                <QrImage token={card.qrToken} />
              </div>
              <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] no-print">
                <span className="font-mono text-slate-400 truncate max-w-[140px]">{card.qrToken}</span>
                <button onClick={() => toggleId(card)} className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-rose-600 cursor-pointer">
                  {card.status === 'ACTIVE' ? <><ShieldOff className="w-3 h-3" /> Revoke</> : <><ShieldCheck className="w-3 h-3" /> Activate</>}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Panel title="Gate Entry / Exit & Visitor Register">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Person</th>
                  <th className="py-2 px-3">Purpose / Gate</th>
                  <th className="py-2 pl-3">Officer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">{l.loggedAt.slice(0, 16).replace('T', ' ')}</td>
                    <td className="py-2 px-3"><StatusDot label={l.logType} tone={l.logType === 'INCIDENT' ? 'danger' : l.logType === 'VISITOR' ? 'warning' : 'success'} /></td>
                    <td className="py-2 px-3 font-medium">{l.personName} {l.personCode && <span className="font-mono text-slate-400">({l.personCode})</span>}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{l.purpose || '—'} · {l.gateName}</td>
                    <td className="py-2 pl-3 text-slate-500">{l.loggedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Modal open={idModal} title="Issue Digital QR ID" onClose={() => setIdModal(false)}>
        <form onSubmit={issueId} className="space-y-3">
          <Field label="Holder Type">
            <Select value={iForm.holderType} onChange={(e) => setIForm({ ...iForm, holderType: e.target.value })}>
              <option value="STUDENT">STUDENT</option>
              <option value="STAFF">STAFF</option>
            </Select>
          </Field>
          <Field label="ID Code (e.g., HHS-0001 or HHS-T-001)" required>
            <Input required value={iForm.holderCode} onChange={(e) => setIForm({ ...iForm, holderCode: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setIdModal(false)}>{tr('cancel')}</Button><Button type="submit">Issue ID</Button></div>
        </form>
      </Modal>

      <Modal open={logModal} title="Log Gate Entry / Visitor / Incident" onClose={() => setLogModal(false)}>
        <form onSubmit={submitLog} className="space-y-3">
          <Field label="Log Type">
            <Select value={lForm.logType} onChange={(e) => setLForm({ ...lForm, logType: e.target.value })}>
              <option value="GATE_ENTRY">GATE_ENTRY</option>
              <option value="GATE_EXIT">GATE_EXIT</option>
              <option value="VISITOR">VISITOR</option>
              <option value="INCIDENT">INCIDENT</option>
            </Select>
          </Field>
          <Field label="Full Name" required><Input required value={lForm.personName} onChange={(e) => setLForm({ ...lForm, personName: e.target.value })} /></Field>
          <Field label="ID Code (Optional)"><Input value={lForm.personCode} onChange={(e) => setLForm({ ...lForm, personCode: e.target.value })} /></Field>
          <Field label="Purpose / Description"><Input value={lForm.purpose} onChange={(e) => setLForm({ ...lForm, purpose: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setLogModal(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
