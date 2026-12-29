import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../src/db/index.ts';
import {
  students,
  attendanceRecords,
  subjects,
  assessmentColumns,
  marks,
  auditLogs,
} from '../../src/db/schema.ts';
import { requirePermission } from '../../src/middleware/auth.ts';
import { computeStudentMarkTotals } from '../../src/shared/v11Migration.ts';
import { PASS_MARK_THRESHOLD } from '../../src/shared/constants.ts';
import { todayIso } from '../../src/shared/ethiopianCalendar.ts';
import { logAudit, notifyChange } from '../audit.ts';

export const academicsRouter = Router();

// --- ATTENDANCE ---
academicsRouter.get('/attendance/sheet', requirePermission('attendance', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const date = String(req.query.date ?? todayIso()).slice(0, 10);
    const session = req.query.session === 'PM' ? 'PM' : 'AM';
    const grade = Number(req.query.grade ?? 9);
    const section = String(req.query.section ?? 'A').trim().toUpperCase();
    const stream = String(req.query.stream ?? '').trim().toUpperCase();

    const studentFilters = [
      eq(students.archived, false),
      eq(students.grade, grade),
      eq(students.section, section),
    ];
    if (grade >= 11 && (stream === 'N' || stream === 'S')) {
      studentFilters.push(eq(students.stream, stream));
    }

    const roster = await db
      .select()
      .from(students)
      .where(and(...studentFilters))
      .orderBy(asc(students.fullName));

    const ids = roster.map((s) => s.id);
    const records =
      ids.length > 0
        ? await db
            .select()
            .from(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.date, date),
                eq(attendanceRecords.session, session),
                inArray(attendanceRecords.studentId, ids),
              ),
            )
        : [];

    const byStudent = new Map(records.map((r) => [r.studentId, r]));
    const data = roster.map((s) => {
      const rec = byStudent.get(s.id);
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        gender: s.gender,
        grade: s.grade,
        section: s.section,
        stream: s.stream,
        status: rec?.status ?? null,
        recordedTime: rec?.recordedTime ?? null,
        note: rec?.note ?? '',
        recordedBy: rec?.recordedBy ?? null,
        updatedAt: rec?.updatedAt ?? null,
      };
    });

    res.json({ date, session, grade, section, stream, data });
  } catch (err) {
    console.error('GET /attendance/sheet failed:', err);
    res.status(500).json({ error: 'Failed to load attendance sheet.' });
  }
});

const attBatchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  session: z.enum(['AM', 'PM']),
  entries: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        grade: z.coerce.number().int().min(9).max(12),
        section: z.string().min(1).max(4),
        status: z.enum(['P', 'A', 'E', 'L']),
        recordedTime: z.string().nullable().optional(),
        note: z.string().max(240).optional().default(''),
        clientMutationId: z.string().max(120).optional(),
      }),
    )
    .min(1)
    .max(500),
});

academicsRouter.post('/attendance/batch', requirePermission('attendance', 'write'), async (req, res) => {
  const parsed = attBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid attendance payload.', details: parsed.error.flatten() });
    return;
  }
  const { date, session, entries } = parsed.data;
  const actor = req.user?.displayName || req.user?.email || 'system';
  const nowTime = new Date().toTimeString().slice(0, 5);

  try {
    const db = getDb();
    let savedCount = 0;
    const corrections: Array<{ studentId: number; from: string; to: string }> = [];

    for (const entry of entries) {
      // Skip duplicate offline mutation IDs cleanly
      if (entry.clientMutationId) {
        const dup = await db
          .select({ id: attendanceRecords.id })
          .from(attendanceRecords)
          .where(eq(attendanceRecords.clientMutationId, entry.clientMutationId))
          .limit(1);
        if (dup.length > 0) continue;
      }

      const existing = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.studentId, entry.studentId),
            eq(attendanceRecords.date, date),
            eq(attendanceRecords.session, session),
          ),
        )
        .limit(1);

      if (existing.length > 0 && existing[0].status !== entry.status) {
        corrections.push({ studentId: entry.studentId, from: existing[0].status, to: entry.status });
      }

      await db
        .insert(attendanceRecords)
        .values({
          studentId: entry.studentId,
          date,
          session,
          grade: entry.grade,
          section: entry.section.toUpperCase(),
          status: entry.status,
          recordedTime: entry.recordedTime ?? (entry.status === 'L' ? nowTime : existing[0]?.recordedTime ?? nowTime),
          note: entry.note,
          recordedBy: actor,
          clientMutationId: entry.clientMutationId ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [attendanceRecords.studentId, attendanceRecords.date, attendanceRecords.session],
          set: {
            status: entry.status,
            recordedTime: entry.recordedTime ?? nowTime,
            note: entry.note,
            recordedBy: actor,
            clientMutationId: entry.clientMutationId ?? null,
            updatedAt: new Date(),
          },
        });
      savedCount++;
    }

    if (corrections.length > 0 || savedCount > 0) {
      await logAudit({
        user: req.user,
        action: corrections.length > 0 ? 'ATTENDANCE_CORRECTION' : 'RECORD_ATTENDANCE',
        entity: 'attendance',
        entityId: `${date}|${session}`,
        summary: `Saved ${savedCount} attendance entries for ${date} (${session})${
          corrections.length ? ` with ${corrections.length} correction(s)` : ''
        }`,
        metadata: { corrections: corrections.slice(0, 20) },
      });
    }

    notifyChange('attendance', 'upsert', actor, `Attendance updated (${date} ${session})`);
    res.json({ ok: true, savedCount, correctionsCount: corrections.length });
  } catch (err) {
    console.error('POST /attendance/batch failed:', err);
    res.status(500).json({ error: 'Failed to save attendance records.' });
  }
});

academicsRouter.post('/attendance/scan', requirePermission('attendance', 'write'), async (req, res) => {
  const schema = z.object({
    code: z.string().min(2).max(80),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    session: z.enum(['AM', 'PM']),
    status: z.enum(['P', 'A', 'E', 'L']).optional().default('P'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scan payload.' });
    return;
  }
  try {
    const db = getDb();
    const rawCode = parsed.data.code.trim().toUpperCase();
    // Support QR tokens formatted like HHS-HHS-0001-XXXX or direct studentCode HHS-0001
    const extractedCode = rawCode.includes('HHS-') ? (/HHS-\d{4}/.exec(rawCode)?.[0] ?? rawCode) : rawCode;
    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.studentCode, extractedCode))
      .limit(1);
    if (!student) {
      res.status(404).json({ error: `No student found for code "${rawCode}".` });
      return;
    }
    const nowTime = new Date().toTimeString().slice(0, 5);
    await db
      .insert(attendanceRecords)
      .values({
        studentId: student.id,
        date: parsed.data.date,
        session: parsed.data.session,
        grade: student.grade,
        section: student.section,
        status: parsed.data.status,
        recordedTime: nowTime,
        recordedBy: req.user?.displayName || 'Scanner',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [attendanceRecords.studentId, attendanceRecords.date, attendanceRecords.session],
        set: {
          status: parsed.data.status,
          recordedTime: nowTime,
          recordedBy: req.user?.displayName || 'Scanner',
          updatedAt: new Date(),
        },
      });
    notifyChange('attendance', 'scan', req.user?.displayName || 'Scanner', `${student.fullName} marked ${parsed.data.status}`);
    res.json({ ok: true, student, status: parsed.data.status, recordedTime: nowTime });
  } catch (err) {
    console.error('POST /attendance/scan failed:', err);
    res.status(500).json({ error: 'Failed to process ID scan.' });
  }
});

academicsRouter.get('/attendance/history', requirePermission('attendance', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const limit = Math.min(200, Number(req.query.limit ?? 50));
    const logs = await db
      .select()
      .from(auditLogs)
      .where(sql`${auditLogs.entity} = 'attendance'`)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);
    res.json({ data: logs });
  } catch (err) {
    console.error('GET /attendance/history failed:', err);
    res.status(500).json({ error: 'Failed to load attendance correction history.' });
  }
});

// --- SUBJECTS & ASSESSMENT COLUMNS ---
academicsRouter.get('/academics/config', requirePermission('academics', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [subjRows, colRows] = await Promise.all([
      db.select().from(subjects).orderBy(asc(subjects.sortOrder), asc(subjects.id)),
      db.select().from(assessmentColumns).orderBy(asc(assessmentColumns.sortOrder), asc(assessmentColumns.id)),
    ]);
    res.json({
      subjects: subjRows,
      assessmentColumns: colRows.map((c) => ({ ...c, maxScore: Number(c.maxScore) })),
    });
  } catch (err) {
    console.error('GET /academics/config failed:', err);
    res.status(500).json({ error: 'Failed to load academic configuration.' });
  }
});

const subjectSchema = z.object({
  code: z.string().min(2).max(20),
  nameAm: z.string().min(1).max(120),
  nameEn: z.string().min(1).max(120),
  streamScope: z.enum(['ALL', 'N', 'S']).default('ALL'),
  sortOrder: z.coerce.number().int().optional().default(0),
});

academicsRouter.post('/academics/subjects', requirePermission('academics', 'write'), async (req, res) => {
  const parsed = subjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subject data.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(subjects)
      .values({ ...parsed.data, code: parsed.data.code.trim().toUpperCase() })
      .returning();
    await logAudit({
      user: req.user,
      action: 'CREATE_SUBJECT',
      entity: 'subjects',
      entityId: created.code,
      summary: `Created subject ${created.nameEn} (${created.code})`,
    });
    notifyChange('academics', 'subject_create', req.user?.displayName || 'User', created.nameEn);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /academics/subjects failed:', err);
    res.status(500).json({ error: 'Failed to create subject (code may already exist).' });
  }
});

academicsRouter.delete('/academics/subjects/:id', requirePermission('academics', 'delete'), async (req, res) => {
  try {
    const db = getDb();
    await db.delete(subjects).where(eq(subjects.id, Number(req.params.id)));
    notifyChange('academics', 'subject_delete', req.user?.displayName || 'User', 'Subject removed');
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /academics/subjects/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete subject.' });
  }
});

const colSchema = z.object({
  key: z.string().min(1).max(40),
  labelAm: z.string().min(1).max(80),
  labelEn: z.string().min(1).max(80),
  maxScore: z.coerce.number().positive().max(100),
  sortOrder: z.coerce.number().int().optional().default(1),
});

academicsRouter.post('/academics/columns', requirePermission('academics', 'write'), async (req, res) => {
  const parsed = colSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assessment column.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(assessmentColumns)
      .values({
        key: parsed.data.key.trim().toLowerCase().replace(/\s+/g, '_'),
        labelAm: parsed.data.labelAm,
        labelEn: parsed.data.labelEn,
        maxScore: String(parsed.data.maxScore),
        sortOrder: parsed.data.sortOrder,
      })
      .returning();
    notifyChange('academics', 'column_create', req.user?.displayName || 'User', created.labelEn);
    res.status(201).json({ data: { ...created, maxScore: Number(created.maxScore) } });
  } catch (err) {
    console.error('POST /academics/columns failed:', err);
    res.status(500).json({ error: 'Failed to add assessment column.' });
  }
});

academicsRouter.delete('/academics/columns/:id', requirePermission('academics', 'delete'), async (req, res) => {
  try {
    const db = getDb();
    await db.delete(assessmentColumns).where(eq(assessmentColumns.id, Number(req.params.id)));
    notifyChange('academics', 'column_delete', req.user?.displayName || 'User', 'Column removed');
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /academics/columns/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete column.' });
  }
});

// --- MARKBOOK & SUMMARY ROSTER ---
academicsRouter.get('/academics/markbook', requirePermission('academics', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const academicYear = String(req.query.academicYear ?? '2018 EC');
    const semester = Number(req.query.semester ?? 1) === 2 ? 2 : 1;
    const grade = Number(req.query.grade ?? 9);
    const section = String(req.query.section ?? 'A').trim().toUpperCase();
    const subjectId = Number(req.query.subjectId);
    const stream = String(req.query.stream ?? '').trim().toUpperCase();

    const filters = [eq(students.archived, false), eq(students.grade, grade), eq(students.section, section)];
    if (grade >= 11 && (stream === 'N' || stream === 'S')) {
      filters.push(eq(students.stream, stream));
    }

    const [roster, cols] = await Promise.all([
      db.select().from(students).where(and(...filters)).orderBy(asc(students.fullName)),
      db.select().from(assessmentColumns).where(eq(assessmentColumns.isActive, true)).orderBy(asc(assessmentColumns.sortOrder)),
    ]);

    const ids = roster.map((s) => s.id);
    const existingMarks =
      ids.length > 0 && Number.isInteger(subjectId)
        ? await db
            .select()
            .from(marks)
            .where(
              and(
                eq(marks.academicYear, academicYear),
                eq(marks.semester, semester),
                eq(marks.subjectId, subjectId),
                inArray(marks.studentId, ids),
              ),
            )
        : [];

    const markMap = new Map<string, number>();
    for (const m of existingMarks) {
      markMap.set(`${m.studentId}:${m.columnId}`, Number(m.score));
    }

    const colItems = cols.map((c) => ({ ...c, maxScore: Number(c.maxScore) }));
    const rows = roster.map((s) => {
      const scores: Record<number, number | null> = {};
      const pairList: Array<{ score: number; maxScore: number }> = [];
      for (const c of colItems) {
        const v = markMap.get(`${s.id}:${c.id}`);
        scores[c.id] = v !== undefined ? v : null;
        if (v !== undefined) {
          pairList.push({ score: v, maxScore: c.maxScore });
        }
      }
      const total = computeStudentMarkTotals(pairList, PASS_MARK_THRESHOLD);
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        gender: s.gender,
        stream: s.stream,
        scores,
        totalScore: total.totalScore,
        totalMax: colItems.reduce((acc, c) => acc + c.maxScore, 0),
        percentage: total.percentage,
        passed: total.passed,
      };
    });

    // Compute class rank by totalScore descending
    const sorted = [...rows].sort((a, b) => b.totalScore - a.totalScore);
    const rankMap = new Map<number, number>();
    sorted.forEach((r, idx) => rankMap.set(r.studentId, r.totalScore > 0 ? idx + 1 : 0));

    res.json({
      academicYear,
      semester,
      grade,
      section,
      subjectId,
      columns: colItems,
      rows: rows.map((r) => ({ ...r, rank: rankMap.get(r.studentId) || null })),
    });
  } catch (err) {
    console.error('GET /academics/markbook failed:', err);
    res.status(500).json({ error: 'Failed to load markbook.' });
  }
});

const marksBatchSchema = z.object({
  academicYear: z.string().min(2).max(20).default('2018 EC'),
  semester: z.coerce.number().int().min(1).max(2),
  subjectId: z.coerce.number().int().positive(),
  entries: z
    .array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        columnId: z.coerce.number().int().positive(),
        score: z.coerce.number().min(0).max(100),
        clientMutationId: z.string().max(120).optional(),
      }),
    )
    .min(1)
    .max(1000),
});

academicsRouter.post('/academics/marks/batch', requirePermission('academics', 'write'), async (req, res) => {
  const parsed = marksBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid marks batch.', details: parsed.error.flatten() });
    return;
  }
  const { academicYear, semester, subjectId, entries } = parsed.data;
  const actor = req.user?.displayName || req.user?.email || 'system';
  try {
    const db = getDb();
    const colRows = await db.select().from(assessmentColumns);
    const colMaxMap = new Map(colRows.map((c) => [c.id, Number(c.maxScore)]));
    let savedCount = 0;

    for (const e of entries) {
      const maxAllowed = colMaxMap.get(e.columnId);
      if (maxAllowed === undefined) continue;
      if (e.score > maxAllowed) {
        res.status(400).json({ error: `Score ${e.score} exceeds column maximum of ${maxAllowed}.` });
        return;
      }
      if (e.clientMutationId) {
        const dup = await db
          .select({ id: marks.id })
          .from(marks)
          .where(eq(marks.clientMutationId, e.clientMutationId))
          .limit(1);
        if (dup.length > 0) continue;
      }
      await db
        .insert(marks)
        .values({
          studentId: e.studentId,
          academicYear,
          semester,
          subjectId,
          columnId: e.columnId,
          score: String(e.score),
          recordedBy: actor,
          clientMutationId: e.clientMutationId ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [marks.studentId, marks.academicYear, marks.semester, marks.subjectId, marks.columnId],
          set: {
            score: String(e.score),
            recordedBy: actor,
            clientMutationId: e.clientMutationId ?? null,
            updatedAt: new Date(),
          },
        });
      savedCount++;
    }

    await logAudit({
      user: req.user,
      action: 'UPSERT_MARKS',
      entity: 'marks',
      entityId: `${academicYear}|S${semester}|SUBJ-${subjectId}`,
      summary: `Saved ${savedCount} mark entries`,
    });
    notifyChange('academics', 'marks_upsert', actor, `Marks updated (${savedCount} entries)`);
    res.json({ ok: true, savedCount });
  } catch (err) {
    console.error('POST /academics/marks/batch failed:', err);
    res.status(500).json({ error: 'Failed to save marks.' });
  }
});

academicsRouter.get('/academics/roster', requirePermission('academics', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const academicYear = String(req.query.academicYear ?? '2018 EC');
    const semester = Number(req.query.semester ?? 1) === 2 ? 2 : 1;
    const grade = Number(req.query.grade ?? 9);
    const section = String(req.query.section ?? 'A').trim().toUpperCase();

    const roster = await db
      .select()
      .from(students)
      .where(and(eq(students.archived, false), eq(students.grade, grade), eq(students.section, section)))
      .orderBy(asc(students.fullName));

    const [allSubjects, allCols, allMarks] = await Promise.all([
      db.select().from(subjects).where(eq(subjects.isActive, true)).orderBy(asc(subjects.sortOrder)),
      db.select().from(assessmentColumns).where(eq(assessmentColumns.isActive, true)),
      roster.length > 0
        ? db
            .select()
            .from(marks)
            .where(
              and(
                eq(marks.academicYear, academicYear),
                eq(marks.semester, semester),
                inArray(marks.studentId, roster.map((r) => r.id)),
              ),
            )
        : Promise.resolve([]),
    ]);

    const colMaxMap = new Map(allCols.map((c) => [c.id, Number(c.maxScore)]));
    const summary = roster.map((s) => {
      const sMarks = allMarks.filter((m) => m.studentId === s.id);
      const bySubj: Record<number, number> = {};
      for (const subj of allSubjects) {
        const subM = sMarks.filter((m) => m.subjectId === subj.id);
        if (subM.length > 0) {
          const calc = computeStudentMarkTotals(
            subM.map((m) => ({ score: Number(m.score), maxScore: colMaxMap.get(m.columnId) ?? 0 })),
          );
          bySubj[subj.id] = calc.totalScore;
        }
      }
      const subjScores = Object.values(bySubj);
      const total = subjScores.reduce((a, b) => a + b, 0);
      const average = subjScores.length > 0 ? Math.round((total / subjScores.length) * 10) / 10 : 0;
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        gender: s.gender,
        stream: s.stream,
        subjectTotals: bySubj,
        total: Math.round(total * 10) / 10,
        average,
        passed: subjScores.length > 0 && average >= PASS_MARK_THRESHOLD,
      };
    });

    const ranked = [...summary].sort((a, b) => b.average - a.average);
    const rankMap = new Map<number, number>();
    ranked.forEach((r, i) => rankMap.set(r.studentId, r.average > 0 ? i + 1 : 0));

    res.json({
      subjects: allSubjects,
      rows: summary.map((r) => ({ ...r, rank: rankMap.get(r.studentId) || null })),
    });
  } catch (err) {
    console.error('GET /academics/roster failed:', err);
    res.status(500).json({ error: 'Failed to load summary roster.' });
  }
});
