import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  numeric,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Governance & Users (RBAC)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  role: text('role').notNull().default('TEACHER'), // UserRole
  active: boolean('active').notNull().default(true),
  preferredLang: text('preferred_lang').notNull().default('en'),
  lastLoginAt: timestamp('last_login_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. School Settings & Academic Configuration
export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').notNull(),
  updatedBy: text('updated_by').default('system'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAm: text('name_am').notNull(),
  nameEn: text('name_en').notNull(),
  streamScope: text('stream_scope').notNull().default('ALL'), // ALL | N | S
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assessmentColumns = pgTable('assessment_columns', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  labelAm: text('label_am').notNull(),
  labelEn: text('label_en').notNull(),
  maxScore: numeric('max_score', { precision: 6, scale: 2 }).notNull(),
  sortOrder: integer('sort_order').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Students Module (HHSMS v11 schema-aligned)
export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    studentCode: text('student_code').notNull().unique(), // e.g., HHS-0001
    fullName: text('full_name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    grade: integer('grade').notNull(), // 9..12
    section: text('section').notNull(), // A..F
    stream: text('stream').notNull().default(''), // '' | 'N' | 'S' (Grades 11-12)
    gender: text('gender').notNull(), // 'M' | 'F'
    dob: date('dob'),
    registrationDate: date('registration_date'),
    academicYear: text('academic_year').notNull().default('2018 EC'),
    guardianName: text('guardian_name').notNull().default(''),
    guardianPhone: text('guardian_phone').notNull().default(''),
    address: text('address').notNull().default(''),
    emergencyContact: text('emergency_contact').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('students_grade_section_idx').on(table.grade, table.section),
    index('students_norm_name_idx').on(table.normalizedName),
  ],
);

// 4. Teachers & Staff Module
export const staff = pgTable('staff', {
  id: serial('id').primaryKey(),
  staffCode: text('staff_code').notNull().unique(), // e.g., HHS-T-001
  fullName: text('full_name').notNull(),
  gender: text('gender').notNull().default('M'),
  roleTitle: text('role_title').notNull(), // Teacher, Vice Principal, Lab Tech, etc.
  department: text('department').notNull().default('General'),
  assignedSubjects: text('assigned_subjects').notNull().default(''),
  assignedClasses: text('assigned_classes').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  qualification: text('qualification').notNull().default('BSc / BA'),
  hireDate: date('hire_date'),
  employmentStatus: text('employment_status').notNull().default('ACTIVE'), // ACTIVE | ON_LEAVE | ARCHIVED
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Attendance Module (AM/PM, P/A/E/L, offline clientMutationId)
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    session: text('session').notNull(), // AM | PM
    grade: integer('grade').notNull(),
    section: text('section').notNull(),
    status: text('status').notNull(), // P | A | E | L
    recordedTime: text('recorded_time'), // HH:MM
    note: text('note').notNull().default(''),
    recordedBy: text('recorded_by').notNull().default('system'),
    clientMutationId: text('client_mutation_id').unique(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('att_student_date_session_uidx').on(table.studentId, table.date, table.session),
    index('att_date_class_idx').on(table.date, table.grade, table.section),
  ],
);

// 6. Academics & Marks Module (offline clientMutationId)
export const marks = pgTable(
  'marks',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    academicYear: text('academic_year').notNull().default('2018 EC'),
    semester: integer('semester').notNull(), // 1 | 2
    subjectId: integer('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    columnId: integer('column_id')
      .notNull()
      .references(() => assessmentColumns.id, { onDelete: 'cascade' }),
    score: numeric('score', { precision: 6, scale: 2 }).notNull(),
    recordedBy: text('recorded_by').notNull().default('system'),
    clientMutationId: text('client_mutation_id').unique(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('marks_unique_entry_uidx').on(
      table.studentId,
      table.academicYear,
      table.semester,
      table.subjectId,
      table.columnId,
    ),
    index('marks_subj_sem_idx').on(table.academicYear, table.semester, table.subjectId),
  ],
);

// 7. Government Finance Module (STRICTLY ZERO student tuition fees or fee collection)
export const budgetLines = pgTable('budget_lines', {
  id: serial('id').primaryKey(),
  fiscalYear: text('fiscal_year').notNull().default('2018 EC'),
  code: text('code').notNull().unique(),
  category: text('category').notNull(), // Block Grant, Capital, Textbooks, Lab Supplies, Utilities, Maintenance
  source: text('source').notNull().default('Woreda Education Bureau'),
  allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  vendorCode: text('vendor_code').notNull().unique(),
  name: text('name').notNull(),
  tinNumber: text('tin_number').notNull().default(''),
  category: text('category').notNull().default('General Supply'),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenditureVouchers = pgTable('expenditure_vouchers', {
  id: serial('id').primaryKey(),
  voucherNo: text('voucher_no').notNull().unique(),
  budgetLineId: integer('budget_line_id')
    .notNull()
    .references(() => budgetLines.id, { onDelete: 'restrict' }),
  vendorId: integer('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  voucherDate: date('voucher_date').notNull(),
  status: text('status').notNull().default('DRAFT'), // DRAFT | SUBMITTED | APPROVED | PAID | REJECTED
  referenceNo: text('reference_no').notNull().default(''),
  requestedBy: text('requested_by').notNull().default(''),
  approvedBy: text('approved_by').notNull().default(''),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Registrar & Transcripts Module
export const registrarRecords = pgTable('registrar_records', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .notNull()
    .references(() => students.id, { onDelete: 'cascade' }),
  recordType: text('record_type').notNull(), // ADMISSION | PROMOTION | TRANSFER_IN | TRANSFER_OUT | GRADUATION | WITHDRAWAL
  academicYear: text('academic_year').notNull().default('2018 EC'),
  fromGrade: integer('from_grade'),
  toGrade: integer('to_grade'),
  effectiveDate: date('effective_date').notNull(),
  documentRef: text('document_ref').notNull().default(''),
  notes: text('notes').notNull().default(''),
  processedBy: text('processed_by').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Inventory & Property Module
export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  itemCode: text('item_code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // Furniture, ICT, Textbook, Lab, Sports, Stationery
  location: text('location').notNull().default('Main Store'),
  custodian: text('custodian').notNull().default('Storekeeper'),
  quantity: integer('quantity').notNull().default(0),
  unit: text('unit').notNull().default('pcs'),
  reorderLevel: integer('reorder_level').notNull().default(5),
  condition: text('condition').notNull().default('GOOD'), // EXCELLENT | GOOD | FAIR | DAMAGED | RETIRED
  unitCostEtb: numeric('unit_cost_etb', { precision: 12, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  itemId: integer('item_id')
    .notNull()
    .references(() => inventoryItems.id, { onDelete: 'cascade' }),
  movementType: text('movement_type').notNull(), // STOCK_IN | STOCK_OUT | TRANSFER | AUDIT_ADJUST
  quantityChange: integer('quantity_change').notNull(),
  movementDate: date('movement_date').notNull(),
  reference: text('reference').notNull().default(''),
  actorName: text('actor_name').notNull().default('system'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Library Module (ZERO monetary fines — administrative hold workflow only)
export const libraryBooks = pgTable('library_books', {
  id: serial('id').primaryKey(),
  isbn: text('isbn').notNull().unique(),
  title: text('title').notNull(),
  author: text('author').notNull(),
  category: text('category').notNull().default('Textbook'),
  gradeLevel: text('grade_level').notNull().default('All'),
  shelfLocation: text('shelf_location').notNull().default('A-1'),
  totalCopies: integer('total_copies').notNull().default(1),
  availableCopies: integer('available_copies').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const libraryLoans = pgTable('library_loans', {
  id: serial('id').primaryKey(),
  bookId: integer('book_id')
    .notNull()
    .references(() => libraryBooks.id, { onDelete: 'cascade' }),
  borrowerType: text('borrower_type').notNull().default('STUDENT'), // STUDENT | STAFF
  borrowerCode: text('borrower_code').notNull(), // studentCode or staffCode
  borrowerName: text('borrower_name').notNull(),
  borrowedDate: date('borrowed_date').notNull(),
  dueDate: date('due_date').notNull(),
  returnedDate: date('returned_date'),
  status: text('status').notNull().default('BORROWED'), // BORROWED | RETURNED | OVERDUE_HOLD | LOST
  holdNotes: text('hold_notes').notNull().default(''),
  issuedBy: text('issued_by').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Laboratories Module
export const labs = pgTable('labs', {
  id: serial('id').primaryKey(),
  labCode: text('lab_code').notNull().unique(),
  name: text('name').notNull(),
  labType: text('lab_type').notNull(), // PHYSICS | CHEMISTRY | BIOLOGY | ICT
  roomNumber: text('room_number').notNull().default(''),
  capacity: integer('capacity').notNull().default(40),
  technicianName: text('technician_name').notNull().default(''),
  status: text('status').notNull().default('OPERATIONAL'), // OPERATIONAL | MAINTENANCE
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const labResources = pgTable('lab_resources', {
  id: serial('id').primaryKey(),
  labId: integer('lab_id')
    .notNull()
    .references(() => labs.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  resourceType: text('resource_type').notNull().default('EQUIPMENT'), // EQUIPMENT | CHEMICAL | COMPUTER
  quantity: integer('quantity').notNull().default(0),
  unit: text('unit').notNull().default('pcs'),
  condition: text('condition').notNull().default('GOOD'),
  safetyNote: text('safety_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const labSessions = pgTable('lab_sessions', {
  id: serial('id').primaryKey(),
  labId: integer('lab_id')
    .notNull()
    .references(() => labs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  classLabel: text('class_label').notNull(), // e.g., 11A-N
  teacherName: text('teacher_name').notNull(),
  sessionDate: date('session_date').notNull(),
  periodTime: text('period_time').notNull().default('09:00 - 10:00'),
  status: text('status').notNull().default('SCHEDULED'), // SCHEDULED | COMPLETED | CANCELLED
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const labIncidents = pgTable('lab_incidents', {
  id: serial('id').primaryKey(),
  labId: integer('lab_id')
    .notNull()
    .references(() => labs.id, { onDelete: 'cascade' }),
  incidentDate: date('incident_date').notNull(),
  severity: text('severity').notNull().default('LOW'), // LOW | MEDIUM | HIGH | CRITICAL
  summary: text('summary').notNull(),
  actionTaken: text('action_taken').notNull().default(''),
  reportedBy: text('reported_by').notNull().default(''),
  resolved: boolean('resolved').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Digital ID & Security Module
export const digitalIds = pgTable('digital_ids', {
  id: serial('id').primaryKey(),
  holderType: text('holder_type').notNull(), // STUDENT | STAFF
  holderCode: text('holder_code').notNull().unique(),
  holderName: text('holder_name').notNull(),
  qrToken: text('qr_token').notNull().unique(),
  issuedDate: date('issued_date').notNull(),
  expiryDate: date('expiry_date').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | REVOKED | EXPIRED
  printCount: integer('print_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securityLogs = pgTable('security_logs', {
  id: serial('id').primaryKey(),
  logType: text('log_type').notNull(), // GATE_ENTRY | GATE_EXIT | VISITOR | INCIDENT
  personCode: text('person_code').notNull().default(''),
  personName: text('person_name').notNull(),
  purpose: text('purpose').notNull().default(''),
  gateName: text('gate_name').notNull().default('Main Gate'),
  severity: text('severity').notNull().default('LOW'),
  loggedAt: timestamp('logged_at').defaultNow().notNull(),
  loggedBy: text('logged_by').notNull().default('system'),
  notes: text('notes').notNull().default(''),
});

// 13. Clubs & Co-Curricular Module
export const clubs = pgTable('clubs', {
  id: serial('id').primaryKey(),
  clubCode: text('club_code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Academic'), // Academic, Civic, Health, Sports, Arts, Environment
  advisorName: text('advisor_name').notNull().default(''),
  meetingSchedule: text('meeting_schedule').notNull().default('Friday 15:30'),
  description: text('description').notNull().default(''),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clubMemberships = pgTable(
  'club_memberships',
  {
    id: serial('id').primaryKey(),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    memberRole: text('member_role').notNull().default('Member'), // President | Secretary | Member
    joinedDate: date('joined_date').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('club_student_uidx').on(table.clubId, table.studentId)],
);

export const clubActivities = pgTable('club_activities', {
  id: serial('id').primaryKey(),
  clubId: integer('club_id')
    .notNull()
    .references(() => clubs.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  activityDate: date('activity_date').notNull(),
  participantsCount: integer('participants_count').notNull().default(0),
  summary: text('summary').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Notifications, Audit Logs & Backup Snapshots
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  module: text('module').notNull().default('system'),
  severity: text('severity').notNull().default('info'), // info | success | warning | error
  targetRole: text('target_role').notNull().default('ALL'),
  readByUids: jsonb('read_by_uids').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUid: text('actor_uid').notNull().default('system'),
    actorEmail: text('actor_email').notNull().default('system'),
    actorRole: text('actor_role').notNull().default('system'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull().default(''),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_entity_idx').on(table.entity, table.createdAt)],
);

export const backupSnapshots = pgTable('backup_snapshots', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  source: text('source').notNull().default('MANUAL'), // MANUAL | V11_IMPORT | PRE_RESTORE
  recordCounts: jsonb('record_counts').notNull().default({}),
  createdBy: text('created_by').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
