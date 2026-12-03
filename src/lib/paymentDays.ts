// Payment scheduling: payment runs are on Tuesdays and Thursdays, and an
// approver may pick any other working day (Mon–Fri) instead. Dates are
// calendar days as YYYY-MM-DD strings, so the same helpers work on the
// server and in the browser. Simplification: "working day" means Mon–Fri —
// public holidays aren't modelled.

const PAYMENT_RUN_WEEKDAYS = [2, 4]; // Tuesday, Thursday (Date#getUTCDay)
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const isIsoDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export function isWorkingDay(iso: string): boolean {
  const d = weekday(iso);
  return d >= 1 && d <= 5;
}

// The next `count` payment runs strictly after `todayIso` — a run on the
// day itself is usually too late to make.
export function nextPaymentRuns(todayIso: string, count: number): string[] {
  const runs: string[] = [];
  for (let day = addDays(todayIso, 1); runs.length < count; day = addDays(day, 1)) {
    if (PAYMENT_RUN_WEEKDAYS.includes(weekday(day))) runs.push(day);
  }
  return runs;
}

// "Tue 08/12/2026", or "Tue 08/12" without the year.
export function formatPayDay(iso: string | null | undefined, withYear = true): string {
  if (!iso || !isIsoDay(iso.slice(0, 10))) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${WEEKDAY_NAMES[weekday(iso.slice(0, 10))]} ${d}/${m}${withYear ? `/${y}` : ''}`;
}

// Server-side check of an approver's payment date; null when it's fine. The
// server doesn't know the approver's time zone, so "not in the past" allows
// for any zone (UTC−12 … UTC+14).
export function payOnError(value: unknown, now = new Date()): string | null {
  if (typeof value !== 'string' || !isIsoDay(value)) return 'Choose the payment date';
  if (!isWorkingDay(value)) return 'The payment date must be a working day (Mon–Fri)';
  if (value < new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10)) {
    return 'The payment date can’t be in the past';
  }
  if (value > addDays(now.toISOString().slice(0, 10), 366)) return 'The payment date is more than a year away';
  return null;
}
