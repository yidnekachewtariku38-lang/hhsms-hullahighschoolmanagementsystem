import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { getDb } from '../../src/db/index.ts';
import {
  libraryBooks,
  libraryLoans,
  labs,
  labResources,
  labSessions,
  labIncidents,
  digitalIds,
  securityLogs,
  students,
  staff,
  clubs,
  clubMemberships,
  clubActivities,
} from '../../src/db/schema.ts';
import { requirePermission } from '../../src/middleware/auth.ts';
import { shiftIsoDays, todayIso } from '../../src/shared/ethiopianCalendar.ts';
import { logAudit, notifyChange } from '../audit.ts';

export const campusRouter = Router();

// --- LIBRARY (ZERO MONETARY FINES — administrative hold workflow only) ---
campusRouter.get('/library', requirePermission('library', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [books, loans] = await Promise.all([
      db.select().from(libraryBooks).orderBy(asc(libraryBooks.title)),
      db
        .select({
          id: libraryLoans.id,
          bookId: libraryLoans.bookId,
          bookTitle: libraryBooks.title,
          isbn: libraryBooks.isbn,
          borrowerType: libraryLoans.borrowerType,
          borrowerCode: libraryLoans.borrowerCode,
          borrowerName: libraryLoans.borrowerName,
          borrowedDate: libraryLoans.borrowedDate,
          dueDate: libraryLoans.dueDate,
          returnedDate: libraryLoans.returnedDate,
          status: libraryLoans.status,
          holdNotes: libraryLoans.holdNotes,
        })
        .from(libraryLoans)
        .innerJoin(libraryBooks, eq(libraryLoans.bookId, libraryBooks.id))
        .orderBy(desc(libraryLoans.borrowedDate), desc(libraryLoans.id)),
    ]);
    res.json({ books, loans });
  } catch (err) {
    console.error('GET /library failed:', err);
    res.status(500).json({ error: 'Failed to load library data.' });
  }
});

campusRouter.post('/library/books', requirePermission('library', 'write'), async (req, res) => {
  const schema = z.object({
    isbn: z.string().min(3).max(40),
    title: z.string().min(2).max(200),
    author: z.string().min(2).max(160),
    category: z.string().max(80).default('Textbook'),
    gradeLevel: z.string().max(20).default('All'),
    shelfLocation: z.string().max(40).default('A-1'),
    totalCopies: z.coerce.number().int().min(1).default(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid book details.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(libraryBooks)
      .values({ ...parsed.data, availableCopies: parsed.data.totalCopies })
      .returning();
    await logAudit({ user: req.user, action: 'CREATE_BOOK', entity: 'library', entityId: created.isbn, summary: `Cataloged book "${created.title}"` });
    notifyChange('library', 'book_create', req.user?.displayName || 'User', created.title);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /library/books failed:', err);
    res.status(500).json({ error: 'Failed to add book (ISBN may already exist).' });
  }
});

campusRouter.post('/library/loans', requirePermission('library', 'write'), async (req, res) => {
  const schema = z.object({
    bookId: z.coerce.number().int().positive(),
    borrowerType: z.enum(['STUDENT', 'STAFF']).default('STUDENT'),
    borrowerCode: z.string().min(2).max(40),
    borrowerName: z.string().min(2).max(160),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid loan payload.' });
    return;
  }
  try {
    const db = getDb();
    const [book] = await db.select().from(libraryBooks).where(eq(libraryBooks.id, parsed.data.bookId)).limit(1);
    if (!book || book.availableCopies <= 0) {
      res.status(400).json({ error: 'No available copies of this book.' });
      return;
    }
    const [loan] = await db
      .insert(libraryLoans)
      .values({
        ...parsed.data,
        borrowerCode: parsed.data.borrowerCode.trim().toUpperCase(),
        borrowedDate: todayIso(),
        dueDate: parsed.data.dueDate || shiftIsoDays(todayIso(), 14),
        status: 'BORROWED',
        issuedBy: req.user?.displayName || 'Librarian',
      })
      .returning();
    await db
      .update(libraryBooks)
      .set({ availableCopies: sql`greatest(0, ${libraryBooks.availableCopies} - 1)`, updatedAt: new Date() })
      .where(eq(libraryBooks.id, book.id));
    await logAudit({ user: req.user, action: 'ISSUE_BOOK', entity: 'library', entityId: loan.id, summary: `Issued "${book.title}" to ${loan.borrowerName}` });
    notifyChange('library', 'loan_create', req.user?.displayName || 'User', book.title);
    res.status(201).json({ data: loan });
  } catch (err) {
    console.error('POST /library/loans failed:', err);
    res.status(500).json({ error: 'Failed to issue book.' });
  }
});

campusRouter.patch('/library/loans/:id/status', requirePermission('library', 'write'), async (req, res) => {
  const schema = z.object({
    status: z.enum(['RETURNED', 'OVERDUE_HOLD', 'LOST']),
    holdNotes: z.string().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid loan status.' });
    return;
  }
  const id = Number(req.params.id);
  try {
    const db = getDb();
    const [existing] = await db.select().from(libraryLoans).where(eq(libraryLoans.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }
    const [updated] = await db
      .update(libraryLoans)
      .set({
        status: parsed.data.status,
        holdNotes: parsed.data.holdNotes,
        returnedDate: parsed.data.status === 'RETURNED' ? todayIso() : existing.returnedDate,
      })
      .where(eq(libraryLoans.id, id))
      .returning();

    if (parsed.data.status === 'RETURNED' && existing.status !== 'RETURNED') {
      await db
        .update(libraryBooks)
        .set({ availableCopies: sql`least(${libraryBooks.totalCopies}, ${libraryBooks.availableCopies} + 1)`, updatedAt: new Date() })
        .where(eq(libraryBooks.id, existing.bookId));
    }
    notifyChange('library', 'loan_update', req.user?.displayName || 'User', `Loan #${id} -> ${parsed.data.status}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PATCH /library/loans/:id/status failed:', err);
    res.status(500).json({ error: 'Failed to update loan status.' });
  }
});

// --- LABORATORIES ---
campusRouter.get('/labs', requirePermission('labs', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [labRows, resourceRows, sessionRows, incidentRows] = await Promise.all([
      db.select().from(labs).orderBy(asc(labs.labCode)),
      db.select().from(labResources).orderBy(asc(labResources.name)),
      db.select().from(labSessions).orderBy(desc(labSessions.sessionDate)),
      db.select().from(labIncidents).orderBy(desc(labIncidents.incidentDate)),
    ]);
    res.json({ labs: labRows, resources: resourceRows, sessions: sessionRows, incidents: incidentRows });
  } catch (err) {
    console.error('GET /labs failed:', err);
    res.status(500).json({ error: 'Failed to load laboratories.' });
  }
});

campusRouter.post('/labs/resources', requirePermission('labs', 'write'), async (req, res) => {
  const schema = z.object({
    labId: z.coerce.number().int().positive(),
    name: z.string().min(2).max(160),
    resourceType: z.enum(['EQUIPMENT', 'CHEMICAL', 'COMPUTER']).default('EQUIPMENT'),
    quantity: z.coerce.number().int().min(0).default(1),
    unit: z.string().max(30).default('pcs'),
    condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED']).default('GOOD'),
    safetyNote: z.string().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lab resource.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db.insert(labResources).values(parsed.data).returning();
    notifyChange('labs', 'resource_create', req.user?.displayName || 'User', created.name);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /labs/resources failed:', err);
    res.status(500).json({ error: 'Failed to add lab resource.' });
  }
});

campusRouter.post('/labs/sessions', requirePermission('labs', 'write'), async (req, res) => {
  const schema = z.object({
    labId: z.coerce.number().int().positive(),
    title: z.string().min(2).max(160),
    classLabel: z.string().min(2).max(30),
    teacherName: z.string().min(2).max(120),
    sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periodTime: z.string().max(40).default('09:00 - 10:00'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lab session.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db.insert(labSessions).values({ ...parsed.data, status: 'SCHEDULED' }).returning();
    notifyChange('labs', 'session_create', req.user?.displayName || 'User', created.title);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /labs/sessions failed:', err);
    res.status(500).json({ error: 'Failed to schedule lab session.' });
  }
});

campusRouter.post('/labs/incidents', requirePermission('labs', 'write'), async (req, res) => {
  const schema = z.object({
    labId: z.coerce.number().int().positive(),
    incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('LOW'),
    summary: z.string().min(3).max(400),
    actionTaken: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid incident report.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(labIncidents)
      .values({
        ...parsed.data,
        incidentDate: parsed.data.incidentDate || todayIso(),
        reportedBy: req.user?.displayName || 'Technician',
        resolved: false,
      })
      .returning();
    await logAudit({ user: req.user, action: 'LAB_INCIDENT', entity: 'labs', entityId: created.id, summary: `${created.severity} lab incident: ${created.summary}` });
    notifyChange('labs', 'incident_create', req.user?.displayName || 'User', created.summary);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /labs/incidents failed:', err);
    res.status(500).json({ error: 'Failed to log lab incident.' });
  }
});

campusRouter.patch('/labs/incidents/:id/resolve', requirePermission('labs', 'write'), async (req, res) => {
  try {
    const db = getDb();
    const [updated] = await db.update(labIncidents).set({ resolved: true }).where(eq(labIncidents.id, Number(req.params.id))).returning();
    notifyChange('labs', 'incident_resolve', req.user?.displayName || 'User', `Resolved #${req.params.id}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PATCH /labs/incidents/:id/resolve failed:', err);
    res.status(500).json({ error: 'Failed to resolve incident.' });
  }
});

// --- DIGITAL ID & SECURITY ---
campusRouter.get('/security', requirePermission('security', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [ids, logs] = await Promise.all([
      db.select().from(digitalIds).orderBy(asc(digitalIds.holderCode)),
      db.select().from(securityLogs).orderBy(desc(securityLogs.loggedAt)).limit(150),
    ]);
    res.json({ digitalIds: ids, logs });
  } catch (err) {
    console.error('GET /security failed:', err);
    res.status(500).json({ error: 'Failed to load security records.' });
  }
});

campusRouter.post('/security/digital-ids/issue', requirePermission('security', 'write'), async (req, res) => {
  const schema = z.object({
    holderType: z.enum(['STUDENT', 'STAFF']),
    holderCode: z.string().min(2).max(40),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ID issuance payload.' });
    return;
  }
  const code = parsed.data.holderCode.trim().toUpperCase();
  try {
    const db = getDb();
    let holderName = '';
    if (parsed.data.holderType === 'STUDENT') {
      const [s] = await db.select().from(students).where(eq(students.studentCode, code)).limit(1);
      if (!s) {
        res.status(404).json({ error: `Student ${code} not found.` });
        return;
      }
      holderName = s.fullName;
    } else {
      const [st] = await db.select().from(staff).where(eq(staff.staffCode, code)).limit(1);
      if (!st) {
        res.status(404).json({ error: `Staff ${code} not found.` });
        return;
      }
      holderName = st.fullName;
    }
    const qrToken = `HHS-${code}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const [issued] = await db
      .insert(digitalIds)
      .values({
        holderType: parsed.data.holderType,
        holderCode: code,
        holderName,
        qrToken,
        issuedDate: todayIso(),
        expiryDate: shiftIsoDays(todayIso(), 365),
        status: 'ACTIVE',
        printCount: 1,
      })
      .onConflictDoUpdate({
        target: digitalIds.holderCode,
        set: { qrToken, status: 'ACTIVE', expiryDate: shiftIsoDays(todayIso(), 365), printCount: sql`${digitalIds.printCount} + 1` },
      })
      .returning();

    await logAudit({ user: req.user, action: 'ISSUE_DIGITAL_ID', entity: 'security', entityId: code, summary: `Issued QR Digital ID for ${holderName}` });
    notifyChange('security', 'id_issue', req.user?.displayName || 'User', code);
    res.status(201).json({ data: issued });
  } catch (err) {
    console.error('POST /security/digital-ids/issue failed:', err);
    res.status(500).json({ error: 'Failed to issue digital ID.' });
  }
});

campusRouter.patch('/security/digital-ids/:id/status', requirePermission('security', 'write'), async (req, res) => {
  const status = req.body?.status === 'REVOKED' ? 'REVOKED' : 'ACTIVE';
  try {
    const db = getDb();
    const [updated] = await db.update(digitalIds).set({ status }).where(eq(digitalIds.id, Number(req.params.id))).returning();
    notifyChange('security', 'id_status', req.user?.displayName || 'User', `ID #${req.params.id} -> ${status}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PATCH /security/digital-ids/:id/status failed:', err);
    res.status(500).json({ error: 'Failed to update ID status.' });
  }
});

campusRouter.post('/security/logs', requirePermission('security', 'write'), async (req, res) => {
  const schema = z.object({
    logType: z.enum(['GATE_ENTRY', 'GATE_EXIT', 'VISITOR', 'INCIDENT']),
    personCode: z.string().max(40).optional().default(''),
    personName: z.string().min(2).max(160),
    purpose: z.string().max(200).optional().default(''),
    gateName: z.string().max(60).optional().default('Main Gate'),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional().default('LOW'),
    notes: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid security log entry.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(securityLogs)
      .values({ ...parsed.data, loggedBy: req.user?.displayName || 'Security Officer' })
      .returning();
    notifyChange('security', 'log_create', req.user?.displayName || 'User', created.personName);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /security/logs failed:', err);
    res.status(500).json({ error: 'Failed to create security log.' });
  }
});

// --- CLUBS & CO-CURRICULAR ---
campusRouter.get('/clubs', requirePermission('clubs', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [clubRows, memberships, activities] = await Promise.all([
      db.select().from(clubs).orderBy(asc(clubs.name)),
      db
        .select({
          id: clubMemberships.id,
          clubId: clubMemberships.clubId,
          studentId: clubMemberships.studentId,
          studentCode: students.studentCode,
          studentName: students.fullName,
          grade: students.grade,
          section: students.section,
          memberRole: clubMemberships.memberRole,
          joinedDate: clubMemberships.joinedDate,
        })
        .from(clubMemberships)
        .innerJoin(students, eq(clubMemberships.studentId, students.id)),
      db.select().from(clubActivities).orderBy(desc(clubActivities.activityDate)),
    ]);
    res.json({ clubs: clubRows, memberships, activities });
  } catch (err) {
    console.error('GET /clubs failed:', err);
    res.status(500).json({ error: 'Failed to load clubs.' });
  }
});

campusRouter.post('/clubs', requirePermission('clubs', 'write'), async (req, res) => {
  const schema = z.object({
    clubCode: z.string().min(2).max(30).optional(),
    name: z.string().min(2).max(160),
    category: z.string().max(60).default('Academic'),
    advisorName: z.string().max(120).optional().default(''),
    meetingSchedule: z.string().max(120).optional().default('Friday 15:30'),
    description: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid club data.' });
    return;
  }
  try {
    const db = getDb();
    const code = parsed.data.clubCode?.trim().toUpperCase() || `CLB-${Date.now().toString().slice(-4)}`;
    const [created] = await db.insert(clubs).values({ ...parsed.data, clubCode: code }).returning();
    notifyChange('clubs', 'create', req.user?.displayName || 'User', created.name);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /clubs failed:', err);
    res.status(500).json({ error: 'Failed to create club.' });
  }
});

campusRouter.post('/clubs/memberships', requirePermission('clubs', 'write'), async (req, res) => {
  const schema = z.object({
    clubId: z.coerce.number().int().positive(),
    studentCode: z.string().min(2).max(40),
    memberRole: z.string().max(40).default('Member'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid membership payload.' });
    return;
  }
  try {
    const db = getDb();
    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.studentCode, parsed.data.studentCode.trim().toUpperCase()))
      .limit(1);
    if (!student) {
      res.status(404).json({ error: 'Student code not found.' });
      return;
    }
    const [created] = await db
      .insert(clubMemberships)
      .values({
        clubId: parsed.data.clubId,
        studentId: student.id,
        memberRole: parsed.data.memberRole,
        joinedDate: todayIso(),
      })
      .onConflictDoNothing()
      .returning();
    notifyChange('clubs', 'member_add', req.user?.displayName || 'User', student.fullName);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /clubs/memberships failed:', err);
    res.status(500).json({ error: 'Failed to add club member.' });
  }
});

campusRouter.post('/clubs/activities', requirePermission('clubs', 'write'), async (req, res) => {
  const schema = z.object({
    clubId: z.coerce.number().int().positive(),
    title: z.string().min(2).max(160),
    activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    participantsCount: z.coerce.number().int().min(0).default(0),
    summary: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid club activity.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(clubActivities)
      .values({ ...parsed.data, activityDate: parsed.data.activityDate || todayIso() })
      .returning();
    notifyChange('clubs', 'activity_create', req.user?.displayName || 'User', created.title);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /clubs/activities failed:', err);
    res.status(500).json({ error: 'Failed to log club activity.' });
  }
});
