// Ethiopian <-> Gregorian calendar conversion ported from HHSMS v11
// Canonical database storage is ISO Gregorian YYYY-MM-DD.

export interface EthiopianDate {
  y: number;
  m: number; // 1..13
  d: number; // 1..30 (Pagume: 1..5 or 1..6 in leap year)
}

export const ETH_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜን',
] as const;

export const ETH_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miyazya',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
] as const;

export const WEEKDAYS_AM = ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'] as const;
export const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export interface EthHoliday {
  m: number;
  d: number;
  am: string;
  en: string;
}

export const ETH_HOLIDAYS: EthHoliday[] = [
  { m: 1, d: 1, am: 'እንቁጣጣሽ', en: 'Enkutatash (Ethiopian New Year)' },
  { m: 1, d: 17, am: 'መስቀል', en: 'Meskel' },
  { m: 6, d: 23, am: 'የአድዋ ድል በዓል', en: 'Adwa Victory Day' },
  { m: 8, d: 23, am: 'የሠራተኞች ቀን', en: 'Labour Day' },
  { m: 8, d: 27, am: 'የአርበኞች ቀን', en: "Patriots' Day" },
  { m: 9, d: 20, am: 'ደርግ የወደቀበት ቀን', en: 'Downfall of the Derg' },
];

const ETH_EPOCH = 1723856;

export function isEthLeapYear(ethYear: number): boolean {
  return ((ethYear % 4) + 4) % 4 === 3;
}

export function daysInEthMonth(ethYear: number, ethMonth: number): number {
  if (ethMonth < 1 || ethMonth > 13) {
    throw new RangeError(`Invalid Ethiopian month: ${ethMonth}`);
  }
  if (ethMonth <= 12) return 30;
  return isEthLeapYear(ethYear) ? 6 : 5;
}

export function ethToJdn(y: number, m: number, d: number): number {
  return ETH_EPOCH + 365 * y + Math.floor(y / 4) + 30 * (m - 1) + d - 1;
}

export function gregorianToJdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045
  );
}

export function jdnToGregorian(jdn: number): { y: number; m: number; d: number } {
  const f = jdn + 1401 + Math.floor((Math.floor((4 * jdn + 274277) / 146097) * 3) / 4) - 38;
  const e = 4 * f + 3;
  const g = Math.floor((e % 1461) / 4);
  const h = 5 * g + 2;
  const d = Math.floor((h % 153) / 5) + 1;
  const m = ((Math.floor(h / 153) + 2) % 12) + 1;
  const y = Math.floor(e / 1461) - 4716 + Math.floor((14 - m) / 12);
  return { y, m, d };
}

export function jdnToEthiopian(jdn: number): EthiopianDate {
  const r = (jdn - ETH_EPOCH) % 1461;
  const rr = r < 0 ? r + 1461 : r;
  const n = (rr % 365) + 365 * Math.floor(rr / 1460);
  const y = 4 * Math.floor((jdn - ETH_EPOCH) / 1461) + Math.floor(rr / 365) - Math.floor(rr / 1460);
  const m = Math.floor(n / 30) + 1;
  const d = (n % 30) + 1;
  return { y, m, d };
}

export function gregorianIsoToEthiopian(isoDate: string): EthiopianDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date string: ${isoDate}`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const jdn = gregorianToJdn(y, m, d);
  return jdnToEthiopian(jdn);
}

export function ethiopianToGregorianIso(y: number, m: number, d: number): string {
  const maxD = daysInEthMonth(y, m);
  if (d < 1 || d > maxD) {
    throw new RangeError(`Invalid Ethiopian day ${d} for ${y}-${m} (max ${maxD})`);
  }
  const jdn = ethToJdn(y, m, d);
  const g = jdnToGregorian(jdn);
  return `${String(g.y).padStart(4, '0')}-${String(g.m).padStart(2, '0')}-${String(g.d).padStart(2, '0')}`;
}

export function formatEthDate(isoDate: string | null | undefined, lang: 'en' | 'am' = 'en', includeYear = true): string {
  if (!isoDate) return '—';
  try {
    const { y, m, d } = gregorianIsoToEthiopian(isoDate);
    const mName = lang === 'am' ? ETH_MONTHS_AM[m - 1] : ETH_MONTHS_EN[m - 1];
    return includeYear ? `${mName} ${d}, ${y}` : `${mName} ${d}`;
  } catch {
    return isoDate;
  }
}

export function formatDualDate(
  isoDate: string | null | undefined,
  lang: 'en' | 'am' = 'en',
  mode: 'eth' | 'gc' = 'eth',
): string {
  if (!isoDate) return '—';
  const cleanIso = isoDate.slice(0, 10);
  if (mode === 'gc') return cleanIso;
  return formatEthDate(cleanIso, lang, true);
}

export function formatEthShort(isoDate: string): string {
  try {
    const { y, m, d } = gregorianIsoToEthiopian(isoDate);
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  } catch {
    return isoDate;
  }
}

export function getEthHoliday(isoDate: string): EthHoliday | null {
  try {
    const { m, d } = gregorianIsoToEthiopian(isoDate);
    return ETH_HOLIDAYS.find((h) => h.m === m && h.d === d) ?? null;
  } catch {
    return null;
  }
}

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function currentAcademicYearEC(isoDate = todayIso()): string {
  const { y, m } = gregorianIsoToEthiopian(isoDate);
  // Ethiopian school year runs Meskerem (month 1) through Sene (month 10)
  return m >= 1 ? `${y} EC` : `${y - 1} EC`;
}

export function shiftIsoDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}
