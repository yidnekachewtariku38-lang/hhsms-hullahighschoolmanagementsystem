import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseV11BackupJson,
  sanitizeCsvCell,
  computeStudentMarkTotals,
  normalizeName,
} from './v11Migration.ts';

describe('HHSMS v11 Migration & Calculations', () => {
  it('parses an HHSMS v11 backup payload and detects duplicate student codes', () => {
    const sample = {
      app: 'HHSMS',
      v: 11,
      an: 'Yidnekachew Tariku',
      st: [
        { id: 'hhs-0001', n: '  Abebe   Tadesse ', g: 11, s: 'a', sr: 'N', x: 'M', dob: '2008-05-01', ay: '2018 EC', pn: 'Tadesse', p: '0916000001' },
        { id: 'HHS-0001', n: 'Duplicate Code Student', g: 11, s: 'A', sr: 'N', x: 'M' },
        { id: 'HHS-0002', n: 'Birtukan Lemma', g: 9, s: 'B', sr: 'S', x: 'F' },
      ],
      att: {
        '2025-10-15|AM|11A': { 'HHS-0001': 'P', 'HHS-0002': 'L' },
      },
      tm: {
        '2025-10-15|AM|11A|HHS-0002': '08:18',
      },
      mk: {
        '1|11A|ፊዚክስ': { 'HHS-0001': [9, 8, '', 17, 44] },
      },
      mc: [
        ['ኩዊዝ', 10],
        ['ቴስት', 10],
        ['አሳይመንት', 10],
        ['መካከለኛ ፈተና', 20],
        ['ማጠቃለያ ፈተና', 50],
      ],
      sj: ['ፊዚክስ', 'ሒሳብ', 'ፊዚክስ'],
      sx: { N: ['ፊዚክስ'], S: ['ታሪክ'] },
      aud: [{ t: '2025-10-15T08:30:00Z', id: 'HHS-0001', k: '2025-10-15|AM|11A', f: 'A', to: 'P' }],
    };

    const parsed = parseV11BackupJson(sample);
    assert.equal(parsed.students.length, 2);
    assert.deepEqual(parsed.duplicateStudentCodes, ['HHS-0001']);
    assert.equal(parsed.students[0].fullName, 'Abebe Tadesse');
    // Grade 9 must clear stream assignment
    assert.equal(parsed.students[1].stream, '');
    assert.equal(parsed.attendance.length, 2);
    assert.equal(parsed.attendance[1].recordedTime, '08:18');
    assert.equal(parsed.marks.length, 4); // empty string skipped
    assert.equal(parsed.subjects.length, 2); // deduplicated
    assert.equal(parsed.assessmentColumns.length, 5);
    assert.equal(parsed.legacyAuditLogs.length, 1);
  });

  it('escapes formula injection prefixes in CSV exports', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeCsvCell('+cmd'), "'+cmd");
    assert.equal(sanitizeCsvCell('Hello, "World"'), '"Hello, ""World"""');
    assert.equal(sanitizeCsvCell('Normal Text'), 'Normal Text');
  });

  it('computes mark totals and pass/fail threshold accurately', () => {
    const pass = computeStudentMarkTotals([
      { score: 9, maxScore: 10 },
      { score: 17, maxScore: 20 },
      { score: 25, maxScore: 50 },
    ]);
    assert.equal(pass.totalScore, 51);
    assert.equal(pass.totalMax, 80);
    assert.equal(pass.percentage, 63.8);
    assert.equal(pass.passed, true);

    const fail = computeStudentMarkTotals([
      { score: 20, maxScore: 50 },
      { score: 20, maxScore: 50 },
    ]);
    assert.equal(fail.percentage, 40);
    assert.equal(fail.passed, false);
  });

  it('normalizes names for duplicate prevention', () => {
    assert.equal(normalizeName('  Abebe   Tadesse '), 'abebe tadesse');
  });
});
