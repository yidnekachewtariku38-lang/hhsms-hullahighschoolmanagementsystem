import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Printer, FileText } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatDualDate } from '../../shared/ethiopianCalendar.ts';
import { HhsCrest } from '../HhsCrest.tsx';
import { Button, Field, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface RegRecord {
  id: number;
  studentId: number;
  studentCode: string;
  studentName: string;
  recordType: string;
  academicYear: string;
  fromGrade: number | null;
  toGrade: number | null;
  effectiveDate: string;
  documentRef: string;
  notes: string;
}

interface TranscriptData {
  student: { studentCode: string; fullName: string; grade: number; section: string; stream: string; gender: string; academicYear: string };
  subjectResults: Array<{ subjectCode: string; nameEn: string; nameAm: string; sem1Score: number | null; sem2Score: number | null; annualAverage: number; passed: boolean }>;
  history: Array<{ recordType: string; effectiveDate: string; documentRef: string; notes: string }>;
}

export function RegistrarView() {
  const { lang, calendarMode, tr, notify, dataVersion } = useApp();
  const [records, setRecords] = useState<RegRecord[]>([]);
  const [students, setStudents] = useState<Array<{ id: number; studentCode: string; fullName: string; grade: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptData | null>(null);
  const [form, setForm] = useState({ studentId: '', recordType: 'PROMOTION', fromGrade: '', toGrade: '', academicYear: '2018 EC', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, sRes] = await Promise.all([
        authFetch('/api/registrar/records'),
        authFetch('/api/students?pageSize=200&archived=all'),
      ]);
      const rJson = await rRes.json();
      const sJson = await sRes.json();
      setRecords(rJson.data || []);
      setStudents(sJson.data || []);
      if (!form.studentId && sJson.data?.length) setForm((f) => ({ ...f, studentId: String(sJson.data[0].id) }));
    } finally {
      setLoading(false);
    }
  }, [form.studentId]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/registrar/records', {
      method: 'POST',
      body: JSON.stringify({
        studentId: Number(form.studentId),
        recordType: form.recordType,
        fromGrade: form.fromGrade ? Number(form.fromGrade) : null,
        toGrade: form.toGrade ? Number(form.toGrade) : null,
        academicYear: form.academicYear,
        notes: form.notes,
      }),
    });
    if (res.ok) {
      notify('Registrar event recorded.', 'success');
      setModalOpen(false);
      await load();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const openTranscript = async (studentId: number) => {
    const res = await authFetch(`/api/registrar/transcript/${studentId}`);
    if (res.ok) setTranscript(await res.json());
    else notify('Could not generate transcript.', 'error');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('registrar')}
        subtitle="Admissions, promotions, transfers, graduation & printable official transcripts"
        actions={
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-4 h-4" /> Record Event
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title="Official Registrar Ledger" className="lg:col-span-2">
          {loading ? (
            <SkeletonRows rows={5} cols={5} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-semibold text-slate-500">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 px-3">Student</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3">Ref</th>
                    <th className="py-2 pl-3 text-right">Transcript</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {records.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 text-xs tabular-nums">{formatDualDate(r.effectiveDate, lang, calendarMode)}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-xs sm:text-sm">{r.studentName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{r.studentCode}</div>
                      </td>
                      <td className="py-2 px-3 text-xs">
                        <StatusDot label={`${r.recordType}${r.toGrade ? ` → G${r.toGrade}` : ''}`} tone={r.recordType === 'PROMOTION' || r.recordType === 'GRADUATION' ? 'success' : 'info'} />
                      </td>
                      <td className="py-2 px-3 font-mono text-xs">{r.documentRef}</td>
                      <td className="py-2 pl-3 text-right">
                        <button onClick={() => openTranscript(r.studentId)} className="inline-flex items-center gap-1 text-xs font-medium text-[#166534] dark:text-emerald-400 hover:underline cursor-pointer">
                          <FileText className="w-3.5 h-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Generate Student Transcript">
          <div className="space-y-3 text-xs">
            <p className="text-slate-500">Select any student to inspect or print their official Hulla High School academic transcript.</p>
            <Select id="transcript-select" onChange={(e) => { if (e.target.value) void openTranscript(Number(e.target.value)); }} defaultValue="">
              <option value="">Choose student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.studentCode} — {s.fullName} (G{s.grade})</option>
              ))}
            </Select>
          </div>
        </Panel>
      </div>

      <Modal open={modalOpen} title="Record Registrar Action" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-3">
          <Field label="Student" required>
            <Select required value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
              {students.map((s) => <option key={s.id} value={s.id}>{s.studentCode} — {s.fullName}</option>)}
            </Select>
          </Field>
          <Field label="Record Type" required>
            <Select value={form.recordType} onChange={(e) => setForm({ ...form, recordType: e.target.value })}>
              <option value="ADMISSION">ADMISSION</option>
              <option value="PROMOTION">PROMOTION</option>
              <option value="TRANSFER_IN">TRANSFER_IN</option>
              <option value="TRANSFER_OUT">TRANSFER_OUT</option>
              <option value="GRADUATION">GRADUATION</option>
              <option value="WITHDRAWAL">WITHDRAWAL</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From Grade"><Input type="number" min={9} max={12} value={form.fromGrade} onChange={(e) => setForm({ ...form, fromGrade: e.target.value })} /></Field>
            <Field label="To Grade"><Input type="number" min={9} max={12} value={form.toGrade} onChange={(e) => setForm({ ...form, toGrade: e.target.value })} /></Field>
          </div>
          <Field label="Notes"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(transcript)} title="Official Academic Transcript" onClose={() => setTranscript(null)} size="lg">
        {transcript && (
          <div className="space-y-5 print-card">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <HhsCrest className="w-12 h-12" />
                <div>
                  <div className="font-bold text-lg">{tr('schoolName')}</div>
                  <div className="text-xs text-slate-500">{tr('schoolLocation')} · Government Secondary School</div>
                </div>
              </div>
              <Button size="sm" variant="secondary" className="no-print" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div><span className="text-slate-500">Student:</span> <div className="font-semibold">{transcript.student.fullName}</div></div>
              <div><span className="text-slate-500">ID Code:</span> <div className="font-mono font-semibold">{transcript.student.studentCode}</div></div>
              <div><span className="text-slate-500">Grade / Sec:</span> <div className="font-semibold">{transcript.student.grade}{transcript.student.section} {transcript.student.stream && `(${transcript.student.stream})`}</div></div>
              <div><span className="text-slate-500">Year:</span> <div className="font-semibold">{transcript.student.academicYear}</div></div>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-y border-slate-300 dark:border-slate-700 text-left">
                  <th className="py-2">Subject</th>
                  <th className="py-2 text-right">Sem 1</th>
                  <th className="py-2 text-right">Sem 2</th>
                  <th className="py-2 text-right">Average</th>
                  <th className="py-2 pl-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transcript.subjectResults.length === 0 ? (
                  <tr><td colSpan={5} className="py-4 text-center text-slate-500">No marks recorded yet for this student.</td></tr>
                ) : (
                  transcript.subjectResults.map((sr) => (
                    <tr key={sr.subjectCode}>
                      <td className="py-2 font-medium">{sr.nameEn} / {sr.nameAm}</td>
                      <td className="py-2 text-right tabular-nums">{sr.sem1Score ?? '—'}</td>
                      <td className="py-2 text-right tabular-nums">{sr.sem2Score ?? '—'}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">{sr.annualAverage}</td>
                      <td className="py-2 pl-3"><StatusDot label={sr.passed ? 'PASS' : 'BELOW 50%'} tone={sr.passed ? 'success' : 'danger'} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
