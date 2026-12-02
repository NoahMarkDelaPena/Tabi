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
