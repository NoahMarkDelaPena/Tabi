// Pure date logic. No expo imports, so `npm test` runs it under plain node.
import { daysInMonth, monthOf, todayIso } from './money.ts';

export type Every = 'month' | 'week' | 'day';

export type Rule = {
  every: Every;
  /** 1..31 for a month rule. 0 (Sunday) .. 6 for a week rule. Ignored for a day rule. */
  day: number;
  start_date: string;
  last_run: string | null;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** February has 28 or 29 days, so a rule for day 31 must move to the last day. */
export function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function nextDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return todayIso(d);
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The dates this rule owes, from the day after its last run up to today.
 *
 * ponytail: the cap stops a rule that starts years back from making thousands
 * of records in one go. The rest arrives on the next launch, because last_run
 * moves to the last date made. Raise the cap only if someone complains.
 */
export function dueDates(rule: Rule, today: string, cap = 120): string[] {
  const after = rule.last_run ? nextDay(rule.last_run) : rule.start_date;
  const begin = after > rule.start_date ? after : rule.start_date;
  if (begin > today) return [];

  const out: string[] = [];

  if (rule.every === 'month') {
    let [year, month] = begin.split('-').map(Number);
    while (out.length < cap) {
      const iso = `${year}-${pad(month)}-${pad(Math.min(rule.day, lastDayOfMonth(year, month)))}`;
      if (iso > today) break;
      if (iso >= begin) out.push(iso);
      month += 1;
      if (month > 12) { month = 1; year += 1; }
    }
    return out;
  }

  const cursor = new Date(`${begin}T00:00:00`);
  if (rule.every === 'week') {
    while (cursor.getDay() !== rule.day) cursor.setDate(cursor.getDate() + 1);
  }
  const step = rule.every === 'week' ? 7 : 1;
  while (out.length < cap) {
    const iso = todayIso(cursor);
    if (iso > today) break;
    out.push(iso);
    cursor.setDate(cursor.getDate() + step);
  }
  return out;
}

/**
 * The bills that will still land before this month ends, soonest first, one
 * entry per rule. Income is left out on purpose: money that has not arrived
 * is not safe to spend.
 */
export function billsDue<R extends Rule & { kind: string; amount_minor: number }>(
  rules: R[], today: string,
): { rule: R; dates: string[]; total_minor: number }[] {
  const month = monthOf(today);
  const end = `${month}-${pad(daysInMonth(month))}`;
  return rules
    .filter((rule) => rule.kind === 'expense')
    .map((rule) => {
      const dates = dueDates(rule, end).filter((d) => monthOf(d) === month);
      return { rule, dates, total_minor: dates.length * rule.amount_minor };
    })
    .filter((b) => b.dates.length > 0)
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
}

/** "Every month on day 15", for the list. */
export function describeRule(rule: Rule): string {
  if (rule.every === 'day') return 'Every day';
  if (rule.every === 'week') return `Every ${WEEKDAYS[rule.day]}`;
  return `Every month on day ${rule.day}`;
}

/** The next date this rule will make, or null when it has nothing left today. */
export function nextDate(rule: Rule, today = todayIso()): string {
  const soon = dueDates({ ...rule, last_run: today }, nextYear(today), 1);
  return soon[0] ?? '';
}

function nextYear(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${Number(y) + 1}-${m}-${d}`;
}
