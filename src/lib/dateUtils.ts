const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 端末のローカル時刻から YYYY-MM-DD を返す。
 */
export function getLocalCalendarDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 指定された IANA タイムゾーン（例: Asia/Tokyo, America/New_York, UTC）における
 * カレンダー日付（YYYY-MM-DD）を返す。
 */
export function formatCalendarDateInTimeZone(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to UTC when timezone is invalid
  }
  return date.toISOString().slice(0, 10);
}

/**
 * YYYY-MM-DD 形式の日付を deltaDays 日だけシフトした YYYY-MM-DD を返す（UTC 基準）。
 * 無効な日付文字列の場合は入力をそのまま返す。
 */
export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  if (!ISO_DATE_RE.test(dateStr)) return dateStr;
  const [y, m, day] = dateStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCFullYear() !== y ||
    d.getUTCMonth() !== m - 1 ||
    d.getUTCDate() !== day
  ) {
    return dateStr;
  }
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * 2つの YYYY-MM-DD 日付の差分（laterIso - earlierIso の日数、下限 0）を返す。
 */
export function diffIsoDays(earlierIso: string, laterIso: string): number {
  if (!ISO_DATE_RE.test(earlierIso) || !ISO_DATE_RE.test(laterIso)) return 0;
  const [y1, m1, d1] = earlierIso.split('-').map(Number);
  const [y2, m2, d2] = laterIso.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((b - a) / (24 * 60 * 60 * 1000)));
}
