// Reading a receipt, from the text an OCR engine gives back.
//
// No expo imports: this is where every bug in the feature will live, so it
// runs under plain node in `npm test` against real receipt text.
//
// ponytail: the total, the date and the shop name. Line items are a research
// project and nobody needs them to log one expense.

import { todayIso } from './money.ts';

export type Receipt = {
  amount_minor: number | null;
  date: string | null;
  merchant: string | null;
};

/** A line that announces the total. Ranked: the later ones win ties. */
const TOTAL_LINE: { re: RegExp; rank: number }[] = [
  { re: /\bgrand\s*total\b/i, rank: 3 },
  { re: /\b(amount|total)\s*due\b/i, rank: 2 },
  { re: /\btotal\b/i, rank: 1 },
];

/**
 * Lines whose numbers are never the total. CASH and CHANGE are the classic
 * trap: a receipt reads TOTAL 845.00 / CASH 1000.00 / CHANGE 155.00, and the
 * largest number on it is the one you handed over.
 */
const NOT_TOTAL = /\b(sub\s*-?\s*total|change|cash|tendered?|vat|tax|exempt|zero[\s-]?rated|vatable|discount|senior|points|balance)\b/i;

/** Money on one line, as minor units, with whether it had centavos. */
export function moneyIn(line: string): { minor: number; exact: boolean }[] {
  const out: { minor: number; exact: boolean }[] = [];
  const re = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:[.,]\d{2})?/g;
  for (const m of line.matchAll(re)) {
    const raw = m[0];
    // A date or a long id is not money.
    const before = line[m.index - 1] ?? '';
    const after = line[m.index + raw.length] ?? '';
    if (/[\/\-:]/.test(before) || /[\/\-:]/.test(after)) continue;

    const cents = /[.,]\d{2}$/.test(raw);
    const digits = raw.replace(/,/g, '');
    const minor = cents
      ? Math.round(Number(digits.slice(0, -3)) * 100) + Number(digits.slice(-2))
      : Math.round(Number(digits) * 100);
    if (!Number.isFinite(minor) || minor <= 0) continue;
    // Without centavos and without a thousands comma it is probably a count,
    // a quantity or a reference number, so only trust it on a TOTAL line.
    out.push({ minor, exact: cents || raw.includes(',') });
  }
  return out;
}

export function findAmount(lines: string[]): number | null {
  let best: { minor: number; rank: number; at: number } | null = null;

  lines.forEach((line, at) => {
    if (NOT_TOTAL.test(line)) return;
    const hit = TOTAL_LINE.find((t) => t.re.test(line));
    if (!hit) return;
    const money = moneyIn(line);
    if (!money.length) return;
    const minor = Math.max(...money.map((m) => m.minor));
    if (!best || hit.rank > best.rank || (hit.rank === best.rank && at > best.at)) {
      best = { minor, rank: hit.rank, at };
    }
  });
  if (best) return (best as { minor: number }).minor;

  // No total line at all. Take the largest properly formatted amount.
  const all = lines
    .filter((l) => !NOT_TOTAL.test(l))
    .flatMap(moneyIn)
    .filter((m) => m.exact);
  return all.length ? Math.max(...all.map((m) => m.minor)) : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function iso(y: number, m: number, d: number, today: string): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const value = `${y}-${pad(m)}-${pad(d)}`;
  // A receipt from the future, or from before phones, is a misread.
  if (value > today || y < 2000) return null;
  return value;
}

export function findDate(lines: string[], today = todayIso()): string | null {
  const text = lines.join('\n');

  const ymd = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (ymd) {
    const got = iso(+ymd[1], +ymd[2], +ymd[3], today);
    if (got) return got;
  }

  const named = text.match(
    new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'i'),
  );
  if (named) {
    const got = iso(+named[3], MONTHS.indexOf(named[1].toLowerCase().slice(0, 3)) + 1, +named[2], today);
    if (got) return got;
  }

  // Slashes are ambiguous. Month first is the common order on receipts here,
  // but a first number above 12 can only be a day.
  for (const m of text.matchAll(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g)) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    const got = a > 12 ? iso(y, b, a, today) : iso(y, a, b, today);
    if (got) return got;
  }
  return null;
}

/** Headers that are on the receipt but are not the name of the shop. */
const NOT_A_NAME = /^\s*(official\s*)?(receipt|invoice|sales?\s*invoice|tax\s*invoice|order|customer\s*copy|welcome|thank\s*you)\b/i;

export function findMerchant(lines: string[]): string | null {
  for (const line of lines.slice(0, 6)) {
    const text = line.trim();
    if (text.length < 3 || NOT_A_NAME.test(text)) continue;
    // A name has letters, and is not mostly digits or punctuation.
    const letters = (text.match(/[a-z]/gi) ?? []).length;
    if (letters < 3 || letters < text.length / 2) continue;
    return text.replace(/\s+/g, ' ');
  }
  return null;
}

/** Everything an OCR pass can give you. You still confirm it. */
export function parseReceipt(text: string | string[], today = todayIso()): Receipt {
  const lines = (Array.isArray(text) ? text : text.split('\n'))
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    amount_minor: findAmount(lines),
    date: findDate(lines, today),
    merchant: findMerchant(lines),
  };
}
