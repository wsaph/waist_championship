const WEEKDAY_SHORT_SET = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

// จันทร์–ศุกร์ เวลา 11:58–13:02 น. (Asia/Bangkok) เพื่อเผื่อ clock skew ±2 นาทีรอบศึกเหรียญเที่ยง 12:00–13:00 น.
const LUNCH_POLL_START_MINUTE = 11 * 60 + 58; // 718
const LUNCH_POLL_END_MINUTE = 13 * 60 + 2; // 782

/**
 * ตรวจสอบเวลาไทย (Asia/Bangkok) ฝั่ง Client/Server ว่าอยู่ในช่วงจันทร์–ศุกร์ 11:58–13:02 น. หรือไม่
 * ปลอดภัยต่อทั้ง Browser และ Node.js (ไม่มี Node built-in imports)
 */
export function isWithinBangkokLunchPollWindow(nowMs = Date.now()): boolean {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Bangkok',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(new Date(nowMs));
    let weekday = '';
    let hour = -1;
    let minute = -1;

    for (const part of parts) {
      if (part.type === 'weekday') weekday = part.value;
      else if (part.type === 'hour') hour = Number(part.value) % 24;
      else if (part.type === 'minute') minute = Number(part.value);
    }

    if (weekday && hour >= 0 && minute >= 0 && !Number.isNaN(hour) && !Number.isNaN(minute)) {
      if (!WEEKDAY_SHORT_SET.has(weekday)) return false;
      const totalMinutes = hour * 60 + minute;
      return totalMinutes >= LUNCH_POLL_START_MINUTE && totalMinutes <= LUNCH_POLL_END_MINUTE;
    }
  } catch {
    // Fallback to fixed UTC+7 offset if Intl timeZone data is unavailable
  }

  const bkk = new Date(nowMs + 7 * 3600 * 1000);
  const day = bkk.getUTCDay();
  if (day < 1 || day > 5) return false;
  const totalMinutes = bkk.getUTCHours() * 60 + bkk.getUTCMinutes();
  return totalMinutes >= LUNCH_POLL_START_MINUTE && totalMinutes <= LUNCH_POLL_END_MINUTE;
}

/**
 * สร้างค่า Weak ETag ตามรูปแบบ RFC 9110 (`W/"<hash>"`)
 */
export function formatWeakEtag(hashDigest: string): string {
  return `W/"${hashDigest}"`;
}

function normalizeEtagToken(token: string): string {
  const trimmed = token.trim();
  const withoutWeak = trimmed.startsWith('W/') || trimmed.startsWith('w/')
    ? trimmed.slice(2).trim()
    : trimmed;
  return withoutWeak;
}

/**
 * ตรวจสอบ Header `If-None-Match` (รองรับ comma-separated list, wildcard `*`, และ Weak prefix `W/`)
 */
export function matchesIfNoneMatch(
  ifNoneMatchHeader: string | null | undefined,
  currentEtag: string
): boolean {
  if (!ifNoneMatchHeader || !currentEtag) return false;
  const trimmedHeader = ifNoneMatchHeader.trim();
  if (!trimmedHeader) return false;
  if (trimmedHeader === '*') return true;

  const target = normalizeEtagToken(currentEtag);
  return trimmedHeader
    .split(',')
    .some((candidate) => normalizeEtagToken(candidate) === target);
}
