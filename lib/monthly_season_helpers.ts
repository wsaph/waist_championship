export const DEFAULT_MONTHLY_STEP_TARGET = 300000;
export const LEGACY_DEFAULT_SEASON_NAME = 'SEASON 1: ขุนศึกเพาะกาย & สลัดพุงมังกร';

export interface MonthlyRankingEntry {
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  stepCount: number;
  progressPct: number;
  reachedTarget: boolean;
}

export interface MonthlySeasonHistoryItem {
  id: number;
  name: string;
  monthKey: string;
  endDate: string;
  stepTarget: number;
  isActive: boolean;
  totalSteps: number;
  participantCount: number;
  finisherCount: number;
  topRankings: MonthlyRankingEntry[];
}

export interface AllTimeStepLeader {
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  totalSteps: number;
  bestMonthSteps: number;
  monthsCompleted: number;
  activeMonths: number;
}

const BANGKOK_OFFSET_MS = 7 * 3600 * 1000;

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

const THAI_MONTH_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

/**
 * Returns `YYYY-MM` in Asia/Bangkok (UTC+7), flipping at 00:00:00 Bangkok time on the 1st of each month.
 */
export function getBangkokMonthKey(nowMs: number = Date.now()): string {
  const bkk = new Date(nowMs + BANGKOK_OFFSET_MS);
  return bkk.toISOString().slice(0, 7);
}

/**
 * Returns `YYYY-MM-DD` in Asia/Bangkok (UTC+7).
 */
export function getBangkokIsoDate(nowMs: number = Date.now()): string {
  const bkk = new Date(nowMs + BANGKOK_OFFSET_MS);
  return bkk.toISOString().slice(0, 10);
}

/**
 * Parses a strict `YYYY-MM` key into `{ year, month }` (1-based month), or `null` if invalid.
 */
export function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec((monthKey || '').trim());
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) };
}

/**
 * Returns the last calendar date (`YYYY-MM-DD`) of a `YYYY-MM` month (handles 28/29/30/31 days & leap years).
 */
export function getMonthEndDate(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return '';
  const lastDay = new Date(Date.UTC(parsed.year, parsed.month, 0)).getUTCDate();
  const mm = String(parsed.month).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return `${parsed.year}-${mm}-${dd}`;
}

/**
 * Formats `YYYY-MM` into short Thai Buddhist Era label, e.g. `2026-12` -> `ธ.ค. 2569`.
 */
export function formatThaiMonthShort(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey || '';
  return `${THAI_MONTH_SHORT[parsed.month - 1]} ${parsed.year + 543}`;
}

/**
 * Formats `YYYY-MM` into full Thai Buddhist Era label, e.g. `2026-12` -> `ธันวาคม 2569`.
 */
export function formatThaiMonthFull(monthKey: string): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey || '';
  return `${THAI_MONTH_FULL[parsed.month - 1]} ${parsed.year + 543}`;
}

/**
 * Builds the canonical display title for an auto-created monthly Step Challenge season.
 */
export function buildMonthlySeasonName(monthKey: string): string {
  const full = formatThaiMonthFull(monthKey);
  return full ? `Step Challenge ประจำเดือน ${full}` : `Step Challenge (${monthKey})`;
}

/**
 * Returns remaining days in the current Asia/Bangkok month (inclusive of today until the 1st of next month 00:00 BKK).
 */
export function getBangkokMonthCountdown(nowMs: number = Date.now()): {
  monthKey: string;
  thaiShortLabel: string;
  thaiFullLabel: string;
  dayOfMonth: number;
  totalDays: number;
  daysLeft: number;
  nextResetThaiLabel: string;
} {
  const bkk = new Date(nowMs + BANGKOK_OFFSET_MS);
  const year = bkk.getUTCFullYear();
  const month = bkk.getUTCMonth() + 1;
  const dayOfMonth = bkk.getUTCDate();
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const daysLeft = Math.max(0, totalDays - dayOfMonth);

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthKey = `${nextYear}-${String(nextMonth).padStart(2, '0')}`;

  return {
    monthKey,
    thaiShortLabel: formatThaiMonthShort(monthKey),
    thaiFullLabel: formatThaiMonthFull(monthKey),
    dayOfMonth,
    totalDays,
    daysLeft,
    nextResetThaiLabel: `1 ${formatThaiMonthShort(nextMonthKey)}`,
  };
}
