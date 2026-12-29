import { count } from 'drizzle-orm';
import crypto from 'node:crypto';
import { getDb } from './index.ts';
import {
  subjects,
  assessmentColumns,
  schoolSettings,
  students,
  staff,
  attendanceRecords,
  marks,
  budgetLines,
  vendors,
  expenditureVouchers,
  registrarRecords,
  inventoryItems,
  stockMovements,
  libraryBooks,
  libraryLoans,
  labs,
  labResources,
  labSessions,
  labIncidents,
  digitalIds,
  securityLogs,
  clubs,
  clubMemberships,
  clubActivities,
  notifications,
} from './schema.ts';
import {
  DEFAULT_SUBJECTS,
  DEFAULT_ASSESSMENT_COLUMNS,
  DEFAULT_STREAM_SUBJECTS,
} from '../shared/constants.ts';
import { normalizeName } from '../shared/v11Migration.ts';
import { shiftIsoDays, todayIso } from '../shared/ethiopianCalendar.ts';

export async function seedInitialDatabase(): Promise<{ seeded: boolean; summary: Record<string, number> }> {
  const db = getDb();

  // 1. Always ensure default subjects & assessment columns exist idempotently
  for (let i = 0; i < DEFAULT_SUBJECTS.length; i++) {
    const s = DEFAULT_SUBJECTS[i];
    const streamScope = DEFAULT_STREAM_SUBJECTS.N.includes(s.nameAm)
      ? 'N'
      : DEFAULT_STREAM_SUBJECTS.S.includes(s.nameAm)
        ? 'S'
        : 'ALL';
    await db
      .insert(subjects)
      .values({
        code: s.code,
        nameAm: s.nameAm,
        nameEn: s.nameEn,
        streamScope,
        sortOrder: i + 1,
        isActive: true,
      })
      .onConflictDoNothing({ target: subjects.code });
  }

  for (const col of DEFAULT_ASSESSMENT_COLUMNS) {
    await db
      .insert(assessmentColumns)
      .values({
        key: col.key,
        labelAm: col.labelAm,
        labelEn: col.labelEn,
        maxScore: String(col.maxScore),
        sortOrder: col.sortOrder,
        isActive: true,
      })
      .onConflictDoNothing({ target: assessmentColumns.key });
  }

  await db
    .insert(schoolSettings)
    .values({
      key: 'school_profile',
      valueJson: {
        nameEn: 'Hulla High School',
        nameAm: 'ሁላ ሁለተኛ ደረጃ ትምህርት ቤት',
        region: 'Sidama, Ethiopia',
        schoolType: 'Government Secondary School (Tuition-Free)',
        activeAcademicYear: '2018 EC',
        activeSemester: 1,
        streamSubjects: DEFAULT_STREAM_SUBJECTS,
      },
      updatedBy: 'seed',
    })
    .onConflictDoNothing({ target: schoolSettings.key });

  const [{ value: studentCount }] = await db.select({ value: count() }).from(students);
  if (studentCount > 0) {
    return { seeded: false, summary: { existingStudents: studentCount } };
  }

  const today = todayIso();

  // 2. Seed realistic Hulla / Sidama Ethiopian students across Grades 9-12 (N & S streams for 11-12)
  const seedStudents = [
    { code: 'HHS-0001', name: 'Abebe Tadesse Gemechu', g: 9, s: 'A', sr: '', x: 'M', dob: '2010-03-14', pn: 'Tadesse Gemechu', p: '0916123401' },
    { code: 'HHS-0002', name: 'Birtukan Lemma Dagne', g: 9, s: 'A', sr: '', x: 'F', dob: '2010-07-22', pn: 'Lemma Dagne', p: '0916123402' },
    { code: 'HHS-0003', name: 'Chala Kebede Worku', g: 9, s: 'A', sr: '', x: 'M', dob: '2010-01-09', pn: 'Kebede Worku', p: '0916123403' },
    { code: 'HHS-0004', name: 'Selamawit Bekele Woldie', g: 9, s: 'B', sr: '', x: 'F', dob: '2010-11-02', pn: 'Bekele Woldie', p: '0916123404' },
    { code: 'HHS-0005', name: 'Dawit Mekonnen Alemu', g: 10, s: 'A', sr: '', x: 'M', dob: '2009-05-18', pn: 'Mekonnen Alemu', p: '0916123405' },
    { code: 'HHS-0006', name: 'Tigist Hailegiorgis Desta', g: 10, s: 'A', sr: '', x: 'F', dob: '2009-08-30', pn: 'Hailegiorgis Desta', p: '0916123406' },
    { code: 'HHS-0007', name: 'Elias Tesfaye Mulugeta', g: 10, s: 'B', sr: '', x: 'M', dob: '2009-02-11', pn: 'Tesfaye Mulugeta', p: '0916123407' },
    { code: 'HHS-0008', name: 'Hanna Solomon Girma', g: 10, s: 'B', sr: '', x: 'F', dob: '2009-12-05', pn: 'Solomon Girma', p: '0916123408' },
    { code: 'HHS-0009', name: 'Samuel Yohannes Kassa', g: 11, s: 'A', sr: 'N', x: 'M', dob: '2008-04-12', pn: 'Yohannes Kassa', p: '0916123409' },
    { code: 'HHS-0010', name: 'Meron Assefa Berhanu', g: 11, s: 'A', sr: 'N', x: 'F', dob: '2008-09-19', pn: 'Assefa Berhanu', p: '0916123410' },
    { code: 'HHS-0011', name: 'Yonas Fekadu Ayele', g: 11, s: 'A', sr: 'S', x: 'M', dob: '2008-06-25', pn: 'Fekadu Ayele', p: '0916123411' },
    { code: 'HHS-0012', name: 'Rahel Getachew Tilahun', g: 11, s: 'A', sr: 'S', x: 'F', dob: '2008-10-08', pn: 'Getachew Tilahun', p: '0916123412' },
    { code: 'HHS-0013', name: 'Natnael Dereje Shiferaw', g: 12, s: 'A', sr: 'N', x: 'M', dob: '2007-03-04', pn: 'Dereje Shiferaw', p: '0916123413' },
    { code: 'HHS-0014', name: 'Kidist Alemayehu Negash', g: 12, s: 'A', sr: 'N', x: 'F', dob: '2007-07-17', pn: 'Alemayehu Negash', p: '0916123414' },
    { code: 'HHS-0015', name: 'Fikru Demissie Wube', g: 12, s: 'A', sr: 'S', x: 'M', dob: '2007-01-29', pn: 'Demissie Wube', p: '0916123415' },
    { code: 'HHS-0016', name: 'Eden Daniel Tekle', g: 12, s: 'A', sr: 'S', x: 'F', dob: '2007-11-15', pn: 'Daniel Tekle', p: '0916123416' },
  ];

  const insertedStudents = await db
    .insert(students)
    .values(
      seedStudents.map((s) => ({
        studentCode: s.code,
        fullName: s.name,
        normalizedName: normalizeName(s.name),
        grade: s.g,
        section: s.s,
        stream: s.sr,
        gender: s.x,
        dob: s.dob,
        registrationDate: shiftIsoDays(today, -60),
        academicYear: '2018 EC',
        guardianName: s.pn,
        guardianPhone: s.p,
        address: 'Hulla Town, Sidama',
        emergencyContact: s.p,
      })),
    )
    .onConflictDoNothing({ target: students.studentCode })
    .returning();

  // 3. Seed Teachers & Staff
  const seedStaff = [
    { code: 'HHS-T-001', name: 'Yidnekachew Tariku', g: 'M', role: 'Principal & Lead Administrator', dept: 'Administration', subj: 'ICT / Admin', cls: 'All', phone: '0916000101', qual: 'MSc' },
    { code: 'HHS-T-002', name: 'Bilal Kasa', g: 'M', role: 'Vice Principal (Academics)', dept: 'Academics', subj: 'Mathematics', cls: '11A, 12A', phone: '0916000102', qual: 'MSc' },
    { code: 'HHS-T-003', name: 'Alemnesh Taye', g: 'F', role: 'Senior Teacher', dept: 'Natural Science', subj: 'Physics', cls: '11A-N, 12A-N', phone: '0916000103', qual: 'BSc' },
    { code: 'HHS-T-004', name: 'Girma Hailu', g: 'M', role: 'Senior Teacher', dept: 'Languages', subj: 'English', cls: '9A, 9B, 10A', phone: '0916000104', qual: 'BA' },
    { code: 'HHS-T-005', name: 'Meseret Wolde', g: 'F', role: 'Lab Technician', dept: 'Laboratories', subj: 'Chemistry / Biology Lab', cls: 'All', phone: '0916000105', qual: 'BSc' },
    { code: 'HHS-T-006', name: 'Tewodros Asfaw', g: 'M', role: 'Librarian', dept: 'Library', subj: '—', cls: 'All', phone: '0916000106', qual: 'BA' },
    { code: 'HHS-T-007', name: 'Muluwork Abate', g: 'F', role: 'Government Finance Officer', dept: 'Finance', subj: '—', cls: '—', phone: '0916000107', qual: 'BA' },
    { code: 'HHS-T-008', name: 'Kassahun Bekele', g: 'M', role: 'Security Officer', dept: 'Campus Safety', subj: '—', cls: 'Main Gate', phone: '0916000108', qual: 'Diploma' },
  ];

  await db
    .insert(staff)
    .values(
      seedStaff.map((st) => ({
        staffCode: st.code,
        fullName: st.name,
        gender: st.g,
        roleTitle: st.role,
        department: st.dept,
        assignedSubjects: st.subj,
        assignedClasses: st.cls,
        phone: st.phone,
        email: `${st.code.toLowerCase()}@hullahigh.edu.et`,
        qualification: st.qual,
        hireDate: shiftIsoDays(today, -400),
      })),
    )
    .onConflictDoNothing({ target: staff.staffCode });

  // 4. Seed 5 days of AM attendance trends
  const attRows: Array<typeof attendanceRecords.$inferInsert> = [];
  for (let dOffset = 4; dOffset >= 0; dOffset--) {
    const dt = shiftIsoDays(today, -dOffset);
    insertedStudents.forEach((stu, idx) => {
      const mod = (idx + dOffset) % 13;
      const status = mod === 0 ? 'A' : mod === 5 ? 'L' : mod === 9 ? 'E' : 'P';
      attRows.push({
        studentId: stu.id,
        date: dt,
        session: 'AM',
        grade: stu.grade,
        section: stu.section,
        status,
        recordedTime: status === 'L' ? '08:22' : '08:05',
        recordedBy: 'seed',
      });
    });
  }
  if (attRows.length > 0) {
    await db.insert(attendanceRecords).values(attRows).onConflictDoNothing();
  }

  // 5. Seed sample Marks for Mathematics & Physics
  const allSubjects = await db.select().from(subjects);
  const allCols = await db.select().from(assessmentColumns);
  const mathSubj = allSubjects.find((s) => s.code === 'MTH');
  const engSubj = allSubjects.find((s) => s.code === 'ENG');
  if (mathSubj && engSubj && allCols.length > 0) {
    const markRows: Array<typeof marks.$inferInsert> = [];
    insertedStudents.slice(0, 8).forEach((stu, i) => {
      allCols.forEach((col, cIdx) => {
        const maxVal = Number(col.maxScore);
        const ratio = 0.58 + ((i * 7 + cIdx * 11) % 38) / 100;
        const score = Math.min(maxVal, Math.round(maxVal * ratio * 10) / 10);
        markRows.push({
          studentId: stu.id,
          academicYear: '2018 EC',
          semester: 1,
          subjectId: mathSubj.id,
          columnId: col.id,
          score: String(score),
          recordedBy: 'seed',
        });
        const engScore = Math.min(maxVal, Math.round(maxVal * (0.55 + ((i * 5 + cIdx * 9) % 40) / 100) * 10) / 10);
        markRows.push({
          studentId: stu.id,
          academicYear: '2018 EC',
          semester: 1,
          subjectId: engSubj.id,
          columnId: col.id,
          score: String(engScore),
          recordedBy: 'seed',
        });
      });
    });
    await db.insert(marks).values(markRows).onConflictDoNothing();
  }

  // 6. Seed Government Finance (STRICTLY ZERO tuition fees / fee collection)
  const insertedBudgets = await db
    .insert(budgetLines)
    .values([
      {
        fiscalYear: '2018 EC',
        code: 'BG-2018-01',
        category: 'Government Block Grant',
        source: 'Sidama Regional Education Bureau',
        allocatedAmount: '850000.00',
        notes: 'Annual recurrent public school operational allocation',
      },
      {
        fiscalYear: '2018 EC',
        code: 'BG-2018-02',
        category: 'Laboratory & ICT Supplies',
        source: 'Hulla Woreda Education Office',
        allocatedAmount: '320000.00',
        notes: 'Science lab reagents, equipment calibration, computer lab upkeep',
      },
      {
        fiscalYear: '2018 EC',
        code: 'BG-2018-03',
        category: 'Textbooks & Library Resources',
        source: 'Ministry of Education Grant',
        allocatedAmount: '240000.00',
        notes: 'Curriculum reference books and library shelving',
      },
      {
        fiscalYear: '2018 EC',
        code: 'BG-2018-04',
        category: 'Utilities & Facility Maintenance',
        source: 'Woreda Capital Allocation',
        allocatedAmount: '190000.00',
        notes: 'Electricity, water supply, classroom repair, chalk & stationery',
      },
    ])
    .onConflictDoNothing({ target: budgetLines.code })
    .returning();

  const insertedVendors = await db
    .insert(vendors)
    .values([
      { vendorCode: 'VND-001', name: 'Sidama Educational Supplies PLC', tinNumber: '0049821304', category: 'Stationery & Books', phone: '0462201122', address: 'Hawassa' },
      { vendorCode: 'VND-002', name: 'EthioScience Lab Equipment', tinNumber: '0058712340', category: 'Lab Supplies', phone: '0115512233', address: 'Addis Ababa' },
      { vendorCode: 'VND-003', name: 'Hulla Electric & Water Service', tinNumber: '0011223344', category: 'Utilities', phone: '0462340011', address: 'Hulla' },
    ])
    .onConflictDoNothing({ target: vendors.vendorCode })
    .returning();

  if (insertedBudgets.length >= 3 && insertedVendors.length >= 2) {
    await db
      .insert(expenditureVouchers)
      .values([
        {
          voucherNo: 'PV-2018-001',
          budgetLineId: insertedBudgets[1].id,
          vendorId: insertedVendors[1].id,
          description: 'Physics optics kit & Chemistry glassware replenishment',
          amount: '78500.00',
          voucherDate: shiftIsoDays(today, -15),
          status: 'PAID',
          referenceNo: 'CHK-88412',
          requestedBy: 'Meseret Wolde',
          approvedBy: 'Yidnekachew Tariku',
          approvedAt: new Date(),
        },
        {
          voucherNo: 'PV-2018-002',
          budgetLineId: insertedBudgets[2].id,
          vendorId: insertedVendors[0].id,
          description: 'Grade 11-12 Natural & Social Science reference books',
          amount: '112400.00',
          voucherDate: shiftIsoDays(today, -7),
          status: 'APPROVED',
          referenceNo: 'PO-2018-19',
          requestedBy: 'Tewodros Asfaw',
          approvedBy: 'Yidnekachew Tariku',
          approvedAt: new Date(),
        },
        {
          voucherNo: 'PV-2018-003',
          budgetLineId: insertedBudgets[3].id,
          vendorId: insertedVendors[2].id,
          description: 'Quarterly electricity and campus water bill settlement',
          amount: '24800.00',
          voucherDate: shiftIsoDays(today, -2),
          status: 'SUBMITTED',
          referenceNo: 'INV-4410',
          requestedBy: 'Muluwork Abate',
        },
      ])
      .onConflictDoNothing({ target: expenditureVouchers.voucherNo });
  }

  // 7. Registrar Records
  if (insertedStudents.length >= 4) {
    await db.insert(registrarRecords).values([
      { studentId: insertedStudents[0].id, recordType: 'ADMISSION', academicYear: '2018 EC', toGrade: 9, effectiveDate: shiftIsoDays(today, -60), documentRef: 'ADM-2018-001', notes: 'New Grade 9 intake', processedBy: 'Registrar' },
      { studentId: insertedStudents[8].id, recordType: 'PROMOTION', academicYear: '2018 EC', fromGrade: 10, toGrade: 11, effectiveDate: shiftIsoDays(today, -58), documentRef: 'PRM-2018-041', notes: 'Placed into Natural Science stream', processedBy: 'Registrar' },
      { studentId: insertedStudents[12].id, recordType: 'PROMOTION', academicYear: '2018 EC', fromGrade: 11, toGrade: 12, effectiveDate: shiftIsoDays(today, -55), documentRef: 'PRM-2018-109', notes: 'Grade 12 Natural Science candidate', processedBy: 'Registrar' },
    ]);
  }

  // 8. Inventory & Stock Movements
  const insertedItems = await db
    .insert(inventoryItems)
    .values([
      { itemCode: 'INV-001', name: 'Student Dual Desk (Steel Frame)', category: 'Furniture', location: 'Classrooms 9-12', custodian: 'Storekeeper', quantity: 240, unit: 'pcs', reorderLevel: 20, condition: 'GOOD', unitCostEtb: '3200.00' },
      { itemCode: 'INV-002', name: 'Desktop Computer (Core i5)', category: 'ICT', location: 'ICT Lab 1', custodian: 'ICT Coordinator', quantity: 28, unit: 'units', reorderLevel: 5, condition: 'GOOD', unitCostEtb: '42000.00' },
      { itemCode: 'INV-003', name: 'Whiteboard Markers (Box of 12)', category: 'Stationery', location: 'Main Store', custodian: 'Storekeeper', quantity: 4, unit: 'boxes', reorderLevel: 10, condition: 'GOOD', unitCostEtb: '950.00' },
      { itemCode: 'INV-004', name: 'Solar Backup Battery 200Ah', category: 'ICT', location: 'Admin Office', custodian: 'Storekeeper', quantity: 3, unit: 'units', reorderLevel: 2, condition: 'EXCELLENT', unitCostEtb: '28000.00' },
    ])
    .onConflictDoNothing({ target: inventoryItems.itemCode })
    .returning();

  if (insertedItems.length > 0) {
    await db.insert(stockMovements).values({
      itemId: insertedItems[0].id,
      movementType: 'STOCK_IN',
      quantityChange: 40,
      movementDate: shiftIsoDays(today, -20),
      reference: 'GRN-2018-011',
      actorName: 'Storekeeper',
      notes: 'Regional education bureau furniture delivery',
    });
  }

  // 9. Library Books & Loans (NO fines)
  const insertedBooks = await db
    .insert(libraryBooks)
    .values([
      { isbn: '978-99944-0-101-1', title: 'Grade 12 Physics Student Textbook', author: 'Ministry of Education Ethiopia', category: 'Textbook', gradeLevel: '12', shelfLocation: 'S-PHY-1', totalCopies: 45, availableCopies: 42 },
      { isbn: '978-99944-0-102-8', title: 'Grade 11 Mathematics Reference', author: 'Ministry of Education Ethiopia', category: 'Textbook', gradeLevel: '11', shelfLocation: 'S-MTH-2', totalCopies: 38, availableCopies: 36 },
      { isbn: '978-99944-0-201-8', title: 'Ethiopian History (1855–1991)', author: 'Bahru Zewde', category: 'History', gradeLevel: 'All', shelfLocation: 'S-HIS-1', totalCopies: 15, availableCopies: 14 },
      { isbn: '978-99944-0-301-5', title: 'Advanced English Grammar & Composition', author: 'Oxford University Press', category: 'Language', gradeLevel: '9-12', shelfLocation: 'S-ENG-3', totalCopies: 20, availableCopies: 20 },
    ])
    .onConflictDoNothing({ target: libraryBooks.isbn })
    .returning();

  if (insertedBooks.length >= 2 && insertedStudents.length >= 10) {
    await db.insert(libraryLoans).values([
      {
        bookId: insertedBooks[0].id,
        borrowerType: 'STUDENT',
        borrowerCode: insertedStudents[12].studentCode,
        borrowerName: insertedStudents[12].fullName,
        borrowedDate: shiftIsoDays(today, -10),
        dueDate: shiftIsoDays(today, 4),
        status: 'BORROWED',
        issuedBy: 'Tewodros Asfaw',
      },
      {
        bookId: insertedBooks[2].id,
        borrowerType: 'STUDENT',
        borrowerCode: insertedStudents[10].studentCode,
        borrowerName: insertedStudents[10].fullName,
        borrowedDate: shiftIsoDays(today, -25),
        dueDate: shiftIsoDays(today, -5),
        status: 'OVERDUE_HOLD',
        holdNotes: 'Administrative reminder issued — no monetary fine.',
        issuedBy: 'Tewodros Asfaw',
      },
    ]);
  }

  // 10. Laboratories
  const insertedLabs = await db
    .insert(labs)
    .values([
      { labCode: 'LAB-PHY', name: 'Physics Laboratory', labType: 'PHYSICS', roomNumber: 'Block B - 101', capacity: 40, technicianName: 'Meseret Wolde', status: 'OPERATIONAL' },
      { labCode: 'LAB-CHM', name: 'Chemistry Laboratory', labType: 'CHEMISTRY', roomNumber: 'Block B - 102', capacity: 36, technicianName: 'Meseret Wolde', status: 'OPERATIONAL' },
      { labCode: 'LAB-BIO', name: 'Biology Laboratory', labType: 'BIOLOGY', roomNumber: 'Block B - 103', capacity: 40, technicianName: 'Meseret Wolde', status: 'OPERATIONAL' },
      { labCode: 'LAB-ICT', name: 'ICT Computer Lab', labType: 'ICT', roomNumber: 'Block C - 201', capacity: 32, technicianName: 'Yidnekachew Tariku', status: 'OPERATIONAL' },
    ])
    .onConflictDoNothing({ target: labs.labCode })
    .returning();

  if (insertedLabs.length >= 2) {
    await db.insert(labResources).values([
      { labId: insertedLabs[0].id, name: 'Digital Multimeter', resourceType: 'EQUIPMENT', quantity: 14, unit: 'pcs', condition: 'GOOD', safetyNote: 'Keep dry; calibrate voltage range before use' },
      { labId: insertedLabs[1].id, name: 'Distilled Water (5L)', resourceType: 'CHEMICAL', quantity: 8, unit: 'bottles', condition: 'GOOD', safetyNote: 'Label clearly and store upright' },
      { labId: insertedLabs[2].id, name: 'Compound Microscope', resourceType: 'EQUIPMENT', quantity: 12, unit: 'pcs', condition: 'GOOD', safetyNote: 'Clean lenses with optical paper only' },
    ]);
    await db.insert(labSessions).values([
      { labId: insertedLabs[0].id, title: 'Refraction of Light Experiment', classLabel: '11A-N', teacherName: 'Alemnesh Taye', sessionDate: today, periodTime: '09:30 - 10:30', status: 'SCHEDULED' },
      { labId: insertedLabs[1].id, title: 'Acid-Base Titration Lab', classLabel: '12A-N', teacherName: 'Meseret Wolde', sessionDate: shiftIsoDays(today, 1), periodTime: '11:00 - 12:00', status: 'SCHEDULED' },
    ]);
    await db.insert(labIncidents).values({
      labId: insertedLabs[1].id,
      incidentDate: shiftIsoDays(today, -12),
      severity: 'LOW',
      summary: 'Minor 250ml beaker cracked during cleanup',
      actionTaken: 'Safely disposed in glass container; zero injuries',
      reportedBy: 'Meseret Wolde',
      resolved: true,
    });
  }

  // 11. Digital IDs & Security Logs
  if (insertedStudents.length > 0) {
    const idRows = insertedStudents.slice(0, 6).map((stu) => ({
      holderType: 'STUDENT',
      holderCode: stu.studentCode,
      holderName: stu.fullName,
      qrToken: `HHS-${stu.studentCode}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      issuedDate: shiftIsoDays(today, -50),
      expiryDate: shiftIsoDays(today, 315),
      status: 'ACTIVE',
      printCount: 1,
    }));
    await db.insert(digitalIds).values(idRows).onConflictDoNothing({ target: digitalIds.holderCode });
  }

  await db.insert(securityLogs).values([
    { logType: 'GATE_ENTRY', personCode: 'HHS-0001', personName: 'Abebe Tadesse Gemechu', purpose: 'Morning Attendance', gateName: 'Main Gate', severity: 'LOW', loggedBy: 'Kassahun Bekele' },
    { logType: 'VISITOR', personCode: '', personName: 'Desta Fikadu (Woreda Inspector)', purpose: 'Quarterly School Inspection', gateName: 'Main Gate', severity: 'LOW', loggedBy: 'Kassahun Bekele' },
  ]);

  // 12. Clubs & Co-Curricular
  const insertedClubs = await db
    .insert(clubs)
    .values([
      { clubCode: 'CLB-STEM', name: 'Science & Innovation Club', category: 'Academic', advisorName: 'Alemnesh Taye', meetingSchedule: 'Wednesday 15:30', description: 'Physics, chemistry, and coding projects for Grades 9-12' },
      { clubCode: 'CLB-ENV', name: 'Green Sidama Environmental Club', category: 'Environment', advisorName: 'Girma Hailu', meetingSchedule: 'Friday 15:00', description: 'Campus tree planting, waste sorting, and climate awareness' },
      { clubCode: 'CLB-CIV', name: 'Civic & Debate Society', category: 'Civic', advisorName: 'Bilal Kasa', meetingSchedule: 'Thursday 15:30', description: 'Ethics, debate tournaments, and student leadership' },
    ])
    .onConflictDoNothing({ target: clubs.clubCode })
    .returning();

  if (insertedClubs.length > 0 && insertedStudents.length >= 4) {
    await db
      .insert(clubMemberships)
      .values([
        { clubId: insertedClubs[0].id, studentId: insertedStudents[8].id, memberRole: 'President', joinedDate: shiftIsoDays(today, -40) },
        { clubId: insertedClubs[0].id, studentId: insertedStudents[9].id, memberRole: 'Secretary', joinedDate: shiftIsoDays(today, -40) },
        { clubId: insertedClubs[1].id, studentId: insertedStudents[1].id, memberRole: 'Member', joinedDate: shiftIsoDays(today, -35) },
      ])
      .onConflictDoNothing();
    await db.insert(clubActivities).values({
      clubId: insertedClubs[1].id,
      title: 'Campus Indigenous Tree Planting Drive',
      activityDate: shiftIsoDays(today, -9),
      participantsCount: 48,
      summary: 'Planted 120 indigenous seedlings around Block B and the sports ground.',
    });
  }

  await db.insert(notifications).values({
    title: 'Welcome to HHSMS Cloud Platform',
    message: 'Hulla High School database initialized with Grades 9–12, government budgets, and dual EN/AM + Ethiopian calendar support.',
    module: 'system',
    severity: 'success',
    targetRole: 'ALL',
    readByUids: [],
  });

  return {
    seeded: true,
    summary: {
      students: insertedStudents.length,
      staff: seedStaff.length,
      subjects: DEFAULT_SUBJECTS.length,
      budgetLines: insertedBudgets.length,
    },
  };
}
