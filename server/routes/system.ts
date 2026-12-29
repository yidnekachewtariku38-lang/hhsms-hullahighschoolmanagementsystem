import { Router } from 'express';
import { z } from 'zod';
import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../../src/db/index.ts';
import {
  students,
  staff,
  attendanceRecords,
  marks,
  subjects,
  assessmentColumns,
  budgetLines,
  vendors,
  expenditureVouchers,
  inventoryItems,
  libraryBooks,
  libraryLoans,
  clubs,
  securityLogs,
  auditLogs,
  notifications,
  backupSnapshots,
  schoolSettings,
} from '../../src/db/schema.ts';
import { requirePermission } from '../../src/middleware/auth.ts';
import { normalizeName, parseV11BackupJson } from '../../src/shared/v11Migration.ts';
import { seedInitialDatabase } from '../../src/db/seed.ts';
import { logAudit, notifyChange, pushNotification } from '../audit.ts';

export const systemRouter = Router();

// --- NOTIFICATIONS ---
systemRouter.get('/system/notifications', async (req, res) => {
  try {
    const db = getDb();
    const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(40);
    const uid = req.user?.uid ?? '';
    res.json({
      data: rows.map((n) => ({
        ...n,
        isRead: Array.isArray(n.readByUids) && n.readByUids.includes(uid),
      })),
    });
  } catch (err) {
    console.error('GET /system/notifications failed:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

systemRouter.post('/system/notifications/read-all', async (req, res) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const db = getDb();
    const rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(40);
    for (const n of rows) {
      const existing = Array.isArray(n.readByUids) ? n.readByUids : [];
      if (!existing.includes(uid)) {
        await db.update(notifications).set({ readByUids: [...existing, uid] }).where(eq(notifications.id, n.id));
      }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /system/notifications/read-all failed:', err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// --- AUDIT LOGS ---
systemRouter.get('/system/audit-logs', requirePermission('system', 'read'), async (req, res) => {
  try {
    const db = getDb();
    const limit = Math.min(200, Number(req.query.limit ?? 100));
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
    res.json({ data: rows });
  } catch (err) {
    console.error('GET /system/audit-logs failed:', err);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

// --- REPORTS STUDIO ---
systemRouter.get('/reports/:type', requirePermission('reports', 'read'), async (req, res) => {
  const reportType = String(req.params.type);
  try {
    const db = getDb();
    if (reportType === 'students') {
      const rows = await db.select().from(students).orderBy(asc(students.grade), asc(students.section), asc(students.fullName));
      res.json({ title: 'Student Enrollment Roster', columns: ['studentCode', 'fullName', 'grade', 'section', 'stream', 'gender', 'guardianName', 'guardianPhone', 'archived'], rows });
      return;
    }
    if (reportType === 'staff') {
      const rows = await db.select().from(staff).orderBy(asc(staff.staffCode));
      res.json({ title: 'Teachers & Staff Directory', columns: ['staffCode', 'fullName', 'roleTitle', 'department', 'assignedSubjects', 'qualification', 'phone', 'employmentStatus'], rows });
      return;
    }
    if (reportType === 'attendance') {
      const rows = await db
        .select({
          date: attendanceRecords.date,
          session: attendanceRecords.session,
          grade: attendanceRecords.grade,
          section: attendanceRecords.section,
          studentCode: students.studentCode,
          fullName: students.fullName,
          status: attendanceRecords.status,
          recordedTime: attendanceRecords.recordedTime,
        })
        .from(attendanceRecords)
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .orderBy(desc(attendanceRecords.date), asc(students.fullName))
        .limit(500);
      res.json({ title: 'Attendance Register Report', columns: ['date', 'session', 'grade', 'section', 'studentCode', 'fullName', 'status', 'recordedTime'], rows });
      return;
    }
    if (reportType === 'finance') {
      const rows = await db
        .select({
          voucherNo: expenditureVouchers.voucherNo,
          voucherDate: expenditureVouchers.voucherDate,
          budgetCode: budgetLines.code,
          budgetCategory: budgetLines.category,
          description: expenditureVouchers.description,
          amountEtb: expenditureVouchers.amount,
          status: expenditureVouchers.status,
          referenceNo: expenditureVouchers.referenceNo,
          approvedBy: expenditureVouchers.approvedBy,
        })
        .from(expenditureVouchers)
        .innerJoin(budgetLines, eq(expenditureVouchers.budgetLineId, budgetLines.id))
        .orderBy(desc(expenditureVouchers.voucherDate));
      res.json({ title: 'Government Expenditure Report (No Tuition Fees)', columns: ['voucherNo', 'voucherDate', 'budgetCode', 'budgetCategory', 'description', 'amountEtb', 'status', 'referenceNo', 'approvedBy'], rows });
      return;
    }
    if (reportType === 'inventory') {
      const rows = await db.select().from(inventoryItems).orderBy(asc(inventoryItems.itemCode));
      res.json({ title: 'Inventory & Property Register', columns: ['itemCode', 'name', 'category', 'location', 'quantity', 'unit', 'reorderLevel', 'condition', 'unitCostEtb'], rows });
      return;
    }
    if (reportType === 'library') {
      const rows = await db.select().from(libraryBooks).orderBy(asc(libraryBooks.title));
      res.json({ title: 'Library Catalog Report', columns: ['isbn', 'title', 'author', 'category', 'gradeLevel', 'shelfLocation', 'totalCopies', 'availableCopies'], rows });
      return;
    }
    res.status(400).json({ error: `Unknown report type: ${reportType}` });
  } catch (err) {
    console.error(`GET /reports/${reportType} failed:`, err);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

// --- BACKUP & RESTORE + SNAPSHOTS ---
systemRouter.get('/system/backups', requirePermission('system', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const snaps = await db.select().from(backupSnapshots).orderBy(desc(backupSnapshots.createdAt)).limit(30);
    res.json({ data: snaps });
  } catch (err) {
    console.error('GET /system/backups failed:', err);
    res.status(500).json({ error: 'Failed to load backup snapshots.' });
  }
});

systemRouter.get('/system/backup/export', requirePermission('system', 'export'), async (req, res) => {
  try {
    const db = getDb();
    const [
      studentRows,
      staffRows,
      subjectRows,
      colRows,
      attRows,
      markRows,
      budgetRows,
      vendorRows,
      voucherRows,
      invRows,
      bookRows,
      loanRows,
      clubRows,
      secRows,
      settingRows,
    ] = await Promise.all([
      db.select().from(students),
      db.select().from(staff),
      db.select().from(subjects),
      db.select().from(assessmentColumns),
      db.select().from(attendanceRecords),
      db.select().from(marks),
      db.select().from(budgetLines),
      db.select().from(vendors),
      db.select().from(expenditureVouchers),
      db.select().from(inventoryItems),
      db.select().from(libraryBooks),
      db.select().from(libraryLoans),
      db.select().from(clubs),
      db.select().from(securityLogs),
      db.select().from(schoolSettings),
    ]);

    const recordCounts = {
      students: studentRows.length,
      staff: staffRows.length,
      attendance: attRows.length,
      marks: markRows.length,
      budgets: budgetRows.length,
      vouchers: voucherRows.length,
      inventory: invRows.length,
      books: bookRows.length,
    };

    await db.insert(backupSnapshots).values({
      label: `Manual JSON Backup (${new Date().toISOString().slice(0, 10)})`,
      source: 'MANUAL',
      recordCounts,
      createdBy: req.user?.email || 'admin',
    });

    await logAudit({ user: req.user, action: 'EXPORT_BACKUP', entity: 'system', summary: `Exported full JSON backup (${studentRows.length} students)` });

    res.json({
      app: 'HHSMS-CLOUD',
      version: '2.0',
      exportedAt: new Date().toISOString(),
      recordCounts,
      data: {
        students: studentRows,
        staff: staffRows,
        subjects: subjectRows,
        assessmentColumns: colRows,
        attendanceRecords: attRows,
        marks: markRows,
        budgetLines: budgetRows,
        vendors: vendorRows,
        expenditureVouchers: voucherRows,
        inventoryItems: invRows,
        libraryBooks: bookRows,
        libraryLoans: loanRows,
        clubs: clubRows,
        securityLogs: secRows,
        schoolSettings: settingRows,
      },
    });
  } catch (err) {
    console.error('GET /system/backup/export failed:', err);
    res.status(500).json({ error: 'Failed to export backup.' });
  }
});

// --- HHSMS v11 LOCALSTORAGE BACKUP JSON IMPORTER ---
systemRouter.post('/system/import-v11', requirePermission('system', 'admin'), async (req, res) => {
  try {
    const parsed = parseV11BackupJson(req.body);
    const db = getDb();

    const imported = {
      subjects: 0,
      columns: 0,
      students: 0,
      skippedDuplicates: parsed.duplicateStudentCodes.length,
      attendance: 0,
      marks: 0,
      legacyAuditLogs: 0,
    };

    // 1. Upsert subjects from v11 `sj`
    const existingSubjects = await db.select().from(subjects);
    const subjByAm = new Map(existingSubjects.map((s) => [s.nameAm.trim(), s]));
    const subjByEn = new Map(existingSubjects.map((s) => [s.nameEn.trim().toLowerCase(), s]));

    for (let i = 0; i < parsed.subjects.length; i++) {
      const name = parsed.subjects[i];
      if (!subjByAm.has(name) && !subjByEn.has(name.toLowerCase())) {
        const code = `V11-${i + 1}-${name.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
        const streamScope = parsed.streamSubjects.N.includes(name)
          ? 'N'
          : parsed.streamSubjects.S.includes(name)
            ? 'S'
            : 'ALL';
        const [created] = await db
          .insert(subjects)
          .values({ code, nameAm: name, nameEn: name, streamScope, sortOrder: 100 + i })
          .onConflictDoNothing()
          .returning();
        if (created) {
          subjByAm.set(name, created);
          imported.subjects++;
        }
      }
    }

    // 2. Upsert assessment columns from v11 `mc`
    let colRows = await db.select().from(assessmentColumns).orderBy(asc(assessmentColumns.sortOrder));
    if (parsed.assessmentColumns.length > 0 && colRows.length === 0) {
      for (const c of parsed.assessmentColumns) {
        const [created] = await db
          .insert(assessmentColumns)
          .values({
            key: `v11_col_${c.sortOrder}`,
            labelAm: c.label,
            labelEn: c.label,
            maxScore: String(c.maxScore),
            sortOrder: c.sortOrder,
          })
          .onConflictDoNothing()
          .returning();
        if (created) imported.columns++;
      }
      colRows = await db.select().from(assessmentColumns).orderBy(asc(assessmentColumns.sortOrder));
    }

    // 3. Upsert students from v11 `st`
    const studentIdByCode = new Map<string, number>();
    const existingStudents = await db.select({ id: students.id, studentCode: students.studentCode }).from(students);
    for (const s of existingStudents) {
      studentIdByCode.set(s.studentCode.toUpperCase(), s.id);
    }

    for (const st of parsed.students) {
      const [row] = await db
        .insert(students)
        .values({
          studentCode: st.studentCode,
          fullName: st.fullName,
          normalizedName: normalizeName(st.fullName),
          grade: st.grade,
          section: st.section,
          stream: st.stream,
          gender: st.gender,
          dob: st.dob,
          registrationDate: st.registrationDate,
          academicYear: st.academicYear,
          guardianName: st.guardianName,
          guardianPhone: st.guardianPhone,
          address: st.address,
          emergencyContact: st.emergencyContact,
          photoUrl: st.photoUrl,
          archived: st.archived,
        })
        .onConflictDoUpdate({
          target: students.studentCode,
          set: {
            fullName: st.fullName,
            normalizedName: normalizeName(st.fullName),
            grade: st.grade,
            section: st.section,
            stream: st.stream,
            guardianName: st.guardianName,
            guardianPhone: st.guardianPhone,
            archived: st.archived,
            updatedAt: new Date(),
          },
        })
        .returning();
      if (row) {
        studentIdByCode.set(st.studentCode, row.id);
        imported.students++;
      }
    }

    // 4. Import attendance records from v11 `att` + `tm`
    for (const a of parsed.attendance) {
      const studentId = studentIdByCode.get(a.studentCode);
      if (!studentId) continue;
      await db
        .insert(attendanceRecords)
        .values({
          studentId,
          date: a.date,
          session: a.session,
          grade: a.grade,
          section: a.section,
          status: a.status,
          recordedTime: a.recordedTime,
          recordedBy: parsed.adminName || 'HHSMS v11 Import',
        })
        .onConflictDoUpdate({
          target: [attendanceRecords.studentId, attendanceRecords.date, attendanceRecords.session],
          set: { status: a.status, recordedTime: a.recordedTime, updatedAt: new Date() },
        });
      imported.attendance++;
    }

    // 5. Import marks from v11 `mk`
    for (const m of parsed.marks) {
      const studentId = studentIdByCode.get(m.studentCode);
      const subj = subjByAm.get(m.subjectName) ?? subjByEn.get(m.subjectName.toLowerCase());
      const col = colRows[m.columnIndex];
      if (!studentId || !subj || !col) continue;
      await db
        .insert(marks)
        .values({
          studentId,
          academicYear: '2018 EC',
          semester: m.semester,
          subjectId: subj.id,
          columnId: col.id,
          score: String(m.score),
          recordedBy: parsed.adminName || 'HHSMS v11 Import',
        })
        .onConflictDoUpdate({
          target: [marks.studentId, marks.academicYear, marks.semester, marks.subjectId, marks.columnId],
          set: { score: String(m.score), updatedAt: new Date() },
        });
      imported.marks++;
    }

    // 6. Snapshot & audit
    await db.insert(backupSnapshots).values({
      label: `HHSMS v11 Migration (${new Date().toISOString().slice(0, 10)})`,
      source: 'V11_IMPORT',
      recordCounts: imported,
      createdBy: req.user?.email || 'admin',
    });

    await logAudit({
      user: req.user,
      action: 'V11_MIGRATION_IMPORT',
      entity: 'system',
      summary: `Imported HHSMS v11 backup: ${imported.students} students, ${imported.attendance} attendance, ${imported.marks} marks`,
      metadata: { warnings: parsed.warnings, duplicateStudentCodes: parsed.duplicateStudentCodes },
    });

    await pushNotification({
      title: 'HHSMS v11 Data Imported',
      message: `Migrated ${imported.students} students, ${imported.attendance} attendance records, and ${imported.marks} mark entries.`,
      module: 'system',
      severity: 'success',
    });
    notifyChange('system', 'v11_import', req.user?.displayName || 'Admin', 'HHSMS v11 imported');

    res.json({ ok: true, imported, warnings: parsed.warnings });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid HHSMS v11 JSON structure.', details: err.flatten() });
      return;
    }
    console.error('POST /system/import-v11 failed:', err);
    res.status(500).json({ error: 'Failed to import HHSMS v11 backup.' });
  }
});

// --- SCHOOL SETTINGS & STARTER SEED ---
systemRouter.get('/system/settings', async (_req, res) => {
  try {
    const db = getDb();
    const rows = await db.select().from(schoolSettings);
    const map: Record<string, unknown> = {};
    for (const r of rows) map[r.key] = r.valueJson;
    res.json({ data: map });
  } catch (err) {
    console.error('GET /system/settings failed:', err);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

systemRouter.put('/system/settings/:key', requirePermission('system', 'admin'), async (req, res) => {
  const key = String(req.params.key).replace(/[^a-zA-Z0-9_-]/g, '');
  try {
    const db = getDb();
    const [row] = await db
      .insert(schoolSettings)
      .values({ key, valueJson: req.body ?? {}, updatedBy: req.user?.email || 'admin', updatedAt: new Date() })
      .onConflictDoUpdate({
        target: schoolSettings.key,
        set: { valueJson: req.body ?? {}, updatedBy: req.user?.email || 'admin', updatedAt: new Date() },
      })
      .returning();
    notifyChange('system', 'settings_update', req.user?.displayName || 'Admin', key);
    res.json({ data: row });
  } catch (err) {
    console.error('PUT /system/settings failed:', err);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

systemRouter.post('/system/seed', requirePermission('system', 'admin'), async (req, res) => {
  try {
    const result = await seedInitialDatabase();
    if (result.seeded) {
      await logAudit({ user: req.user, action: 'SEED_DATABASE', entity: 'system', summary: 'Initialized starter school dataset' });
      notifyChange('system', 'seed', req.user?.displayName || 'Admin', 'Database initialized');
    }
    res.json(result);
  } catch (err) {
    console.error('POST /system/seed failed:', err);
    res.status(500).json({ error: 'Failed to seed database.' });
  }
});
