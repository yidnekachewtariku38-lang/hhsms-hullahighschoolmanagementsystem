import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isEthLeapYear,
  daysInEthMonth,
  gregorianIsoToEthiopian,
  ethiopianToGregorianIso,
  getEthHoliday,
  formatEthDate,
  shiftIsoDays,
} from './ethiopianCalendar.ts';

describe('Ethiopian Calendar Engine (HHSMS v11)', () => {
  it('detects Ethiopian leap years accurately (year % 4 === 3)', () => {
    assert.equal(isEthLeapYear(2015), true);
    assert.equal(isEthLeapYear(2016), false);
    assert.equal(isEthLeapYear(2019), true);
    assert.equal(daysInEthMonth(2015, 13), 6);
    assert.equal(daysInEthMonth(2016, 13), 5);
    assert.equal(daysInEthMonth(2018, 1), 30);
  });

  it('converts known Gregorian <-> Ethiopian dates round-trip', () => {
    // 2024-09-11 is Meskerem 1, 2017 EC (Enkutatash)
    const eth = gregorianIsoToEthiopian('2024-09-11');
    assert.deepEqual(eth, { y: 2017, m: 1, d: 1 });
    assert.equal(ethiopianToGregorianIso(2017, 1, 1), '2024-09-11');

    // 2025-09-11 is Meskerem 1, 2018 EC
    const eth2018 = gregorianIsoToEthiopian('2025-09-11');
    assert.deepEqual(eth2018, { y: 2018, m: 1, d: 1 });
    assert.equal(ethiopianToGregorianIso(2018, 1, 1), '2025-09-11');
  });

  it('detects Ethiopian public holidays', () => {
    const enk = getEthHoliday('2025-09-11');
    assert.ok(enk);
    assert.equal(enk.am, 'እንቁጣጣሽ');

    const meskel = getEthHoliday('2025-09-27');
    assert.ok(meskel);
    assert.equal(meskel.am, 'መስቀል');

    assert.equal(getEthHoliday('2025-09-15'), null);
  });

  it('formats dates in English and Amharic and shifts ISO days', () => {
    assert.equal(formatEthDate('2025-09-11', 'en'), 'Meskerem 1, 2018');
    assert.equal(formatEthDate('2025-09-11', 'am'), 'መስከረም 1, 2018');
    assert.equal(shiftIsoDays('2025-09-11', 16), '2025-09-27');
  });

  it('rejects invalid Pagume day in non-leap year', () => {
    assert.throws(() => ethiopianToGregorianIso(2018, 13, 6), RangeError);
  });
});
