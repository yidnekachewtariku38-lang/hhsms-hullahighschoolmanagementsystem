import React, { useCallback, useEffect, useState } from 'react';
import { Plus, BookOpenCheck } from 'lucide-react';
import { useApp } from '../AppContext.tsx';
import { authFetch } from '../../lib/firebase.ts';
import { formatDualDate } from '../../shared/ethiopianCalendar.ts';
import { Button, Field, Input, Modal, PageHeader, Panel, Select, SkeletonRows, StatusDot } from '../UI.tsx';

interface BookRow {
  id: number;
  isbn: string;
  title: string;
  author: string;
  category: string;
  gradeLevel: string;
  shelfLocation: string;
  totalCopies: number;
  availableCopies: number;
}

interface LoanRow {
  id: number;
  bookTitle: string;
  borrowerCode: string;
  borrowerName: string;
  borrowedDate: string;
  dueDate: string;
  status: string;
  holdNotes: string;
}

export function LibraryView() {
  const { lang, calendarMode, tr, notify, dataVersion } = useApp();
  const [books, setBooks] = useState<BookRow[]>([]);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [bookModal, setBookModal] = useState(false);
  const [loanModal, setLoanModal] = useState(false);
  const [bForm, setBForm] = useState({ isbn: '', title: '', author: '', category: 'Textbook', gradeLevel: 'All', shelfLocation: 'A-1', totalCopies: '10' });
  const [lForm, setLForm] = useState({ bookId: '', borrowerType: 'STUDENT', borrowerCode: '', borrowerName: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/library');
      const json = await res.json();
      setBooks(json.books || []);
      setLoans(json.loans || []);
      if (!lForm.bookId && json.books?.length) setLForm((f) => ({ ...f, bookId: String(json.books[0].id) }));
    } finally {
      setLoading(false);
    }
  }, [lForm.bookId]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  const addBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/library/books', { method: 'POST', body: JSON.stringify({ ...bForm, totalCopies: Number(bForm.totalCopies) }) });
    if (res.ok) {
      notify('Book added to catalog.', 'success');
      setBookModal(false);
      await load();
    } else {
      const j = await res.json();
      notify(j.error || 'Failed', 'error');
    }
  };

  const issueLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/library/loans', { method: 'POST', body: JSON.stringify({ ...lForm, bookId: Number(lForm.bookId) }) });
    const j = await res.json();
    if (res.ok) {
      notify('Book issued.', 'success');
      setLoanModal(false);
      await load();
    } else {
      notify(j.error || 'Failed', 'error');
    }
  };

  const updateLoan = async (id: number, status: 'RETURNED' | 'OVERDUE_HOLD') => {
    const holdNotes = status === 'OVERDUE_HOLD' ? 'Administrative hold placed — no monetary fine.' : '';
    await authFetch(`/api/library/loans/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, holdNotes }) });
    notify(`Loan marked ${status}.`, 'success');
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr('library')}
        subtitle={tr('libraryNoFinesNote')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setLoanModal(true)}>
              <BookOpenCheck className="w-3.5 h-3.5" /> Issue Book
            </Button>
            <Button size="sm" onClick={() => setBookModal(true)}>
              <Plus className="w-4 h-4" /> Add Book
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Book Catalog" subtitle={`${books.length} titles`}>
          {loading ? (
            <SkeletonRows rows={4} cols={4} />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {books.map((b) => (
                <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{b.title}</div>
                    <div className="text-xs text-slate-500">{b.author} · {b.isbn} · Shelf {b.shelfLocation}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusDot label={`${b.availableCopies}/${b.totalCopies} avail`} tone={b.availableCopies > 0 ? 'success' : 'warning'} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Borrowing & Overdue Holds" subtitle="Administrative hold workflow (No Fines)">
          {loading ? (
            <SkeletonRows rows={4} cols={3} />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {loans.map((l) => (
                <div key={l.id} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-medium">{l.bookTitle}</div>
                      <div className="text-xs text-slate-500">{l.borrowerName} ({l.borrowerCode}) · Due {formatDualDate(l.dueDate, lang, calendarMode)}</div>
                    </div>
                    <StatusDot label={l.status} tone={l.status === 'RETURNED' ? 'success' : l.status === 'OVERDUE_HOLD' ? 'danger' : 'info'} />
                  </div>
                  {l.status !== 'RETURNED' && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => updateLoan(l.id, 'RETURNED')}>Return</Button>
                      {l.status !== 'OVERDUE_HOLD' && (
                        <Button size="sm" variant="ghost" onClick={() => updateLoan(l.id, 'OVERDUE_HOLD')}>Place Hold</Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Modal open={bookModal} title="Add Library Book" onClose={() => setBookModal(false)}>
        <form onSubmit={addBook} className="space-y-3">
          <Field label="ISBN" required><Input required value={bForm.isbn} onChange={(e) => setBForm({ ...bForm, isbn: e.target.value })} /></Field>
          <Field label="Title" required><Input required value={bForm.title} onChange={(e) => setBForm({ ...bForm, title: e.target.value })} /></Field>
          <Field label="Author" required><Input required value={bForm.author} onChange={(e) => setBForm({ ...bForm, author: e.target.value })} /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Grade"><Input value={bForm.gradeLevel} onChange={(e) => setBForm({ ...bForm, gradeLevel: e.target.value })} /></Field>
            <Field label="Shelf"><Input value={bForm.shelfLocation} onChange={(e) => setBForm({ ...bForm, shelfLocation: e.target.value })} /></Field>
            <Field label="Copies"><Input type="number" min="1" value={bForm.totalCopies} onChange={(e) => setBForm({ ...bForm, totalCopies: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setBookModal(false)}>{tr('cancel')}</Button><Button type="submit">{tr('save')}</Button></div>
        </form>
      </Modal>

      <Modal open={loanModal} title="Issue Book to Student / Staff" onClose={() => setLoanModal(false)}>
        <form onSubmit={issueLoan} className="space-y-3">
          <Field label="Book" required>
            <Select required value={lForm.bookId} onChange={(e) => setLForm({ ...lForm, bookId: e.target.value })}>
              {books.filter((b) => b.availableCopies > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} avail)</option>)}
            </Select>
          </Field>
          <Field label="Borrower Type">
            <Select value={lForm.borrowerType} onChange={(e) => setLForm({ ...lForm, borrowerType: e.target.value })}>
              <option value="STUDENT">STUDENT</option>
              <option value="STAFF">STAFF</option>
            </Select>
          </Field>
          <Field label="Borrower ID Code" required><Input required value={lForm.borrowerCode} onChange={(e) => setLForm({ ...lForm, borrowerCode: e.target.value })} placeholder="HHS-0001" /></Field>
          <Field label="Borrower Full Name" required><Input required value={lForm.borrowerName} onChange={(e) => setLForm({ ...lForm, borrowerName: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setLoanModal(false)}>{tr('cancel')}</Button><Button type="submit">Issue</Button></div>
        </form>
      </Modal>
    </div>
  );
}
