// Payment scheduling: payment runs are on Tuesdays and Fridays, and an
// approver may pick any other working day instead. A working day is Mon–Fri
// and not a public holiday in Ukraine or the United States (the two
// countries payments go out from). Dates are calendar days as YYYY-MM-DD
// strings, so the same helpers work on the server and in the browser.
//
// Simplifications, disclosed: the holiday lists are the statutory ones
// computed by rule (no one-off government decrees); Ukrainian holidays
// follow the 2023 calendar reform (Christmas on 25 Dec etc.) and are not
// moved off weekends; US holidays follow the Federal Reserve schedule
// (a Sunday holiday is observed on Monday, a Saturday one is not moved).

const PAYMENT_RUN_WEEKDAYS = [2, 5]; // Tuesday, Friday (Date#getUTCDay)
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`; // m: 1–12
const isIsoDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
export const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

// The n-th (1-based) given weekday of a month, or the last one with n = -1.
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = weekdayOf(isoOf(year, month, 1));
    return isoOf(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = weekdayOf(isoOf(year, month, lastDay));
  return isoOf(year, month, lastDay - ((last - weekday + 7) % 7));
}

// Orthodox Easter (Meeus' Julian algorithm), as a Gregorian date — valid 1900–2099.
function orthodoxEaster(year: number): string {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return addDays(isoOf(year, month, day), 13);
}

const holidayCache = new Map<number, Map<string, string>>();

// Public holidays in a year: ISO date → name, e.g. "UA: Independence Day".
export function publicHolidays(year: number): Map<string, string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const days = new Map<string, string>();
  const add = (iso: string, name: string) => days.set(iso, days.has(iso) ? `${days.get(iso)} / ${name}` : name);

  const easter = orthodoxEaster(year);
  add(isoOf(year, 1, 1), 'UA: New Year');
  add(isoOf(year, 3, 8), 'UA: International Women’s Day');
  add(easter, 'UA: Easter');
  add(addDays(easter, 49), 'UA: Trinity');
  add(isoOf(year, 5, 1), 'UA: Labour Day');
  add(isoOf(year, 5, 8), 'UA: Day of Remembrance and Victory');
  add(isoOf(year, 6, 28), 'UA: Constitution Day');
  add(isoOf(year, 7, 15), 'UA: Statehood Day');
  add(isoOf(year, 8, 24), 'UA: Independence Day');
  add(isoOf(year, 10, 1), 'UA: Defenders Day');
  add(isoOf(year, 12, 25), 'UA: Christmas');

  const fixedUs = (month: number, day: number, name: string) => {
    const iso = isoOf(year, month, day);
    add(weekdayOf(iso) === 0 ? addDays(iso, 1) : iso, `US: ${name}`); // Sunday → observed Monday
  };
  fixedUs(1, 1, 'New Year’s Day');
  add(nthWeekday(year, 1, 1, 3), 'US: Martin Luther King Jr. Day');
  add(nthWeekday(year, 2, 1, 3), 'US: Presidents’ Day');
  add(nthWeekday(year, 5, 1, -1), 'US: Memorial Day');
  fixedUs(6, 19, 'Juneteenth');
  fixedUs(7, 4, 'Independence Day');
  add(nthWeekday(year, 9, 1, 1), 'US: Labor Day');
  add(nthWeekday(year, 10, 1, 2), 'US: Columbus Day');
  fixedUs(11, 11, 'Veterans Day');
  add(nthWeekday(year, 11, 4, 4), 'US: Thanksgiving');
  fixedUs(12, 25, 'Christmas Day');

  holidayCache.set(year, days);
  return days;
}

export function holidayName(iso: string): string | null {
  return publicHolidays(Number(iso.slice(0, 4))).get(iso) ?? null;
}

export function isWeekend(iso: string): boolean {
  const d = weekdayOf(iso);
  return d === 0 || d === 6;
}

export function isWorkingDay(iso: string): boolean {
  return !isWeekend(iso) && !holidayName(iso);
}

// The next payment run (a Tuesday or Friday that is a working day) strictly
// after `todayIso` — a run on the day itself is usually too late to make.
export function nextPaymentRun(todayIso: string): string {
  let day = addDays(todayIso, 1);
  while (!(PAYMENT_RUN_WEEKDAYS.includes(weekdayOf(day)) && isWorkingDay(day))) day = addDays(day, 1);
  return day;
}

// "Tue 08/12/2026", or "Tue 08/12" without the year.
export function formatPayDay(iso: string | null | undefined, withYear = true): string {
  if (!iso || !isIsoDay(iso.slice(0, 10))) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${WEEKDAY_NAMES[weekdayOf(iso.slice(0, 10))]} ${d}/${m}${withYear ? `/${y}` : ''}`;
}

// Server-side check of an approver's payment date; null when it's fine. The
// server doesn't know the approver's time zone, so "not in the past" allows
// for any zone (UTC−12 … UTC+14).
export function payOnError(value: unknown, now = new Date()): string | null {
  if (typeof value !== 'string' || !isIsoDay(value)) return 'Choose the payment date';
  if (isWeekend(value)) return 'The payment date must be a working day (Mon–Fri)';
  const holiday = holidayName(value);
  if (holiday) return `The payment date is a public holiday (${holiday})`;
  if (value < new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10)) {
    return 'The payment date can’t be in the past';
  }
  if (value > addDays(now.toISOString().slice(0, 10), 366)) return 'The payment date is more than a year away';
  return null;
}
