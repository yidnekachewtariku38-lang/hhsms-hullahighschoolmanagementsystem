import { Router } from 'express';
import { z } from 'zod';
import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { getDb } from '../../src/db/index.ts';
import {
  students,
  staff,
  attendanceRecords,
  budgetLines,
  expenditureVouchers,
  inventoryItems,
  libraryLoans,
  labIncidents,
  users,
} from '../../src/db/schema.ts';
import { requirePermission } from '../../src/middleware/auth.ts';
import { normalizeName } from '../../src/shared/v11Migration.ts';
import { ROLES } from '../../src/shared/constants.ts';
import { shiftIsoDays, todayIso } from '../../src/shared/ethiopianCalendar.ts';
import { logAudit, notifyChange, pushNotification } from '../audit.ts';
import { getActivePresence } from '../wsHub.ts';

export const coreRouter = Router();

// --- Auth Profile & Users (RBAC) ---
coreRouter.get('/auth/me', (req, res) => {
  res.json({ user: req.user, presenceCount: getActivePresence().length });
});

coreRouter.get('/users', requirePermission('users', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        photoUrl: users.photoUrl,
        role: users.role,
        active: users.active,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.email));
    res.json({ data: rows });
  } catch (err) {
    console.error('GET /users failed:', err);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

const updateUserSchema = z.object({
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
});

coreRouter.patch('/users/:id', requirePermission('users', 'admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input.', details: parsed.error.flatten() });
    return;
  }
  try {
    const db = getDb();
    const [updated] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: 'UPDATE_USER_ROLE',
      entity: 'users',
      entityId: updated.id,
      summary: `Updated ${updated.email} role=${updated.role} active=${updated.active}`,
    });
    res.json({ data: updated });
  } catch (err) {
    console.error('PATCH /users/:id failed:', err);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

// --- Dashboard Summary (Real Aggregations from PostgreSQL) ---
coreRouter.get('/dashboard/summary', requirePermission('dashboard', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const today = todayIso();
    const weekStart = shiftIsoDays(today, -6);

    const [
      studentStats,
      gradeDist,
      staffCountRes,
      attToday,
      attTrend,
      budgetTotals,
      voucherTotals,
      lowStockRes,
      overdueLoansRes,
      openLabIncidentsRes,
    ] = await Promise.all([
      db
        .select({
          total: count(),
          male: sql<number>`count(*) filter (where ${students.gender} = 'M')`,
          female: sql<number>`count(*) filter (where ${students.gender} = 'F')`,
          naturalScience: sql<number>`count(*) filter (where ${students.stream} = 'N')`,
          socialScience: sql<number>`count(*) filter (where ${students.stream} = 'S')`,
        })
        .from(students)
        .where(eq(students.archived, false)),
      db
        .select({
          grade: students.grade,
          total: count(),
          male: sql<number>`count(*) filter (where ${students.gender} = 'M')`,
          female: sql<number>`count(*) filter (where ${students.gender} = 'F')`,
        })
        .from(students)
        .where(eq(students.archived, false))
        .groupBy(students.grade)
        .orderBy(asc(students.grade)),
      db.select({ total: count() }).from(staff).where(eq(staff.employmentStatus, 'ACTIVE')),
      db
        .select({
          status: attendanceRecords.status,
          total: count(),
        })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.date, today))
        .groupBy(attendanceRecords.status),
      db
        .select({
          date: attendanceRecords.date,
          present: sql<number>`count(*) filter (where ${attendanceRecords.status} in ('P', 'L'))`,
          absent: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'A')`,
          excused: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'E')`,
          total: count(),
        })
        .from(attendanceRecords)
        .where(sql`${attendanceRecords.date} >= ${weekStart}`)
        .groupBy(attendanceRecords.date)
        .orderBy(asc(attendanceRecords.date)),
      db.select({ allocated: sql<string>`coalesce(sum(${budgetLines.allocatedAmount}), 0)` }).from(budgetLines),
      db
        .select({
          spent: sql<string>`coalesce(sum(${expenditureVouchers.amount}) filter (where ${expenditureVouchers.status} in ('APPROVED', 'PAID')), 0)`,
          pendingCount: sql<number>`count(*) filter (where ${expenditureVouchers.status} = 'SUBMITTED')`,
        })
        .from(expenditureVouchers),
      db
        .select({ total: count() })
        .from(inventoryItems)
        .where(sql`${inventoryItems.quantity} <= ${inventoryItems.reorderLevel}`),
      db.select({ total: count() }).from(libraryLoans).where(eq(libraryLoans.status, 'OVERDUE_HOLD')),
      db.select({ total: count() }).from(labIncidents).where(eq(labIncidents.resolved, false)),
    ]);

    const todayMap: Record<string, number> = { P: 0, A: 0, E: 0, L: 0 };
    for (const r of attToday) {
      todayMap[r.status] = Number(r.total);
    }
    const todayTotal = todayMap.P + todayMap.A + todayMap.E + todayMap.L;
    const todayRate = todayTotal > 0 ? Math.round(((todayMap.P + todayMap.L) / todayTotal) * 1000) / 10 : 0;

    const allocated = Number(budgetTotals[0]?.allocated ?? 0);
    const spent = Number(voucherTotals[0]?.spent ?? 0);

    res.json({
      students: {
        total: Number(studentStats[0]?.total ?? 0),
        male: Number(studentStats[0]?.male ?? 0),
        female: Number(studentStats[0]?.female ?? 0),
        naturalScience: Number(studentStats[0]?.naturalScience ?? 0),
        socialScience: Number(studentStats[0]?.socialScience ?? 0),
      },
      staffCount: Number(staffCountRes[0]?.total ?? 0),
      attendanceToday: { ...todayMap, total: todayTotal, rate: todayRate },
      attendanceTrend: attTrend.map((r) => ({
        date: r.date,
        present: Number(r.present),
        absent: Number(r.absent),
        excused: Number(r.excused),
        rate: Number(r.total) > 0 ? Math.round((Number(r.present) / Number(r.total)) * 100) : 0,
      })),
      gradeDistribution: gradeDist.map((g) => ({
        grade: `Grade ${g.grade}`,
        total: Number(g.total),
        male: Number(g.male),
        female: Number(g.female),
      })),
      finance: {
        allocatedEtb: allocated,
        spentEtb: spent,
        remainingEtb: Math.max(0, allocated - spent),
        utilizationPct: allocated > 0 ? Math.round((spent / allocated) * 1000) / 10 : 0,
        pendingVouchers: Number(voucherTotals[0]?.pendingCount ?? 0),
      },
      alerts: {
        lowStockCount: Number(lowStockRes[0]?.total ?? 0),
        overdueHoldsCount: Number(overdueLoansRes[0]?.total ?? 0),
        openLabIncidentsCount: Number(openLabIncidentsRes[0]?.total ?? 0),
      },
      activePresence: getActivePresence(),
    });
  } catch (err) {
    console.error('GET /dashboard/summary failed:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// --- Students CRUD ---
const studentBodySchema = z.object({
  studentCode: z.string().min(2).max(40).optional(),
  fullName: z.string().min(2).max(160),
  grade: z.coerce.number().int().min(9).max(12),
  section: z.string().min(1).max(4),
  stream: z.enum(['', 'N', 'S']).optional().default(''),
  gender: z.enum(['M', 'F']),
  dob: z.string().nullable().optional(),
  registrationDate: z.string().nullable().optional(),
  academicYear: z.string().min(2).max(20).optional().default('2018 EC'),
  guardianName: z.string().max(160).optional().default(''),
  guardianPhone: z.string().max(40).optional().default(''),
  address: z.string().max(240).optional().default(''),
  emergencyContact: z.string().max(160).optional().default(''),
  photoUrl: z.string().max(500000).optional().default(''),
});

coreRouter.get('/students', requirePermission('students', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const q = String(req.query.q ?? '').trim();
    const grade = req.query.grade ? Number(req.query.grade) : undefined;
    const section = String(req.query.section ?? '').trim().toUpperCase();
    const stream = String(req.query.stream ?? '').trim().toUpperCase();
    const archivedParam = String(req.query.archived ?? 'false');
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize ?? 25)));
    const sortBy = String(req.query.sortBy ?? 'studentCode');
    const sortDir = String(req.query.sortDir ?? 'asc') === 'desc' ? 'desc' : 'asc';

    const filters = [];
    if (archivedParam !== 'all') {
      filters.push(eq(students.archived, archivedParam === 'true'));
    }
    if (q) {
      filters.push(
        or(
          ilike(students.fullName, `%${q}%`),
          ilike(students.studentCode, `%${q}%`),
          ilike(students.guardianPhone, `%${q}%`),
        ),
      );
    }
    if (grade && grade >= 9 && grade <= 12) filters.push(eq(students.grade, grade));
    if (section) filters.push(eq(students.section, section));
    if (stream === 'N' || stream === 'S') filters.push(eq(students.stream, stream));

    const whereClause = filters.length > 0 ? and(...filters) : undefined;
    const orderCol =
      sortBy === 'fullName'
        ? students.fullName
        : sortBy === 'grade'
          ? students.grade
          : sortBy === 'createdAt'
            ? students.createdAt
            : students.studentCode;

    const [rows, totalRes] = await Promise.all([
      db
        .select()
        .from(students)
        .where(whereClause)
        .orderBy(sortDir === 'desc' ? desc(orderCol) : asc(orderCol))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db.select({ value: count() }).from(students).where(whereClause),
    ]);

    res.json({
      data: rows,
      total: Number(totalRes[0]?.value ?? 0),
      page,
      pageSize,
    });
  } catch (err) {
    console.error('GET /students failed:', err);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

coreRouter.post('/students', requirePermission('students', 'write'), async (req, res) => {
  const parsed = studentBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid student data.', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const cleanName = d.fullName.trim().replace(/\s+/g, ' ');
  const normName = normalizeName(cleanName);
  const effectiveStream = d.grade >= 11 ? d.stream : '';
  const cleanSection = d.section.trim().toUpperCase();

  try {
    const db = getDb();
    // Duplicate check: normalized name + grade + section
    const dup = await db
      .select({ id: students.id, studentCode: students.studentCode })
      .from(students)
      .where(and(eq(students.normalizedName, normName), eq(students.grade, d.grade), eq(students.archived, false)))
      .limit(1);
    if (dup.length > 0 && !req.body.allowDuplicate) {
      res.status(409).json({
        error: `A student with a similar name already exists in Grade ${d.grade} (${dup[0].studentCode}).`,
      });
      return;
    }

    let code = d.studentCode?.trim().toUpperCase();
    if (!code) {
      const latest = await db.select({ id: students.id }).from(students).orderBy(desc(students.id)).limit(1);
      const nextNum = (latest[0]?.id ?? 0) + 1;
      code = `HHS-${String(nextNum).padStart(4, '0')}`;
    }

    const [created] = await db
      .insert(students)
      .values({
        studentCode: code,
        fullName: cleanName,
        normalizedName: normName,
        grade: d.grade,
        section: cleanSection,
        stream: effectiveStream,
        gender: d.gender,
        dob: d.dob || null,
        registrationDate: d.registrationDate || todayIso(),
        academicYear: d.academicYear,
        guardianName: d.guardianName,
        guardianPhone: d.guardianPhone,
        address: d.address,
        emergencyContact: d.emergencyContact,
        photoUrl: d.photoUrl.startsWith('data:image/') || d.photoUrl.startsWith('https://') ? d.photoUrl : '',
      })
      .returning();

    await logAudit({
      user: req.user,
      action: 'CREATE_STUDENT',
      entity: 'students',
      entityId: created.studentCode,
      summary: `Registered student ${created.fullName} (${created.studentCode}) Grade ${created.grade}${created.section}`,
    });
    notifyChange('students', 'create', req.user?.displayName || 'User', `Added ${created.fullName}`);
    res.status(201).json({ data: created });
  } catch (err: unknown) {
    const pgErr = err as { code?: string; cause?: { code?: string } };
    if (pgErr.code === '23505' || pgErr.cause?.code === '23505') {
      res.status(409).json({ error: 'Student ID code already exists.' });
      return;
    }
    console.error('POST /students failed:', err);
    res.status(500).json({ error: 'Failed to create student.' });
  }
});

coreRouter.put('/students/:id', requirePermission('students', 'write'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid student ID.' });
    return;
  }
  const parsed = studentBodySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid student update.', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  try {
    const db = getDb();
    const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
    if (d.fullName !== undefined) {
      updatePayload.fullName = d.fullName.trim().replace(/\s+/g, ' ');
      updatePayload.normalizedName = normalizeName(d.fullName);
    }
    if (d.studentCode !== undefined) updatePayload.studentCode = d.studentCode.trim().toUpperCase();
    if (d.grade !== undefined) updatePayload.grade = d.grade;
    if (d.section !== undefined) updatePayload.section = d.section.trim().toUpperCase();
    if (d.stream !== undefined) updatePayload.stream = (d.grade ?? 12) >= 11 ? d.stream : '';
    if (d.gender !== undefined) updatePayload.gender = d.gender;
    if (d.dob !== undefined) updatePayload.dob = d.dob || null;
    if (d.registrationDate !== undefined) updatePayload.registrationDate = d.registrationDate || null;
    if (d.academicYear !== undefined) updatePayload.academicYear = d.academicYear;
    if (d.guardianName !== undefined) updatePayload.guardianName = d.guardianName;
    if (d.guardianPhone !== undefined) updatePayload.guardianPhone = d.guardianPhone;
    if (d.address !== undefined) updatePayload.address = d.address;
    if (d.emergencyContact !== undefined) updatePayload.emergencyContact = d.emergencyContact;
    if (d.photoUrl !== undefined) {
      updatePayload.photoUrl =
        d.photoUrl.startsWith('data:image/') || d.photoUrl.startsWith('https://') ? d.photoUrl : '';
    }

    const [updated] = await db.update(students).set(updatePayload).where(eq(students.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: 'UPDATE_STUDENT',
      entity: 'students',
      entityId: updated.studentCode,
      summary: `Updated student ${updated.fullName} (${updated.studentCode})`,
    });
    notifyChange('students', 'update', req.user?.displayName || 'User', `Updated ${updated.fullName}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PUT /students/:id failed:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

coreRouter.patch('/students/:id/archive', requirePermission('students', 'write'), async (req, res) => {
  const id = Number(req.params.id);
  const archived = Boolean(req.body?.archived);
  try {
    const db = getDb();
    const [updated] = await db
      .update(students)
      .set({ archived, updatedAt: new Date() })
      .where(eq(students.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: archived ? 'ARCHIVE_STUDENT' : 'RESTORE_STUDENT',
      entity: 'students',
      entityId: updated.studentCode,
      summary: `${archived ? 'Archived' : 'Restored'} ${updated.fullName} (${updated.studentCode})`,
    });
    notifyChange('students', 'archive', req.user?.displayName || 'User', `${updated.studentCode}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PATCH /students/:id/archive failed:', err);
    res.status(500).json({ error: 'Failed to update archive status.' });
  }
});

coreRouter.delete('/students/:id', requirePermission('students', 'delete'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    const db = getDb();
    const [deleted] = await db.delete(students).where(eq(students.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: 'DELETE_STUDENT',
      entity: 'students',
      entityId: deleted.studentCode,
      summary: `Deleted student ${deleted.fullName} (${deleted.studentCode})`,
    });
    notifyChange('students', 'delete', req.user?.displayName || 'User', `Deleted ${deleted.studentCode}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /students/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete student.' });
  }
});

// --- Teachers & Staff CRUD ---
const staffBodySchema = z.object({
  staffCode: z.string().min(2).max(40).optional(),
  fullName: z.string().min(2).max(160),
  gender: z.enum(['M', 'F']).optional().default('M'),
  roleTitle: z.string().min(2).max(100),
  department: z.string().max(100).optional().default('General'),
  assignedSubjects: z.string().max(240).optional().default(''),
  assignedClasses: z.string().max(240).optional().default(''),
  phone: z.string().max(40).optional().default(''),
  email: z.string().max(160).optional().default(''),
  qualification: z.string().max(100).optional().default('BSc / BA'),
  hireDate: z.string().nullable().optional(),
  employmentStatus: z.enum(['ACTIVE', 'ON_LEAVE', 'ARCHIVED']).optional().default('ACTIVE'),
});

coreRouter.get('/staff', requirePermission('staff', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const q = String(req.query.q ?? '').trim();
    const dept = String(req.query.department ?? '').trim();
    const filters = [];
    if (q) {
      filters.push(
        or(
          ilike(staff.fullName, `%${q}%`),
          ilike(staff.staffCode, `%${q}%`),
          ilike(staff.roleTitle, `%${q}%`),
        ),
      );
    }
    if (dept) filters.push(eq(staff.department, dept));
    const rows = await db
      .select()
      .from(staff)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(asc(staff.staffCode));
    res.json({ data: rows, total: rows.length });
  } catch (err) {
    console.error('GET /staff failed:', err);
    res.status(500).json({ error: 'Failed to load staff.' });
  }
});

coreRouter.post('/staff', requirePermission('staff', 'write'), async (req, res) => {
  const parsed = staffBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff data.', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  try {
    const db = getDb();
    let code = d.staffCode?.trim().toUpperCase();
    if (!code) {
      const latest = await db.select({ id: staff.id }).from(staff).orderBy(desc(staff.id)).limit(1);
      code = `HHS-T-${String((latest[0]?.id ?? 0) + 1).padStart(3, '0')}`;
    }
    const [created] = await db
      .insert(staff)
      .values({ ...d, staffCode: code, hireDate: d.hireDate || todayIso() })
      .returning();
    await logAudit({
      user: req.user,
      action: 'CREATE_STAFF',
      entity: 'staff',
      entityId: created.staffCode,
      summary: `Added staff ${created.fullName} (${created.roleTitle})`,
    });
    notifyChange('staff', 'create', req.user?.displayName || 'User', `Added ${created.fullName}`);
    await pushNotification({
      title: 'New Staff Registered',
      message: `${created.fullName} (${created.roleTitle}) joined ${created.department}.`,
      module: 'staff',
      severity: 'info',
    });
    res.status(201).json({ data: created });
  } catch (err: unknown) {
    const pgErr = err as { code?: string; cause?: { code?: string } };
    if (pgErr.code === '23505' || pgErr.cause?.code === '23505') {
      res.status(409).json({ error: 'Staff code already exists.' });
      return;
    }
    console.error('POST /staff failed:', err);
    res.status(500).json({ error: 'Failed to create staff record.' });
  }
});

coreRouter.put('/staff/:id', requirePermission('staff', 'write'), async (req, res) => {
  const id = Number(req.params.id);
  const parsed = staffBodySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff update.', details: parsed.error.flatten() });
    return;
  }
  try {
    const db = getDb();
    const [updated] = await db
      .update(staff)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(staff.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: 'UPDATE_STAFF',
      entity: 'staff',
      entityId: updated.staffCode,
      summary: `Updated staff ${updated.fullName}`,
    });
    notifyChange('staff', 'update', req.user?.displayName || 'User', `Updated ${updated.fullName}`);
    res.json({ data: updated });
  } catch (err) {
    console.error('PUT /staff/:id failed:', err);
    res.status(500).json({ error: 'Failed to update staff record.' });
  }
});

coreRouter.delete('/staff/:id', requirePermission('staff', 'delete'), async (req, res) => {
  const id = Number(req.params.id);
  try {
    const db = getDb();
    const [deleted] = await db.delete(staff).where(eq(staff.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    await logAudit({
      user: req.user,
      action: 'DELETE_STAFF',
      entity: 'staff',
      entityId: deleted.staffCode,
      summary: `Deleted staff ${deleted.fullName}`,
    });
    notifyChange('staff', 'delete', req.user?.displayName || 'User', `Deleted ${deleted.staffCode}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /staff/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete staff member.' });
  }
});
