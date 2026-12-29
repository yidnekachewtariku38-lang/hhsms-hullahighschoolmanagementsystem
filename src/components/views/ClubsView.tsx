import React, { useCallback, useEffect, useState } from 'react';
import { Plus, UserPlus } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatDualDate } from '../../shared/ethiopianCalendar.ts';
import { Button, Field, Input, Modal, PageHeader, Panel, Select } from '../UI.tsx';

interface ClubRow {
  id: number;
  clubCode: string;
  name: string;
  category: string;
  advisorName: string;
  meetingSchedule: string;
  description: string;
}

interface MemberRow {
  id: number;
  clubId: number;
  studentCode: string;
  studentName: string;
  grade: number;
  section: string;
  memberRole: string;
}

interface ActivityRow {
  id: number;
  clubId: number;
  title: string;
  activityDate: string;
  participantsCount: number;
  summary: string;
}

export function ClubsView() {
  const { lang, calendarMode, tr, notify, dataVersion } = useApp();
  const [clubs, setClubs] = useState<ClubRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [modal, setModal] = useState<'club' | 'member' | 'activity' | null>(null);
  const [cForm, setCForm] = useState({ name: '', category: 'Academic', advisorName: '', meetingSchedule: 'Friday 15:30', description: '' });
  const [mForm, setMForm] = useState({ clubId: '', studentCode: '', memberRole: 'Member' });
  const [aForm, setAForm] = useState({ clubId: '', title: '', participantsCount: '20', summary: '' });

  const load = useCallback(async () => {
    const res = await authFetch('/api/clubs');
    const json = await res.json();
    setClubs(json.clubs || []);
    setMembers(json.memberships || []);
    setActivities(json.activities || []);
    if (!mForm.clubId && json.clubs?.length) {
      const idStr = String(json.clubs[0].id);
      setMForm((f) => ({ ...f, clubId: idStr }));
      setAForm((f) => ({ ...f, clubId: idStr }));
    }
  }, [mForm.clubId]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const submitClub = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/clubs', { method: 'POST', body: JSON.stringify(cForm) });
    if (res.ok) { notify('Club created.', 'success'); setModal(null); await load(); }
  };

  const submitMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/clubs/memberships', { method: 'POST', body: JSON.stringify({ ...mForm, clubId: Number(mForm.clubId) }) });
    const j = await res.json();
    if (res.ok) { notify('Member enrolled.', 'success'); setModal(null); await load(); }
    else notify(j.error || 'Failed', 'error');
  };

  const submitActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/clubs/activities', { method: 'POST', body: JSON.stringify({ ...aForm, clubId: Number(aForm.clubId), participantsCount: Number(aForm.participantsCount) }) });
    if (res.ok) { notify('Activity logged.', 'success'); setModal(null); await load(); }
  };

  const clubName = (id: number) => clubs.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('clubs')}
        subtitle="Student societies, advisors, memberships & co-curricular activities"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModal('activity')}><Plus className="w-3.5 h-3.5" /> Log Activity</Button>
            <Button variant="secondary" size="sm" onClick={() => setModal('member')}><UserPlus className="w-3.5 h-3.5" /> Enroll Member</Button>
            <Button size="sm" onClick={() => setModal('club')}><Plus className="w-4 h-4" /> New Club</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {clubs.map((c) => {
          const count = members.filter((m) => m.clubId === c.id).length;
          return (
            <div key={c.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
              <div className="flex justify-between text-xs text-slate-500">
                <span>{c.category}</span>
                <span className="font-semibold text-[#166534] dark:text-emerald-400">{count} members</span>
              </div>
              <h3 className="font-bold text-base">{c.name}</h3>
              <p className="text-xs text-slate-500">{c.description}</p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                Advisor: {c.advisorName || 'TBD'} · {c.meetingSchedule}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Active Memberships">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {members.map((m) => (
              <div key={m.id} className="py-2 flex justify-between">
                <div>
                  <span className="font-medium">{m.studentName}</span> ({m.studentCode} · G{m.grade}{m.section})
                  <div className="text-slate-500">{clubName(m.clubId)}</div>
                </div>
                <span className="font-medium text-slate-600 dark:text-slate-300">{m.memberRole}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Recent Co-Curricular Activities">
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {activities.map((a) => (
              <div key={a.id} className="py-2">
                <div className="flex justify-between font-medium">
                  <span>{a.title}</span>
                  <span className="text-slate-400 tabular-nums">{formatDualDate(a.activityDate, lang, calendarMode)}</span>
                </div>
                <div className="text-slate-500">{clubName(a.clubId)} · {a.participantsCount} participants</div>
                {a.summary && <p className="text-slate-500 mt-0.5">{a.summary}</p>}
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Modal open={modal !== null} title={modal === 'club' ? 'Create Club' : modal === 'member' ? 'Enroll Student in Club' : 'Log Club Activity'} onClose={() => setModal(null)}>
        {modal === 'club' && (
          <form onSubmit={submitClub} className="space-y-3">
            <Field label="Club Name" required><Input required value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} /></Field>
            <Field label="Category"><Input value={cForm.category} onChange={(e) => setCForm({ ...cForm, category: e.target.value })} /></Field>
            <Field label="Advisor"><Input value={cForm.advisorName} onChange={(e) => setCForm({ ...cForm, advisorName: e.target.value })} /></Field>
            <Field label="Schedule"><Input value={cForm.meetingSchedule} onChange={(e) => setCForm({ ...cForm, meetingSchedule: e.target.value })} /></Field>
            <Field label="Description"><Input value={cForm.description} onChange={(e) => setCForm({ ...cForm, description: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
          </form>
        )}
        {modal === 'member' && (
          <form onSubmit={submitMember} className="space-y-3">
            <Field label="Club"><Select value={mForm.clubId} onChange={(e) => setMForm({ ...mForm, clubId: e.target.value })}>{clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Student Code (e.g. HHS-0001)" required><Input required value={mForm.studentCode} onChange={(e) => setMForm({ ...mForm, studentCode: e.target.value })} /></Field>
            <Field label="Role"><Input value={mForm.memberRole} onChange={(e) => setMForm({ ...mForm, memberRole: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">Enroll</Button></div>
          </form>
        )}
        {modal === 'activity' && (
          <form onSubmit={submitActivity} className="space-y-3">
            <Field label="Club"><Select value={aForm.clubId} onChange={(e) => setAForm({ ...aForm, clubId: e.target.value })}>{clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Activity Title" required><Input required value={aForm.title} onChange={(e) => setAForm({ ...aForm, title: e.target.value })} /></Field>
            <Field label="Participants Count"><Input type="number" min="0" value={aForm.participantsCount} onChange={(e) => setAForm({ ...aForm, participantsCount: e.target.value })} /></Field>
            <Field label="Summary"><Input value={aForm.summary} onChange={(e) => setAForm({ ...aForm, summary: e.target.value })} /></Field>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
