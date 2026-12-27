// All money is an integer of minor units (centavos). Never a float.

/** "1,234.5" -> 123450. Returns null when the text is not a usable amount. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  if (!/^\d*\.?\d*$/.test(clean) || clean === '' || clean === '.') return null;
  const minor = Math.round(Number(clean) * 100);
  if (!Number.isFinite(minor) || minor <= 0) return null;
  return minor;
}

/** 123450 -> "₱1,234.50" */
export function formatMoney(minor: number, symbol = '₱'): string {
  // U+2212, the real minus. A hyphen is narrower and sits too low.
  const sign = minor < 0 ? '−' : '';
  const body = (Math.abs(minor) / 100)
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${symbol}${body}`;
}

/** 123450 -> "1234.50", for a text input. */
export function toInput(minor: number): string {
  return (minor / 100).toFixed(2);
}

/** "2026-12-01" -> "1 Dec 2026" */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** "2026-12" -> "December 2026" */
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export function formatMonth(month: string): string {
  const [y, m] = month.split('-');
  return `${FULL[Number(m) - 1]} ${y}`;
}

/** Local date as YYYY-MM-DD. Do not use toISOString: that converts to UTC. */
export function todayIso(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** "2026-12" + 1 -> "2027-01" */
export function shiftMonth(month: string, step: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + step;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(total / 12)}-${p((total % 12) + 1)}`;
}

/**
 * The cells of a month, Monday first. A null is a blank before day 1.
 * Used by the calendar.
 */
export function monthGrid(month: string): (string | null)[] {
  const [year, m] = month.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  // getDay() has Sunday at 0. The grid starts on Monday.
  const lead = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(year, m, 0).getDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${pad(m)}-${pad(d)}`);
  return cells;
}

/**
 * Like parseAmount, but zero and below are allowed. An opening balance can be
 * zero, and a credit card you owe on is negative.
 */
export function parseSigned(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  const negative = clean.startsWith('-') || clean.startsWith('−');
  const digits = negative ? clean.slice(1) : clean;
  if (digits === '') return negative ? null : 0;
  if (!/^\d*\.?\d*$/.test(digits) || digits === '.') return null;
  const minor = Math.round(Number(digits) * 100);
  if (!Number.isFinite(minor)) return null;
  return negative ? -minor : minor;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** How many days have passed since a date. Negative if it is in the future. */
export function daysSince(iso: string, today: string): number {
  const a = new Date(`${iso}T00:00:00`).getTime();
  const b = new Date(`${today}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

/** "12% more than last month". Null when there is nothing to compare with. */
export function changePct(now_minor: number, before_minor: number): number | null {
  if (before_minor <= 0) return null;
  return Math.round(((now_minor - before_minor) / before_minor) * 100);
}

/** "Today", "Yesterday", or "Mon 28 Dec 2026". */
export function dayLabel(iso: string, today = todayIso()): string {
  const ago = daysSince(iso, today);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${iso}T00:00:00`).getDay()];
  return `${day} ${formatDate(iso)}`;
}

/**
 * Records, already in date order, cut into days. The total is what came in
 * less what went out. A transfer did neither, so it is listed and not counted.
 */
export function byDay<T extends {
  date: string; kind: string; amount_minor: number; transfer_group: string | null;
}>(rows: T[]): { date: string; total_minor: number; data: T[] }[] {
  const days: { date: string; total_minor: number; data: T[] }[] = [];
  for (const r of rows) {
    let day = days[days.length - 1];
    if (day?.date !== r.date) days.push(day = { date: r.date, total_minor: 0, data: [] });
    day.data.push(r);
    if (!r.transfer_group) day.total_minor += r.kind === 'income' ? r.amount_minor : -r.amount_minor;
  }
  return days;
}

/** How stale a backup gets before Tabi says something. */
export const REMIND_AFTER_DAYS = 30;

/** Whether the file is old enough to nag about, and by how many days. */
export function backupAge(lastExport: string, today = todayIso()): number | null {
  if (!lastExport) return null; // never exported
  return daysSince(lastExport, today);
}

export function reminderBody(lastExport: string, today = todayIso()): string {
  const age = backupAge(lastExport, today);
  if (age === null) return 'You have never exported your records. They exist on this phone only.';
  return `Your last backup is ${age} days old. Your records exist on this phone only.`;
}


/** A span of dates, inclusive at both ends. Everything used to be a month. */
export type Range = { from: string; to: string; label: string };

/** "-31" is safe as an upper bound: no YYYY-MM-DD sorts above it in its month. */
export const monthRange = (month: string): Range =>
  ({ from: `${month}-01`, to: `${month}-31`, label: formatMonth(month) });

export const yearRange = (year: string): Range =>
  ({ from: `${year}-01-01`, to: `${year}-12-31`, label: year });

export const allRange = (): Range =>
  ({ from: '0000-01-01', to: '9999-12-31', label: 'All time' });

export const yearOf = (iso: string) => iso.slice(0, 4);

export function shiftYear(year: string, step: number): string {
  return String(Number(year) + step);
}

export type Allowance = {
  /** Income less everything spent, including bills dated later this month. */
  left_minor: number;
  /** What is left once the repeating bills still to come are paid. */
  free_minor: number;
  /** Today counts: it is not over yet. */
  days_left: number;
  /** What you can spend each remaining day, pay the bills, and break even. */
  per_day_minor: number;
};

/**
 * What is left, spread over the days that are left.
 *
 * This replaced a projection that guessed the rest of the month from the pace
 * so far, and it was wrong twice over. It divided by the days that had passed
 * while counting records dated later in the month, so a credit card bill due
 * on the 16th was being averaged across the first three days. And one lumpy
 * bill wrecks a mean: three days in, that read "you will end the month with
 * −183,768", which is not a number anybody can act on.
 *
 * ponytail: an allowance cannot be absurd. It is arithmetic on what you have,
 * not a forecast of what you might do, and it is the number you actually want
 * — how much is safe to spend today.
 */
export function allowance(
  month: string,
  today: string,
  income_minor: number,
  expense_minor: number,
  due_minor = 0,
): Allowance {
  const total = daysInMonth(month);
  const elapsed = Math.min(Math.max(Number(today.slice(-2)), 1), total);
  const days_left = total - elapsed + 1;
  const left_minor = income_minor - expense_minor;
  const free_minor = left_minor - due_minor;
  return {
    left_minor,
    free_minor,
    days_left,
    // Round down: an allowance that overshoots is not an allowance.
    per_day_minor: free_minor > 0 ? Math.floor(free_minor / days_left) : 0,
  };
}
