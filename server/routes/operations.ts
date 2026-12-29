import { Router } from 'express';
import { z } from 'zod';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb } from '../../src/db/index.ts';
import {
  budgetLines,
  vendors,
  expenditureVouchers,
  registrarRecords,
  students,
  marks,
  subjects,
  assessmentColumns,
  inventoryItems,
  stockMovements,
} from '../../src/db/schema.ts';
import { requirePermission } from '../../src/middleware/auth.ts';
import { todayIso } from '../../src/shared/ethiopianCalendar.ts';
import { computeStudentMarkTotals } from '../../src/shared/v11Migration.ts';
import { logAudit, notifyChange, pushNotification } from '../audit.ts';

export const operationsRouter = Router();

// --- GOVERNMENT FINANCE (STRICTLY ZERO STUDENT TUITION FEES / FEE COLLECTION) ---
operationsRouter.get('/finance/overview', requirePermission('finance', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [budgets, vendorRows, vouchers] = await Promise.all([
      db.select().from(budgetLines).orderBy(asc(budgetLines.code)),
      db.select().from(vendors).orderBy(asc(vendors.name)),
      db.select().from(expenditureVouchers).orderBy(desc(expenditureVouchers.voucherDate), desc(expenditureVouchers.id)),
    ]);

    const spentByLine = new Map<number, number>();
    for (const v of vouchers) {
      if (v.status === 'APPROVED' || v.status === 'PAID') {
        spentByLine.set(v.budgetLineId, (spentByLine.get(v.budgetLineId) ?? 0) + Number(v.amount));
      }
    }

    const budgetData = budgets.map((b) => {
      const allocated = Number(b.allocatedAmount);
      const spent = spentByLine.get(b.id) ?? 0;
      return {
        ...b,
        allocatedAmount: allocated,
        spentAmount: spent,
        remainingAmount: Math.max(0, allocated - spent),
      };
    });

    const totalAllocated = budgetData.reduce((acc, b) => acc + b.allocatedAmount, 0);
    const totalSpent = budgetData.reduce((acc, b) => acc + b.spentAmount, 0);

    res.json({
      summary: {
        totalAllocated,
        totalSpent,
        totalRemaining: Math.max(0, totalAllocated - totalSpent),
        pendingCount: vouchers.filter((v) => v.status === 'SUBMITTED').length,
      },
      budgets: budgetData,
      vendors: vendorRows,
      vouchers: vouchers.map((v) => ({ ...v, amount: Number(v.amount) })),
    });
  } catch (err) {
    console.error('GET /finance/overview failed:', err);
    res.status(500).json({ error: 'Failed to load government finance data.' });
  }
});

operationsRouter.post('/finance/budgets', requirePermission('finance', 'write'), async (req, res) => {
  const schema = z.object({
    fiscalYear: z.string().min(2).max(20).default('2018 EC'),
    code: z.string().min(2).max(40),
    category: z.string().min(2).max(120),
    source: z.string().min(2).max(160).default('Woreda Education Bureau'),
    allocatedAmount: z.coerce.number().positive(),
    notes: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid budget line.' });
    return;
  }
  try {
    const db = getDb();
    const [created] = await db
      .insert(budgetLines)
      .values({ ...parsed.data, code: parsed.data.code.trim().toUpperCase(), allocatedAmount: String(parsed.data.allocatedAmount) })
      .returning();
    await logAudit({ user: req.user, action: 'CREATE_BUDGET', entity: 'finance', entityId: created.code, summary: `Added budget line ${created.category} (${created.allocatedAmount} ETB)` });
    notifyChange('finance', 'budget_create', req.user?.displayName || 'User', created.code);
    res.status(201).json({ data: { ...created, allocatedAmount: Number(created.allocatedAmount) } });
  } catch (err) {
    console.error('POST /finance/budgets failed:', err);
    res.status(500).json({ error: 'Failed to create budget line (code may already exist).' });
  }
});

operationsRouter.post('/finance/vendors', requirePermission('finance', 'write'), async (req, res) => {
  const schema = z.object({
    vendorCode: z.string().min(2).max(40).optional(),
    name: z.string().min(2).max(160),
    tinNumber: z.string().max(40).optional().default(''),
    category: z.string().max(100).optional().default('General Supply'),
    phone: z.string().max(40).optional().default(''),
    address: z.string().max(200).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid vendor data.' });
    return;
  }
  try {
    const db = getDb();
    const latest = await db.select({ id: vendors.id }).from(vendors).orderBy(desc(vendors.id)).limit(1);
    const vendorCode = parsed.data.vendorCode?.trim().toUpperCase() || `VND-${String((latest[0]?.id ?? 0) + 1).padStart(3, '0')}`;
    const [created] = await db.insert(vendors).values({ ...parsed.data, vendorCode }).returning();
    await logAudit({ user: req.user, action: 'CREATE_VENDOR', entity: 'finance', entityId: created.vendorCode, summary: `Registered vendor ${created.name}` });
    notifyChange('finance', 'vendor_create', req.user?.displayName || 'User', created.name);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /finance/vendors failed:', err);
    res.status(500).json({ error: 'Failed to create vendor.' });
  }
});

operationsRouter.post('/finance/vouchers', requirePermission('finance', 'write'), async (req, res) => {
  const schema = z.object({
    budgetLineId: z.coerce.number().int().positive(),
    vendorId: z.coerce.number().int().positive().nullable().optional(),
    description: z.string().min(3).max(300),
    amount: z.coerce.number().positive(),
    voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    referenceNo: z.string().max(80).optional().default(''),
    status: z.enum(['DRAFT', 'SUBMITTED']).optional().default('SUBMITTED'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid expenditure voucher.' });
    return;
  }
  try {
    const db = getDb();
    const latest = await db.select({ id: expenditureVouchers.id }).from(expenditureVouchers).orderBy(desc(expenditureVouchers.id)).limit(1);
    const voucherNo = `PV-2018-${String((latest[0]?.id ?? 0) + 1).padStart(3, '0')}`;
    const [created] = await db
      .insert(expenditureVouchers)
      .values({
        voucherNo,
        budgetLineId: parsed.data.budgetLineId,
        vendorId: parsed.data.vendorId ?? null,
        description: parsed.data.description,
        amount: String(parsed.data.amount),
        voucherDate: parsed.data.voucherDate || todayIso(),
        referenceNo: parsed.data.referenceNo,
        status: parsed.data.status,
        requestedBy: req.user?.displayName || 'Finance Officer',
      })
      .returning();

    await logAudit({ user: req.user, action: 'CREATE_VOUCHER', entity: 'finance', entityId: created.voucherNo, summary: `Voucher ${created.voucherNo}: ${created.description} (${created.amount} ETB)` });
    notifyChange('finance', 'voucher_create', req.user?.displayName || 'User', created.voucherNo);
    if (created.status === 'SUBMITTED') {
      await pushNotification({
        title: 'Expenditure Voucher Pending Approval',
        message: `${created.voucherNo} for ${Number(created.amount).toLocaleString()} ETB awaits approval.`,
        module: 'finance',
        severity: 'warning',
        targetRole: 'PRINCIPAL_ADMIN',
      });
    }
    res.status(201).json({ data: { ...created, amount: Number(created.amount) } });
  } catch (err) {
    console.error('POST /finance/vouchers failed:', err);
    res.status(500).json({ error: 'Failed to create expenditure voucher.' });
  }
});

operationsRouter.patch('/finance/vouchers/:id/status', requirePermission('finance', 'write'), async (req, res) => {
  const schema = z.object({ status: z.enum(['SUBMITTED', 'APPROVED', 'PAID', 'REJECTED']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const id = Number(req.params.id);
  const nextStatus = parsed.data.status;
  // Require PRINCIPAL_ADMIN / approve permission for APPROVED or PAID or REJECTED
  if (['APPROVED', 'PAID', 'REJECTED'].includes(nextStatus) && !['PRINCIPAL_ADMIN', 'FINANCE_OFFICER'].includes(req.user?.role ?? '')) {
    res.status(403).json({ error: 'Only authorized administrators or finance officers can approve or disburse vouchers.' });
    return;
  }
  try {
    const db = getDb();
    const [updated] = await db
      .update(expenditureVouchers)
      .set({
        status: nextStatus,
        approvedBy: ['APPROVED', 'PAID'].includes(nextStatus) ? (req.user?.displayName || 'Admin') : '',
        approvedAt: ['APPROVED', 'PAID'].includes(nextStatus) ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(expenditureVouchers.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Voucher not found.' });
      return;
    }
    await logAudit({ user: req.user, action: `VOUCHER_${nextStatus}`, entity: 'finance', entityId: updated.voucherNo, summary: `Voucher ${updated.voucherNo} moved to ${nextStatus}` });
    notifyChange('finance', 'voucher_status', req.user?.displayName || 'User', `${updated.voucherNo} -> ${nextStatus}`);
    res.json({ data: { ...updated, amount: Number(updated.amount) } });
  } catch (err) {
    console.error('PATCH /finance/vouchers/:id/status failed:', err);
    res.status(500).json({ error: 'Failed to update voucher status.' });
  }
});

// --- REGISTRAR & TRANSCRIPTS ---
operationsRouter.get('/registrar/records', requirePermission('registrar', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const rows = await db
      .select({
        id: registrarRecords.id,
        studentId: registrarRecords.studentId,
        studentCode: students.studentCode,
        studentName: students.fullName,
        currentGrade: students.grade,
        recordType: registrarRecords.recordType,
        academicYear: registrarRecords.academicYear,
        fromGrade: registrarRecords.fromGrade,
        toGrade: registrarRecords.toGrade,
        effectiveDate: registrarRecords.effectiveDate,
        documentRef: registrarRecords.documentRef,
        notes: registrarRecords.notes,
        processedBy: registrarRecords.processedBy,
      })
      .from(registrarRecords)
      .innerJoin(students, eq(registrarRecords.studentId, students.id))
      .orderBy(desc(registrarRecords.effectiveDate), desc(registrarRecords.id));
    res.json({ data: rows });
  } catch (err) {
    console.error('GET /registrar/records failed:', err);
    res.status(500).json({ error: 'Failed to load registrar records.' });
  }
});

operationsRouter.post('/registrar/records', requirePermission('registrar', 'write'), async (req, res) => {
  const schema = z.object({
    studentId: z.coerce.number().int().positive(),
    recordType: z.enum(['ADMISSION', 'PROMOTION', 'TRANSFER_IN', 'TRANSFER_OUT', 'GRADUATION', 'WITHDRAWAL']),
    academicYear: z.string().min(2).max(20).default('2018 EC'),
    fromGrade: z.coerce.number().int().min(9).max(12).nullable().optional(),
    toGrade: z.coerce.number().int().min(9).max(12).nullable().optional(),
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    documentRef: z.string().max(80).optional().default(''),
    notes: z.string().max(400).optional().default(''),
    updateStudentStatus: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registrar record.' });
    return;
  }
  const d = parsed.data;
  try {
    const db = getDb();
    const [created] = await db
      .insert(registrarRecords)
      .values({
        studentId: d.studentId,
        recordType: d.recordType,
        academicYear: d.academicYear,
        fromGrade: d.fromGrade ?? null,
        toGrade: d.toGrade ?? null,
        effectiveDate: d.effectiveDate || todayIso(),
        documentRef: d.documentRef || `REG-${Date.now().toString().slice(-6)}`,
        notes: d.notes,
        processedBy: req.user?.displayName || 'Registrar',
      })
      .returning();

    if (d.updateStudentStatus) {
      if (d.recordType === 'PROMOTION' && d.toGrade) {
        await db.update(students).set({ grade: d.toGrade, academicYear: d.academicYear, updatedAt: new Date() }).where(eq(students.id, d.studentId));
      } else if (['TRANSFER_OUT', 'GRADUATION', 'WITHDRAWAL'].includes(d.recordType)) {
        await db.update(students).set({ archived: true, updatedAt: new Date() }).where(eq(students.id, d.studentId));
      }
    }

    await logAudit({ user: req.user, action: `REGISTRAR_${d.recordType}`, entity: 'registrar', entityId: created.id, summary: `${d.recordType} recorded for student #${d.studentId}` });
    notifyChange('registrar', 'create', req.user?.displayName || 'Registrar', d.recordType);
    res.status(201).json({ data: created });
  } catch (err) {
    console.error('POST /registrar/records failed:', err);
    res.status(500).json({ error: 'Failed to create registrar record.' });
  }
});

operationsRouter.get('/registrar/transcript/:studentId', requirePermission('registrar', 'read'), async (req, res) => {
  const studentId = Number(req.params.studentId);
  try {
    const db = getDb();
    const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const [subjRows, colRows, markRows, history] = await Promise.all([
      db.select().from(subjects).orderBy(asc(subjects.sortOrder)),
      db.select().from(assessmentColumns),
      db.select().from(marks).where(eq(marks.studentId, studentId)),
      db.select().from(registrarRecords).where(eq(registrarRecords.studentId, studentId)).orderBy(asc(registrarRecords.effectiveDate)),
    ]);

    const colMax = new Map(colRows.map((c) => [c.id, Number(c.maxScore)]));
    const subjectResults = subjRows
      .map((subj) => {
        const s1 = markRows.filter((m) => m.subjectId === subj.id && m.semester === 1);
        const s2 = markRows.filter((m) => m.subjectId === subj.id && m.semester === 2);
        const c1 = s1.length ? computeStudentMarkTotals(s1.map((m) => ({ score: Number(m.score), maxScore: colMax.get(m.columnId) ?? 0 }))) : null;
        const c2 = s2.length ? computeStudentMarkTotals(s2.map((m) => ({ score: Number(m.score), maxScore: colMax.get(m.columnId) ?? 0 }))) : null;
        if (!c1 && !c2) return null;
        const avg = c1 && c2 ? Math.round(((c1.totalScore + c2.totalScore) / 2) * 10) / 10 : c1 ? c1.totalScore : c2!.totalScore;
        return {
          subjectCode: subj.code,
          nameEn: subj.nameEn,
          nameAm: subj.nameAm,
          sem1Score: c1?.totalScore ?? null,
          sem2Score: c2?.totalScore ?? null,
          annualAverage: avg,
          passed: avg >= 50,
        };
      })
      .filter(Boolean);

    res.json({ student, subjectResults, history });
  } catch (err) {
    console.error('GET /registrar/transcript/:studentId failed:', err);
    res.status(500).json({ error: 'Failed to generate transcript.' });
  }
});

// --- INVENTORY & PROPERTY ---
operationsRouter.get('/inventory', requirePermission('inventory', 'read'), async (_req, res) => {
  try {
    const db = getDb();
    const [items, movements] = await Promise.all([
      db.select().from(inventoryItems).orderBy(asc(inventoryItems.itemCode)),
      db
        .select({
          id: stockMovements.id,
          itemId: stockMovements.itemId,
          itemCode: inventoryItems.itemCode,
          itemName: inventoryItems.name,
          movementType: stockMovements.movementType,
          quantityChange: stockMovements.quantityChange,
          movementDate: stockMovements.movementDate,
          reference: stockMovements.reference,
          actorName: stockMovements.actorName,
          notes: stockMovements.notes,
        })
        .from(stockMovements)
        .innerJoin(inventoryItems, eq(stockMovements.itemId, inventoryItems.id))
        .orderBy(desc(stockMovements.movementDate), desc(stockMovements.id))
        .limit(100),
    ]);
    res.json({
      items: items.map((i) => ({ ...i, unitCostEtb: Number(i.unitCostEtb), isLowStock: i.quantity <= i.reorderLevel })),
      movements,
    });
  } catch (err) {
    console.error('GET /inventory failed:', err);
    res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

operationsRouter.post('/inventory/items', requirePermission('inventory', 'write'), async (req, res) => {
  const schema = z.object({
    itemCode: z.string().min(2).max(40).optional(),
    name: z.string().min(2).max(160),
    category: z.string().min(2).max(80),
    location: z.string().max(120).default('Main Store'),
    custodian: z.string().max(120).default('Storekeeper'),
    quantity: z.coerce.number().int().min(0).default(0),
    unit: z.string().max(30).default('pcs'),
    reorderLevel: z.coerce.number().int().min(0).default(5),
    condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED', 'RETIRED']).default('GOOD'),
    unitCostEtb: z.coerce.number().min(0).default(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid inventory item.' });
    return;
  }
  try {
    const db = getDb();
    const latest = await db.select({ id: inventoryItems.id }).from(inventoryItems).orderBy(desc(inventoryItems.id)).limit(1);
    const itemCode = parsed.data.itemCode?.trim().toUpperCase() || `INV-${String((latest[0]?.id ?? 0) + 1).padStart(3, '0')}`;
    const [created] = await db
      .insert(inventoryItems)
      .values({ ...parsed.data, itemCode, unitCostEtb: String(parsed.data.unitCostEtb) })
      .returning();
    await logAudit({ user: req.user, action: 'CREATE_INVENTORY_ITEM', entity: 'inventory', entityId: created.itemCode, summary: `Added asset ${created.name} (qty ${created.quantity})` });
    notifyChange('inventory', 'create', req.user?.displayName || 'User', created.name);
    res.status(201).json({ data: { ...created, unitCostEtb: Number(created.unitCostEtb) } });
  } catch (err) {
    console.error('POST /inventory/items failed:', err);
    res.status(500).json({ error: 'Failed to create inventory item.' });
  }
});

operationsRouter.post('/inventory/movements', requirePermission('inventory', 'write'), async (req, res) => {
  const schema = z.object({
    itemId: z.coerce.number().int().positive(),
    movementType: z.enum(['STOCK_IN', 'STOCK_OUT', 'TRANSFER', 'AUDIT_ADJUST']),
    quantityChange: z.coerce.number().int(),
    reference: z.string().max(80).optional().default(''),
    notes: z.string().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid stock movement.' });
    return;
  }
  try {
    const db = getDb();
    const [item] = await db.select().from(inventoryItems).where(eq(inventoryItems.id, parsed.data.itemId)).limit(1);
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    const delta =
      parsed.data.movementType === 'STOCK_OUT' ? -Math.abs(parsed.data.quantityChange) : parsed.data.quantityChange;
    const nextQty = item.quantity + delta;
    if (nextQty < 0) {
      res.status(400).json({ error: `Insufficient stock. Available quantity is ${item.quantity}.` });
      return;
    }
    const [movement] = await db
      .insert(stockMovements)
      .values({
        itemId: item.id,
        movementType: parsed.data.movementType,
        quantityChange: delta,
        movementDate: todayIso(),
        reference: parsed.data.reference,
        actorName: req.user?.displayName || 'Storekeeper',
        notes: parsed.data.notes,
      })
      .returning();
    await db
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} + ${delta}`, updatedAt: new Date() })
      .where(eq(inventoryItems.id, item.id));
    await logAudit({ user: req.user, action: parsed.data.movementType, entity: 'inventory', entityId: item.itemCode, summary: `${parsed.data.movementType} ${delta} ${item.unit} of ${item.name}` });
    notifyChange('inventory', 'movement', req.user?.displayName || 'User', item.name);
    res.status(201).json({ data: movement, newQuantity: nextQty });
  } catch (err) {
    console.error('POST /inventory/movements failed:', err);
    res.status(500).json({ error: 'Failed to record stock movement.' });
  }
});

operationsRouter.delete('/inventory/items/:id', requirePermission('inventory', 'delete'), async (req, res) => {
  try {
    const db = getDb();
    await db.delete(inventoryItems).where(eq(inventoryItems.id, Number(req.params.id)));
    notifyChange('inventory', 'delete', req.user?.displayName || 'User', 'Item deleted');
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /inventory/items/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete inventory item.' });
  }
});
