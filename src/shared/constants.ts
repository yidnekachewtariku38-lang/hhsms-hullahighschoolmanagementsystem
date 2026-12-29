export const APP_NAME = 'HHSMS';
export const SCHOOL_NAME_EN = 'Hulla High School';
export const SCHOOL_NAME_AM = 'ሁላ ሁለተኛ ደረጃ ትምህርት ቤት';
export const SCHOOL_LOCATION_EN = 'Hulla, Sidama, Ethiopia';
export const SCHOOL_LOCATION_AM = 'ሁላ፣ ሲዳማ፣ ኢትዮጵያ';
export const PRINCIPAL_ADMIN_EMAIL = 'yichotk30@gmail.com';

export const ROLES = [
  'PRINCIPAL_ADMIN',
  'VICE_PRINCIPAL',
  'REGISTRAR',
  'TEACHER',
  'FINANCE_OFFICER',
  'LIBRARIAN',
  'LAB_TECHNICIAN',
  'STOREKEEPER',
  'SECURITY_OFFICER',
  'CLUB_COORDINATOR',
] as const;
export type UserRole = (typeof ROLES)[number];

export const ROLE_LABELS: Record<UserRole, { en: string; am: string }> = {
  PRINCIPAL_ADMIN: { en: 'Principal Administrator', am: 'ዋና ርዕሰ መምህር / አስተዳዳሪ' },
  VICE_PRINCIPAL: { en: 'Vice Principal', am: 'ምክትል ርዕሰ መምህር' },
  REGISTRAR: { en: 'Registrar', am: 'ሬጅስትራር' },
  TEACHER: { en: 'Teacher', am: 'መምህር' },
  FINANCE_OFFICER: { en: 'Government Finance Officer', am: 'የፋይናንስ ባለሙያ' },
  LIBRARIAN: { en: 'Librarian', am: 'የቤተ መጻሕፍት ባለሙያ' },
  LAB_TECHNICIAN: { en: 'Lab Technician', am: 'የላቦራቶሪ ቴክኒሻን' },
  STOREKEEPER: { en: 'Property / Storekeeper', am: 'የንብረት ክፍል ኃላፊ' },
  SECURITY_OFFICER: { en: 'Security Officer', am: 'የጥበቃ ኃላፊ' },
  CLUB_COORDINATOR: { en: 'Club Coordinator', am: 'የክበባት አስተባባሪ' },
};

export const GRADES = [9, 10, 11, 12] as const;
export const SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const STREAMS = ['N', 'S'] as const;
export type StudentStream = 'N' | 'S' | '';

export const ATTENDANCE_STATUSES = ['P', 'A', 'E', 'L'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SESSIONS = ['AM', 'PM'] as const;
export type AttendanceSession = (typeof ATTENDANCE_SESSIONS)[number];

export const DEFAULT_SUBJECTS = [
  { code: 'AMH', nameAm: 'አማርኛ', nameEn: 'Amharic', isStreamExclusive: false },
  { code: 'ENG', nameAm: 'እንግሊዝኛ', nameEn: 'English', isStreamExclusive: false },
  { code: 'MTH', nameAm: 'ሒሳብ', nameEn: 'Mathematics', isStreamExclusive: false },
  { code: 'PHY', nameAm: 'ፊዚክስ', nameEn: 'Physics', isStreamExclusive: true },
  { code: 'CHM', nameAm: 'ኬሚስትሪ', nameEn: 'Chemistry', isStreamExclusive: true },
  { code: 'BIO', nameAm: 'ባዮሎጂ', nameEn: 'Biology', isStreamExclusive: true },
  { code: 'HIS', nameAm: 'ታሪክ', nameEn: 'History', isStreamExclusive: true },
  { code: 'GEO', nameAm: 'ጂኦግራፊ', nameEn: 'Geography', isStreamExclusive: true },
  { code: 'CIV', nameAm: 'ሲቪክስ', nameEn: 'Civics', isStreamExclusive: false },
  { code: 'ECO', nameAm: 'ኢኮኖሚክስ', nameEn: 'Economics', isStreamExclusive: true },
  { code: 'ICT', nameAm: 'አይሲቲ', nameEn: 'ICT', isStreamExclusive: false },
  { code: 'HPE', nameAm: 'ሥነ አካል ማጎልመሻ', nameEn: 'Health & Physical Education', isStreamExclusive: false },
] as const;

export const DEFAULT_STREAM_SUBJECTS: Record<'N' | 'S', string[]> = {
  N: ['ፊዚክስ', 'ኬሚስትሪ', 'ባዮሎጂ'],
  S: ['ታሪክ', 'ጂኦግራፊ', 'ኢኮኖሚክስ'],
};

export const DEFAULT_ASSESSMENT_COLUMNS = [
  { key: 'quiz', labelAm: 'ኩዊዝ', labelEn: 'Quiz', maxScore: 10, sortOrder: 1 },
  { key: 'test', labelAm: 'ቴስት', labelEn: 'Test', maxScore: 10, sortOrder: 2 },
  { key: 'assignment', labelAm: 'አሳይመንት', labelEn: 'Assignment', maxScore: 10, sortOrder: 3 },
  { key: 'midterm', labelAm: 'መካከለኛ ፈተና', labelEn: 'Midterm Exam', maxScore: 20, sortOrder: 4 },
  { key: 'final', labelAm: 'ማጠቃለያ ፈተና', labelEn: 'Final Exam', maxScore: 50, sortOrder: 5 },
] as const;

export const VOUCHER_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'REJECTED'] as const;
export type VoucherStatus = (typeof VOUCHER_STATUSES)[number];

export const REG_RECORD_TYPES = ['ADMISSION', 'PROMOTION', 'TRANSFER_IN', 'TRANSFER_OUT', 'GRADUATION', 'WITHDRAWAL'] as const;
export const ITEM_CONDITIONS = ['EXCELLENT', 'GOOD', 'FAIR', 'DAMAGED', 'RETIRED'] as const;
export const MOVEMENT_TYPES = ['STOCK_IN', 'STOCK_OUT', 'TRANSFER', 'AUDIT_ADJUST'] as const;
export const LOAN_STATUSES = ['BORROWED', 'RETURNED', 'OVERDUE_HOLD', 'LOST'] as const;
export const LAB_TYPES = ['PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'ICT'] as const;
export const INCIDENT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const SECURITY_LOG_TYPES = ['GATE_ENTRY', 'GATE_EXIT', 'VISITOR', 'INCIDENT'] as const;
export const PASS_MARK_THRESHOLD = 50;
