import { z } from 'zod';

// Exact HHSMS v11 backup JSON structure stored under localStorage key "hh":
// { app: "HHSMS", v: 11, st, att, tm, aud, mk, mc, sj, sx, an }

export const v11StudentSchema = z.object({
  id: z.string().min(1),
  rd: z.string().optional().default(''),
  n: z.string().min(1),
  g: z.union([z.number(), z.string()]).transform((v) => Number(v)),
  s: z.string().optional().default('A'),
  sr: z.enum(['N', 'S', '']).optional().default(''),
  x: z.enum(['M', 'F']).optional().default('M'),
  dob: z.string().optional().default(''),
  ay: z.string().optional().default('2018'),
  pn: z.string().optional().default(''),
  p: z.string().optional().default(''),
  ad: z.string().optional().default(''),
  em: z.string().optional().default(''),
  photo: z.string().optional().default(''),
  arch: z.boolean().optional().default(false),
});

export const v11AuditSchema = z.object({
  t: z.string(),
  id: z.string(),
  k: z.string(),
  f: z.string().optional().default(''),
  to: z.string(),
});

export const v11BackupSchema = z.object({
  app: z.string().optional(),
  v: z.number().optional(),
  an: z.string().optional().default(''),
  st: z.array(v11StudentSchema).optional().default([]),
  att: z.record(z.string(), z.record(z.string(), z.string())).optional().default({}),
  tm: z.record(z.string(), z.string()).optional().default({}),
  aud: z.array(v11AuditSchema).optional().default([]),
  mk: z.record(z.string(), z.record(z.string(), z.array(z.union([z.number(), z.string(), z.null()])))).optional().default({}),
  mc: z.array(z.tuple([z.string(), z.union([z.number(), z.string()])])).optional().default([]),
  sj: z.array(z.string()).optional().default([]),
  sx: z
    .object({
      N: z.array(z.string()).optional().default([]),
      S: z.array(z.string()).optional().default([]),
    })
    .optional(),
});

export type V11Backup = z.infer<typeof v11BackupSchema>;

export interface NormalizedV11Student {
  studentCode: string;
  fullName: string;
  grade: number;
  section: string;
  stream: 'N' | 'S' | '';
  gender: 'M' | 'F';
  dob: string | null;
  registrationDate: string | null;
  academicYear: string;
  guardianName: string;
  guardianPhone: string;
  address: string;
  emergencyContact: string;
  photoUrl: string;
  archived: boolean;
}

export interface NormalizedV11Attendance {
  date: string;
  session: 'AM' | 'PM';
  grade: number;
  section: string;
  studentCode: string;
  status: 'P' | 'A' | 'E' | 'L';
  recordedTime: string | null;
}

export interface NormalizedV11Mark {
  semester: number;
  grade: number;
  section: string;
  subjectName: string;
  studentCode: string;
  columnIndex: number;
  score: number;
}

export interface ParsedV11Payload {
  adminName: string;
  students: NormalizedV11Student[];
  duplicateStudentCodes: string[];
  attendance: NormalizedV11Attendance[];
  marks: NormalizedV11Mark[];
  subjects: string[];
  assessmentColumns: Array<{ label: string; maxScore: number; sortOrder: number }>;
  streamSubjects: { N: string[]; S: string[] };
  legacyAuditLogs: Array<{ timestamp: string; studentCode: string; sessionKey: string; fromStatus: string; toStatus: string }>;
  warnings: string[];
}

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value);
  const formulaPrefixes = ['=', '+', '-', '@', '\t', '\r'];
  const escaped = formulaPrefixes.some((p) => str.startsWith(p)) ? `'${str}` : str;
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
}

export function parseV11BackupJson(raw: unknown): ParsedV11Payload {
  const parsed = v11BackupSchema.parse(raw);
  const warnings: string[] = [];

  if (parsed.app && parsed.app.toUpperCase() !== 'HHSMS') {
    warnings.push(`Unexpected app marker "${parsed.app}". Expected "HHSMS".`);
  }

  const seenCodes = new Set<string>();
  const duplicateStudentCodes: string[] = [];
  const students: NormalizedV11Student[] = [];

  for (const s of parsed.st) {
    const code = s.id.trim().toUpperCase();
    if (seenCodes.has(code)) {
      duplicateStudentCodes.push(code);
      continue;
    }
    seenCodes.add(code);

    const grade = Number.isFinite(s.g) && s.g >= 9 && s.g <= 12 ? Math.trunc(s.g) : 9;
    const section = (s.s || 'A').trim().toUpperCase().slice(0, 2) || 'A';
    const stream: 'N' | 'S' | '' = grade >= 11 && (s.sr === 'N' || s.sr === 'S') ? s.sr : '';

    students.push({
      studentCode: code,
      fullName: s.n.trim().replace(/\s+/g, ' '),
      grade,
      section,
      stream,
      gender: s.x === 'F' ? 'F' : 'M',
      dob: /^\d{4}-\d{2}-\d{2}$/.test(s.dob) ? s.dob : null,
      registrationDate: /^\d{4}-\d{2}-\d{2}$/.test(s.rd) ? s.rd : null,
      academicYear: s.ay?.trim() || '2018 EC',
      guardianName: s.pn?.trim() || '',
      guardianPhone: s.p?.trim() || '',
      address: s.ad?.trim() || '',
      emergencyContact: s.em?.trim() || '',
      photoUrl: s.photo?.startsWith('data:image/') || s.photo?.startsWith('https://') ? s.photo : '',
      archived: Boolean(s.arch),
    });
  }

  const attendance: NormalizedV11Attendance[] = [];
  for (const [sessionKey, map] of Object.entries(parsed.att)) {
    const parts = sessionKey.split('|');
    if (parts.length < 3) {
      warnings.push(`Skipped malformed attendance key: ${sessionKey}`);
      continue;
    }
    const [date, rawSession, classCode] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      warnings.push(`Skipped attendance key with invalid date: ${sessionKey}`);
      continue;
    }
    const session: 'AM' | 'PM' = rawSession === 'PM' ? 'PM' : 'AM';
    const classMatch = /^(\d{1,2})([A-Za-z]+)$/.exec(classCode.trim());
    if (!classMatch) {
      warnings.push(`Skipped attendance key with invalid class code: ${sessionKey}`);
      continue;
    }
    const grade = Number(classMatch[1]);
    const section = classMatch[2].toUpperCase();
    for (const [studentId, status] of Object.entries(map)) {
      if (status !== 'P' && status !== 'A' && status !== 'E' && status !== 'L') continue;
      const studentCode = studentId.trim().toUpperCase();
      const timeKey = `${sessionKey}|${studentId}`;
      attendance.push({
        date,
        session,
        grade,
        section,
        studentCode,
        status,
        recordedTime: parsed.tm[timeKey] ?? null,
      });
    }
  }

  const marks: NormalizedV11Mark[] = [];
  for (const [markKey, studentScores] of Object.entries(parsed.mk)) {
    const parts = markKey.split('|');
    if (parts.length < 3) {
      warnings.push(`Skipped malformed marks key: ${markKey}`);
      continue;
    }
    const [rawSem, classCode, ...subjectParts] = parts;
    const semester = rawSem === '2' || rawSem.toLowerCase().includes('2') ? 2 : 1;
    const classMatch = /^(\d{1,2})([A-Za-z]+)$/.exec(classCode.trim());
    if (!classMatch) {
      warnings.push(`Skipped marks key with invalid class code: ${markKey}`);
      continue;
    }
    const grade = Number(classMatch[1]);
    const section = classMatch[2].toUpperCase();
    const subjectName = subjectParts.join('|').trim();
    if (!subjectName) continue;

    for (const [studentId, arr] of Object.entries(studentScores)) {
      const studentCode = studentId.trim().toUpperCase();
      arr.forEach((rawScore, columnIndex) => {
        if (rawScore === '' || rawScore === null || rawScore === undefined) return;
        const num = Number(rawScore);
        if (!Number.isFinite(num) || num < 0) return;
        marks.push({ semester, grade, section, subjectName, studentCode, columnIndex, score: num });
      });
    }
  }

  const subjects = [...new Set(parsed.sj.map((s) => s.trim()).filter(Boolean))];
  const assessmentColumns = parsed.mc
    .map(([label, max], idx) => ({
      label: label.trim(),
      maxScore: Number(max),
      sortOrder: idx + 1,
    }))
    .filter((c) => c.label.length > 0 && Number.isFinite(c.maxScore) && c.maxScore > 0);

  return {
    adminName: parsed.an?.trim() || '',
    students,
    duplicateStudentCodes,
    attendance,
    marks,
    subjects,
    assessmentColumns,
    streamSubjects: {
      N: parsed.sx?.N?.map((s) => s.trim()).filter(Boolean) ?? [],
      S: parsed.sx?.S?.map((s) => s.trim()).filter(Boolean) ?? [],
    },
    legacyAuditLogs: parsed.aud.map((a) => ({
      timestamp: a.t,
      studentCode: a.id.trim().toUpperCase(),
      sessionKey: a.k,
      fromStatus: a.f || '',
      toStatus: a.to,
    })),
    warnings,
  };
}

export function computeStudentMarkTotals(
  scores: Array<{ score: number; maxScore: number }>,
  passThreshold = 50,
): { totalScore: number; totalMax: number; percentage: number; passed: boolean } {
  const totalScore = scores.reduce((acc, s) => acc + (Number.isFinite(s.score) ? s.score : 0), 0);
  const totalMax = scores.reduce((acc, s) => acc + (Number.isFinite(s.maxScore) ? s.maxScore : 0), 0);
  const percentage = totalMax > 0 ? Math.round((totalScore / totalMax) * 1000) / 10 : 0;
  return {
    totalScore: Math.round(totalScore * 100) / 100,
    totalMax: Math.round(totalMax * 100) / 100,
    percentage,
    passed: totalMax > 0 ? percentage >= passThreshold : false,
  };
}
