export type Lang = 'en' | 'am';

const DICT = {
  // Brand & Shell
  appName: { en: 'HHSMS', am: 'HHSMS' },
  schoolName: { en: 'Hulla High School', am: 'ሁላ ሁለተኛ ደረጃ ትምህርት ቤት' },
  schoolLocation: { en: 'Hulla, Sidama, Ethiopia', am: 'ሁላ፣ ሲዳማ፣ ኢትዮጵያ' },
  govSchoolNotice: {
    en: 'Government Secondary School — Tuition-Free Public Institution',
    am: 'የመንግሥት ሁለተኛ ደረጃ ትምህርት ቤት — ያለ ክፍያ የሕዝብ ትምህርት ቤት',
  },
  signInTitle: { en: 'Hulla High School Management System', am: 'የሁላ ሁለተኛ ደረጃ ትምህርት ቤት አስተዳደር ሥርዓት' },
  signInSubtitle: {
    en: 'Unified multi-user administration for academics, attendance, registrar, government finance, and campus operations.',
    am: 'ለትምህርት፣ መገኘት፣ ሬጅስትራር፣ የመንግሥት ፋይናንስ እና ግቢ አስተዳደር የተቀናጀ ሥርዓት።',
  },
  signInWithGoogle: { en: 'Sign in with Google', am: 'በGoogle ይግቡ' },
  signOut: { en: 'Sign out', am: 'ውጣ' },
  online: { en: 'Live', am: 'ቀጥታ' },
  offline: { en: 'Offline', am: 'ከመስመር ውጭ' },
  queuedItems: { en: 'Pending Sync', am: 'ለመላክ የቆየ' },
  syncNow: { en: 'Sync Now', am: 'አሁን አመሳስል' },
  installApp: { en: 'Install App', am: 'መተግበሪያ ጫን' },
  notifications: { en: 'Notifications', am: 'ማሳወቂያዎች' },
  markAllRead: { en: 'Mark all read', am: 'ሁሉንም እንዳነበብኩ ምልክት አድርግ' },
  noNotifications: { en: 'No notifications yet', am: 'እስካሁን ማሳወቂያ የለም' },
  search: { en: 'Search...', am: 'ፈልግ...' },
  add: { en: 'Add', am: 'ጨምር' },
  edit: { en: 'Edit', am: 'አስተካክል' },
  delete: { en: 'Delete', am: 'ሰርዝ' },
  save: { en: 'Save', am: 'አስቀምጥ' },
  cancel: { en: 'Cancel', am: 'ሰርዝ' },
  close: { en: 'Close', am: 'ዝጋ' },
  actions: { en: 'Actions', am: 'ተግባራት' },
  status: { en: 'Status', am: 'ሁኔታ' },
  exportCsv: { en: 'Export CSV', am: 'CSV አውርድ' },
  exportExcel: { en: 'Export Excel', am: 'Excel አውርድ' },
  printPdf: { en: 'Print / PDF', am: 'አትም / PDF' },
  loading: { en: 'Loading...', am: 'በመጫን ላይ...' },
  noData: { en: 'No records found', am: 'ምንም መረጃ አልተገኘም' },
  confirmDelete: { en: 'Confirm Deletion', am: 'መሰረዙን ያረጋግጡ' },
  archive: { en: 'Archive', am: 'አርኪቭ አድርግ' },
  restore: { en: 'Restore', am: 'መልስ' },
  active: { en: 'Active', am: 'ንቁ' },
  archived: { en: 'Archived', am: 'በአርኪቭ' },
  all: { en: 'All', am: 'ሁሉም' },
  grade: { en: 'Grade', am: 'ክፍል' },
  section: { en: 'Section', am: 'ሴክሽን' },
  stream: { en: 'Stream', am: 'ስትሪም' },
  naturalScience: { en: 'Natural Science', am: 'ተፈጥሮ ሳይንስ' },
  socialScience: { en: 'Social Science', am: 'ማኅበራዊ ሳይንስ' },
  male: { en: 'Male', am: 'ወንድ' },
  female: { en: 'Female', am: 'ሴት' },
  gender: { en: 'Gender', am: 'ጾታ' },
  date: { en: 'Date', am: 'ቀን' },
  semester: { en: 'Semester', am: 'ሴሚስተር' },
  academicYear: { en: 'Academic Year', am: 'የትምህርት ዘመን' },
  prev: { en: 'Prev', am: 'ቀዳሚ' },
  next: { en: 'Next', am: 'ቀጣይ' },
  page: { en: 'Page', am: 'ገጽ' },
  total: { en: 'Total', am: 'ድምር' },
  seedDemo: { en: 'Initialize School Starter Data', am: 'መነሻ መረጃ አስገባ' },

  // Navigation Groups
  navOverview: { en: 'Overview', am: 'አጠቃላይ' },
  navAcademicsGroup: { en: 'Core Academics', am: 'ዋና ትምህርት' },
  navOperations: { en: 'Institutional Operations', am: 'ተቋማዊ ሥራዎች' },
  navCampus: { en: 'Campus & Safety', am: 'ግቢ እና ደኅንነት' },
  navSystemGroup: { en: 'System & Reports', am: 'ሥርዓት እና ሪፖርቶች' },

  // Modules
  dashboard: { en: 'Dashboard', am: 'ዳሽቦርድ' },
  students: { en: 'Students', am: 'ተማሪዎች' },
  staff: { en: 'Teachers & Staff', am: 'መምህራን እና ሠራተኞች' },
  attendance: { en: 'Attendance', am: 'መገኘት' },
  academics: { en: 'Academics & Marks', am: 'ትምህርት እና ውጤት' },
  finance: { en: 'Government Finance', am: 'የመንግሥት ፋይናንስ' },
  registrar: { en: 'Registrar & Transcripts', am: 'ሬጅስትራር እና ትራንስክሪፕት' },
  inventory: { en: 'Inventory & Property', am: 'ንብረት እና መጋዘን' },
  library: { en: 'Library', am: 'ቤተ መጻሕፍት' },
  labs: { en: 'Laboratories', am: 'ላቦራቶሪዎች' },
  security: { en: 'Digital ID & Security', am: 'ዲጂታል መታወቂያ እና ጥበቃ' },
  clubs: { en: 'Clubs & Co-Curricular', am: 'ክበባት' },
  reports: { en: 'Reports Studio', am: 'የሪፖርት ማዕከል' },
  system: { en: 'System & Migration', am: 'ሥርዓት እና ሽግግር' },

  // Attendance Statuses
  attP: { en: 'Present', am: 'ተገኝቷል' },
  attA: { en: 'Absent', am: 'ቀርቷል' },
  attE: { en: 'Excused', am: 'በፈቃድ' },
  attL: { en: 'Late', am: 'ዘግይቷል' },
  markAllPresent: { en: 'Mark All Present', am: 'ሁሉንም ተገኝቷል በል' },
  quickIdScan: { en: 'Quick ID / QR Scan', am: 'ፈጣን መታወቂያ / QR ቅኝት' },
  morning: { en: 'Morning (AM)', am: 'ጠዋት (AM)' },
  afternoon: { en: 'Afternoon (PM)', am: 'ከሰዓት (PM)' },

  // School About (from HHSMS v11)
  visionTitle: { en: 'Vision', am: 'ራዕይ' },
  visionText: {
    en: 'To cultivate competent, ethical, and innovative citizens equipped for higher education and national development in Sidama and Ethiopia.',
    am: 'በሲዳማ እና በኢትዮጵያ ለከፍተኛ ትምህርት እና ለሀገር ልማት ብቁ፣ ሥነ ምግባር ያላቸው እና ፈጠራ ያላቸው ዜጎችን ማፍራት።',
  },
  missionTitle: { en: 'Mission', am: 'ተልዕኮ' },
  missionText: {
    en: 'To provide inclusive, quality secondary education (Grades 9–12) supported by modern digital administration, strong laboratories, and accountable public stewardship.',
    am: 'በዘመናዊ ዲጂታል አስተዳደር፣ በጠንካራ ላቦራቶሪዎች እና በተጠያቂነት የታገዘ ጥራት ያለው የሁለተኛ ደረጃ ትምህርት (ከ9–12) መስጠት።',
  },
  valuesTitle: { en: 'Core Values', am: 'እሴቶች' },
  valuesText: {
    en: 'Excellence · Integrity · Inclusivity · Public Accountability · Teamwork',
    am: 'ልቀት · ታማኝነት · አካታችነት · የሕዝብ ተጠያቂነት · የቡድን ሥራ',
  },
  developerCredit: {
    en: 'Developed by Yidnekachew Tariku · Team: Bilal Kasa',
    am: 'የተሠራው በይድነቃቸው ታሪኩ · ቡድን፡ ቢላል ካሳ',
  },
  govFinanceNote: {
    en: 'Government school fiscal management — tracks public budgets, grants, vendors, and expenditures (ETB) only. No student tuition fees or fee collection.',
    am: 'የመንግሥት ትምህርት ቤት የፋይናንስ አስተዳደር — የመንግሥት በጀት፣ እርዳታ፣ አቅራቢዎች እና ወጪዎች (ETB) ብቻ። የተማሪ ክፍያ የለም።',
  },
  libraryNoFinesNote: {
    en: 'No monetary fines are charged. Overdue books trigger an administrative hold workflow.',
    am: 'የገንዘብ ቅጣት የለም። ጊዜያቸው ያለፈባቸው መጻሕፍት በአስተዳደራዊ እገዳ ይያዛሉ።',
  },
} as const;

export type I18nKey = keyof typeof DICT;

export function t(key: I18nKey, lang: Lang): string {
  return DICT[key][lang] ?? DICT[key].en;
}
