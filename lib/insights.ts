import type { SQLiteDatabase } from 'expo-sqlite';
import {
  accountBalances, getMeta, listBudgets, listGoals, listRules, monthTotals,
  spendByCategory, totalSetAside,
} from './db.ts';
import {
  changePct, daysInMonth, daysSince, formatDate, formatMoney, monthOf, shiftMonth,
} from './money.ts';
import { billsDue } from './recurring.ts';

export type Insight = {
  id: string;
  tone: 'warn' | 'good' | 'info';
  icon: string;
  text: string;
  /** The screen that shows where the number came from. */
  href: string;
};

/**
 * What the records say, in sentences. Every line is a sum over rows you
 * wrote, compared with another sum. No forecast and no model, so no line can
 * state a number that is not in the records.
 */
export function insights(db: SQLiteDatabase, today: string): Insight[] {
  const out: Insight[] = [];
  const symbol = getMeta(db, 'currency', '₱');
  const money = (minor: number) => formatMoney(minor, symbol);
  const month = monthOf(today);
  const day = Number(today.slice(-2));
  const daysLeft = daysInMonth(month) - day + 1;

  // --- are the records up to date? The rest depends on it.
  const logged = db.getFirstSync<{ first: string | null; last: string | null }>(
    `SELECT MIN(date) AS first, MAX(date) AS last FROM txns
     WHERE deleted = 0 AND date <= ? AND id NOT LIKE 'rec:%'`,
    [today],
  );
  if (!logged?.first || !logged.last) return [];
  if (daysSince(logged.last, today) >= 3) {
    out.push({
      id: 'quiet', tone: 'warn', icon: 'pencil', href: '/txn',
      text: `Nothing written down since ${formatDate(logged.last)}.`,
    });
  }

  // --- the bills to come, against the money that is there
  const rules = listRules(db);
  const due = billsDue(rules, today).reduce((n, b) => n + b.total_minor, 0);
  const cash = accountBalances(db).reduce((n, a) => n + a.balance_minor, 0);
  const free = cash - totalSetAside(db);
  if (due > 0 && due > free) {
    out.push({
      id: 'bills', tone: 'warn', icon: 'receipt', href: '/rule',
      text: `Bills to come are ${money(due)}. You have ${money(free)} free.`,
    });
  }

  // --- budgets that are gone, or going early
  const over = new Set<string>();
  for (const b of listBudgets(db, month, getMeta(db, 'rollover', '0') === '1')) {
    if (b.amount_minor <= 0) continue;
    const used = b.spent_minor / b.amount_minor;
    if (used > 1) {
      over.add(b.category_id);
      out.push({
        id: `over:${b.category_id}`, tone: 'warn', icon: b.icon, href: '/budgets',
        text: `${b.name} is ${money(b.spent_minor - b.amount_minor)} over its budget.`,
      });
    } else if (used >= 0.8 && day / daysInMonth(month) < 0.8) {
      out.push({
        id: `near:${b.category_id}`, tone: 'warn', icon: b.icon, href: '/budgets',
        text: `${b.name} has used ${Math.floor(used * 100)}% of its budget, with ${daysLeft} days to go.`,
      });
    }
  }

  // Only months you logged from the start. Half a month is a low bar, and
  // everything after it would look like overspending.
  const whole = [1, 2, 3]
    .map((n) => shiftMonth(month, -n))
    .filter((m) => logged.first! <= `${m}-07`);
  const now = spendByCategory(db, { from: `${month}-01`, to: today });
  const spent = now.reduce((n, r) => n + r.total_minor, 0);

  // --- categories already past what a whole month usually costs
  if (whole.length >= 2) {
    const past = spendByCategory(db, {
      from: `${whole[whole.length - 1]}-01`, to: `${whole[0]}-31`,
    });
    const usual = new Map(past.map((r) => [r.category_id, r.total_minor / whole.length]));
    const usualMonth = past.reduce((n, r) => n + r.total_minor, 0) / whole.length;
    now
      .map((r) => ({ ...r, usual: Math.round(usual.get(r.category_id) ?? 0) }))
      // Both tests: a quarter more, and enough money to matter.
      .filter((r) => r.category_id && !over.has(r.category_id) && r.usual > 0
        && r.total_minor > r.usual * 1.25 && r.total_minor - r.usual > usualMonth * 0.05)
      .sort((a, b) => (b.total_minor - b.usual) - (a.total_minor - a.usual))
      .slice(0, 2)
      .forEach((r) => out.push({
        id: `drift:${r.category_id}`, tone: 'warn', icon: r.icon ?? 'pricetag',
        href: `/txns?category=${r.category_id}&period=${month}`,
        text: `${r.name} is ${money(r.total_minor)} so far. A whole month is usually ${money(r.usual)}.`,
      }));
  }

  // --- this month against last month, up to the same day
  if (whole.includes(shiftMonth(month, -1)) && day >= 5) {
    const last = shiftMonth(month, -1);
    const before = spendByCategory(db, { from: `${last}-01`, to: `${last}-${today.slice(-2)}` })
      .reduce((n, r) => n + r.total_minor, 0);
    const change = changePct(spent, before);
    if (change !== null && Math.abs(change) >= 10) {
      out.push({
        id: 'pace', tone: change < 0 ? 'good' : 'info',
        icon: change < 0 ? 'trending-down' : 'trending-up', href: '/report',
        text: `You spent ${money(spent)} so far, ${Math.abs(change)}% ${change < 0 ? 'less' : 'more'} than by this day last month.`,
      });
    }
  }

  // --- what a goal needs from each month until its date
  for (const g of listGoals(db)) {
    const rest = g.target_minor - g.saved_minor;
    if (!g.due || rest <= 0) continue;
    const [y, m] = g.due.split('-').map(Number);
    const [ty, tm] = today.split('-').map(Number);
    const months = (y - ty) * 12 + (m - tm);
    // Up to a whole peso, so the last month never comes out short.
    const each = Math.ceil(rest / months / 100) * 100;
    out.push({
      id: `goal:${g.id}`, icon: 'flag', href: '/goals',
      tone: g.due < today ? 'warn' : 'info',
      text: g.due < today ? `${g.name} passed its date with ${money(rest)} to go.`
        : months < 2 ? `${g.name} needs ${money(rest)} more by ${formatDate(g.due)}.`
          : `${money(each)} a month gets you ${g.name} by ${formatDate(g.due)}.`,
    });
  }

  // --- what repeats, whether or not you think about it
  // From the first of the month, as if nothing had been written yet.
  const repeating = billsDue(
    rules.map((r) => ({
      ...r, last_run: null,
      start_date: r.start_date > `${month}-01` ? r.start_date : `${month}-01`,
    })), today,
  ).reduce((n, b) => n + b.total_minor, 0);
  const { income } = monthTotals(db, month);
  if (repeating > 0 && income > 0) {
    out.push({
      id: 'repeating', tone: 'info', icon: 'repeat', href: '/rule',
      text: `Repeating bills take ${money(repeating)} this month, ${Math.round((repeating / income) * 100)}% of what came in.`,
    });
  }

  // Warnings first. The sort is stable, so each group keeps the order above.
  return out.sort((a, b) => Number(b.tone === 'warn') - Number(a.tone === 'warn'));
}
