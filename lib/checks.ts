// The one runnable check. No test framework: `npm test` runs this with node.
import assert from 'node:assert/strict';
import { parseAmount, formatMoney, shiftMonth, todayIso, monthOf, formatDate } from './money.ts';
import { parseBackup, pickNewer, toCsv, buildBackup, countRows, backupFilename } from './backup.ts';

// --- money ------------------------------------------------------------------
assert.equal(parseAmount('12'), 1200);
assert.equal(parseAmount('12.5'), 1250);
assert.equal(parseAmount('1,234.56'), 123456);
assert.equal(parseAmount('0.1'), 10);
assert.equal(parseAmount('19.99'), 1999, 'no float drift');
assert.equal(parseAmount(''), null);
assert.equal(parseAmount('0'), null, 'zero is not an amount');
assert.equal(parseAmount('-5'), null, 'the kind decides the sign, not a minus');
assert.equal(parseAmount('abc'), null);
assert.equal(parseAmount('1.2.3'), null);

assert.equal(formatMoney(123456), '₱1,234.56');
assert.equal(formatMoney(0), '₱0.00');
assert.equal(formatMoney(-50), '−₱0.50', 'a real minus, not a hyphen');
assert.equal(formatMoney(100000000), '₱1,000,000.00');

assert.equal(shiftMonth('2026-12', 1), '2027-01');
assert.equal(shiftMonth('2026-01', -1), '2025-12');
assert.equal(shiftMonth('2026-06', 0), '2026-06');
assert.equal(monthOf('2026-12-01'), '2026-12');
assert.equal(formatDate('2026-12-01'), '1 Dec 2026');
// Local date, not UTC: a late-evening entry must not jump to the next day.
assert.equal(todayIso(new Date(2026, 11, 1, 23, 30)), '2026-12-01');

// --- backup -----------------------------------------------------------------
const rows = {
  accounts: [{ id: 'a1', name: 'Cash', type: 'cash', opening_minor: 0, updated_at: 10, deleted: 0 }],
  categories: [{ id: 'c1', name: 'Food', icon: 'fast-food', kind: 'expense', updated_at: 10, deleted: 0 }],
  txns: [{ id: 't1', account_id: 'a1', category_id: 'c1', amount_minor: 2500, kind: 'expense', date: '2026-12-01', note: 'lunch', updated_at: 10, deleted: 0 }],
  budgets: [],
  recurring: [],
  people: [],
  utang: [],
  goals: [],
  tags: [],
  txn_tags: [],
};
const file = JSON.stringify(buildBackup(rows));
const parsed = parseBackup(file);
if (!parsed.ok) throw new Error(`a file we wrote must read back: ${parsed.error}`);
assert.equal(countRows(parsed.backup), 3);
assert.match(backupFilename(new Date(2026, 11, 1)), /^tabi-2026-12-01\.json$/);

assert.equal(parseBackup('not json').ok, false);
assert.equal(parseBackup('{"app":"other","schema":1,"data":{}}').ok, false);
assert.equal(parseBackup('{"app":"tabi","schema":99,"data":{}}').ok, false, 'refuse a newer file');
assert.equal(parseBackup('{"app":"tabi","schema":1,"data":{"txns":[{"id":"x"}]}}').ok, false, 'row needs updated_at');
const partial = parseBackup('{"app":"tabi","schema":1,"data":{}}');
if (!partial.ok) throw new Error('a file with no tables must still parse');
assert.equal(partial.backup.data.txns.length, 0, 'missing tables become empty');

// Newest wins. This makes a repeated import safe.
assert.equal(pickNewer({ updated_at: 5 }, { updated_at: 9 }).updated_at, 9);
assert.equal(pickNewer({ updated_at: 9 }, { updated_at: 5 }).updated_at, 9);
assert.equal(pickNewer(undefined, { updated_at: 1 }).updated_at, 1);

// --- csv --------------------------------------------------------------------
const csv = toCsv([{ date: '2026-12-01', kind: 'expense', amount_minor: 2500, category_name: 'Food', account_name: 'Cash', note: 'rice, egg' }]);
assert.equal(csv.split('\n')[1], '2026-12-01,expense,Food,Cash,25.00,"rice, egg"');
assert.equal(toCsv([{ date: '2026-12-01', kind: 'expense', amount_minor: 100, note: 'say "hi"' }]).split('\n')[1],
  '2026-12-01,expense,,,1.00,"say ""hi"""');

// --- the real SQL -----------------------------------------------------------
// node:sqlite runs the same statements the phone runs, so a broken migration
// or a broken upsert fails here and not on the first launch.
import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  budgetId, listBudgets, listTxns, migrate, monthTotals, readAll, saveTxn,
  setBudget, softDelete, upsertAll, uuid,
} from './db.ts';

function makeDb(): SQLiteDatabase {
  const raw = new DatabaseSync(':memory:');
  return {
    execSync: (sql: string) => raw.exec(sql),
    runSync: (sql: string, params: any[] = []) => raw.prepare(sql).run(...params),
    getAllSync: (sql: string, params: any[] = []) => raw.prepare(sql).all(...params),
    getFirstSync: (sql: string, params: any[] = []) => raw.prepare(sql).get(...params) ?? null,
    withTransactionSync: (fn: () => void) => {
      raw.exec('BEGIN');
      try { fn(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  } as unknown as SQLiteDatabase;
}

const db = makeDb();
migrate(db);
migrate(db); // a second run must change nothing

const accounts = db.getAllSync<{ id: string }>('SELECT id FROM accounts');
const cats = db.getAllSync<{ id: string; name: string }>(`SELECT id, name FROM categories WHERE kind = 'expense'`);
assert.equal(accounts.length, 1, 'migrate must not seed twice');
assert.equal(cats.length, 8);
const acc = accounts[0].id;
const food = cats.find((c) => c.name === 'Food')!.id;

// A write, then an edit of the same record.
const t1 = uuid();
saveTxn(db, { id: t1, account_id: acc, category_id: food, amount_minor: 2500, kind: 'expense', date: '2026-12-02', note: 'lunch' });
saveTxn(db, { id: t1, account_id: acc, category_id: food, amount_minor: 3000, kind: 'expense', date: '2026-12-02', note: 'lunch + drink' });
assert.equal(listTxns(db, {}).length, 1, 'an edit must not make a second row');
assert.equal(listTxns(db, {})[0].amount_minor, 3000);
assert.equal(listTxns(db, {})[0].category_name, 'Food', 'the join must find the category');

saveTxn(db, { id: uuid(), account_id: acc, category_id: null, amount_minor: 100000, kind: 'income', date: '2026-12-01', note: 'salary' });
// node:sqlite hands back null-prototype rows, so compare the fields.
assert.equal(monthTotals(db, '2026-12').expense, 3000);
assert.equal(monthTotals(db, '2026-12').income, 100000);
assert.equal(monthTotals(db, '2026-11').expense, 0);
assert.equal(listTxns(db, { month: '2026-11' }).length, 0, 'the month filter must work');
assert.equal(listTxns(db, { search: 'drink' }).length, 1, 'the search must reach the note');
assert.equal(listTxns(db, { kind: 'income' }).length, 1);

// Budgets: one row for one category and one month, however many times it is set.
setBudget(db, food, '2026-12', 500000);
setBudget(db, food, '2026-12', 400000);
assert.equal(db.getAllSync('SELECT id FROM budgets').length, 1, 'one budget per category per month');
assert.equal(budgetId(food, '2026-12'), `${food}|2026-12`);
const foodBudget = listBudgets(db, '2026-12').find((b) => b.category_id === food)!;
assert.equal(foodBudget.amount_minor, 400000);
assert.equal(foodBudget.spent_minor, 3000, 'spent must count only this category and this month');

// A soft delete hides the row but keeps it for the backup file.
const t2 = uuid();
saveTxn(db, { id: t2, account_id: acc, category_id: food, amount_minor: 999, kind: 'expense', date: '2026-12-03', note: 'wrong' });
softDelete(db, 'txns', t2);
assert.equal(listTxns(db, {}).length, 2, 'a deleted record must not show');
assert.equal(db.getAllSync('SELECT id FROM txns').length, 3, 'but the row must stay for the backup');

// --- the new phone ----------------------------------------------------------
const phone2 = makeDb();
migrate(phone2);
const fileText = JSON.stringify(buildBackup(readAll(db)));
const read = parseBackup(fileText);
if (!read.ok) throw new Error(read.error);

upsertAll(phone2, read.backup.data);
const after = listTxns(phone2, {});
assert.equal(after.length, 2, 'the new phone must show the same records');
assert.equal(after[0].category_name, 'Food', 'categories must come across too');
assert.equal(monthTotals(phone2, '2026-12').expense, 3000);
assert.equal(listBudgets(phone2, '2026-12').find((b) => b.category_id === food)!.amount_minor, 400000);

// Import the same file again: nothing may double.
upsertAll(phone2, read.backup.data);
assert.equal(listTxns(phone2, {}).length, 2, 'a repeated import must not duplicate');
assert.equal(phone2.getAllSync('SELECT id FROM accounts').length, 1, 'and must not add a second Cash account');

// An older file must not overwrite a newer record.
saveTxn(phone2, { id: t1, account_id: acc, category_id: food, amount_minor: 7777, kind: 'expense', date: '2026-12-02', note: 'edited on the new phone' });
upsertAll(phone2, read.backup.data);
assert.equal(listTxns(phone2, {})[0].amount_minor, 7777, 'the newest record wins');


// A fresh install must not grow a second seed set when a backup arrives.
assert.equal(phone2.getAllSync('SELECT id FROM categories').length, 10, 'seed categories must not double');

// --- repeating records ------------------------------------------------------
import { dueDates, describeRule, lastDayOfMonth, nextDay } from './recurring.ts';
import { getTxn, listRules, runRecurring, saveRule } from './db.ts';

assert.equal(lastDayOfMonth(2026, 2), 28);
assert.equal(lastDayOfMonth(2028, 2), 29, 'a leap year has 29 days in February');
assert.equal(nextDay('2026-12-31'), '2027-01-01');

const monthly = { every: 'month' as const, day: 31, start_date: '2026-01-01', last_run: null };
assert.deepEqual(dueDates(monthly, '2026-03-31'), ['2026-01-31', '2026-02-28', '2026-03-31'],
  'day 31 must move to the last day of a short month');
assert.deepEqual(dueDates({ ...monthly, last_run: '2026-02-28' }, '2026-03-31'), ['2026-03-31'],
  'last_run must stop a repeat');
assert.deepEqual(dueDates({ ...monthly, last_run: '2026-03-31' }, '2026-03-31'), [],
  'nothing is due twice on the same day');
assert.deepEqual(dueDates({ ...monthly, start_date: '2027-01-01' }, '2026-03-31'), [],
  'a rule that starts later owes nothing');
assert.deepEqual(dueDates({ every: 'month', day: 1, start_date: '2026-01-15', last_run: null }, '2026-03-02'),
  ['2026-02-01', '2026-03-01'], 'a day already gone in the first month is skipped');

const weekly = dueDates({ every: 'week', day: 1, start_date: '2026-12-01', last_run: null }, '2026-12-29');
assert.ok(weekly.length >= 4, 'a month holds four or five of one weekday');
for (const d of weekly) {
  assert.equal(new Date(`${d}T00:00:00`).getDay(), 1, 'every date must be a Monday');
}
assert.equal(nextDay(weekly[0]), nextDay(weekly[0]));
assert.equal(new Date(`${weekly[1]}T00:00:00`).getTime() - new Date(`${weekly[0]}T00:00:00`).getTime(),
  7 * 24 * 3600 * 1000, 'weekly dates are seven days apart');

assert.equal(dueDates({ every: 'day', day: 0, start_date: '2026-12-01', last_run: null }, '2026-12-10').length, 10);
assert.equal(dueDates({ every: 'day', day: 0, start_date: '2020-01-01', last_run: null }, '2026-12-10').length, 120,
  'the cap holds back a very old rule');

assert.equal(describeRule(monthly), 'Every month on day 31');
assert.equal(describeRule({ ...monthly, every: 'week', day: 1 }), 'Every Mon');

// The generator against the real database.
const phone3 = makeDb();
migrate(phone3);
assert.equal(phone3.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version, 5);

const rentId = uuid();
saveRule(phone3, {
  id: rentId, account_id: 'seed-cash', category_id: 'seed-home', amount_minor: 1500000,
  kind: 'expense', note: 'Rent', every: 'month', day: 1, start_date: '2026-10-01',
});
assert.equal(runRecurring(phone3, '2026-12-15'), 3, 'October, November and December are owed');
assert.equal(listTxns(phone3, {}).length, 3);
assert.equal(runRecurring(phone3, '2026-12-15'), 0, 'a second run must add nothing');
assert.equal(listTxns(phone3, {}).length, 3);
assert.equal(listRules(phone3)[0].last_run, '2026-12-01');

// A record you changed by hand must survive a later run.
const novId = `rec:${rentId}:2026-11-01`;
saveTxn(phone3, {
  id: novId, account_id: 'seed-cash', category_id: 'seed-home', amount_minor: 1600000,
  kind: 'expense', date: '2026-11-01', note: 'Rent plus water',
});
phone3.runSync(`UPDATE recurring SET last_run = NULL WHERE id = ?`, [rentId]);
runRecurring(phone3, '2026-12-15');
assert.equal(getTxn(phone3, novId)!.amount_minor, 1600000, 'the generator must not overwrite your edit');
assert.equal(getTxn(phone3, novId)!.note, 'Rent plus water');

// A record you deleted must stay deleted.
softDelete(phone3, 'txns', `rec:${rentId}:2026-10-01`);
phone3.runSync(`UPDATE recurring SET last_run = NULL WHERE id = ?`, [rentId]);
runRecurring(phone3, '2026-12-15');
assert.equal(listTxns(phone3, {}).length, 2, 'a deleted record must not come back');

// Rules travel in the backup file.
const phone4 = makeDb();
migrate(phone4);
const withRules = parseBackup(JSON.stringify(buildBackup(readAll(phone3))));
if (!withRules.ok) throw new Error(withRules.error);
upsertAll(phone4, withRules.backup.data);
assert.equal(listRules(phone4).length, 1, 'the new phone must get the rules too');
assert.equal(runRecurring(phone4, '2026-12-15'), 0, 'and must not make the same records again');


// --- transfers, opening balance, last used category -------------------------
import {
  accountBalances, deleteTransfer, getTransfer, lastUsedCategory, listAccounts,
  saveAccount, saveTransfer,
} from './db.ts';

const bank = makeDb();
migrate(bank);
assert.equal(bank.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version, 5);

// An opening balance is what the account held before Tabi.
saveAccount(bank, { id: 'seed-cash', name: 'Cash', type: 'cash', opening_minor: 500000 });
saveAccount(bank, { name: 'Bank', type: 'bank', opening_minor: 2000000 });
const two = listAccounts(bank);
assert.equal(two.length, 2);
const bankId = two.find((a) => a.name === 'Bank')!.id;
const balance = (id: string) => accountBalances(bank).find((a) => a.id === id)!.balance_minor;
assert.equal(balance('seed-cash'), 500000, 'the opening balance must show');
assert.equal(balance(bankId), 2000000);

// An edit keeps the id, so it does not make a second account.
saveAccount(bank, { id: bankId, name: 'Savings', type: 'bank', opening_minor: 2500000 });
assert.equal(listAccounts(bank).length, 2, 'editing must not add an account');
assert.equal(balance(bankId), 2500000);

// A spend moves one balance.
saveTxn(bank, {
  id: uuid(), account_id: 'seed-cash', category_id: 'seed-food', amount_minor: 30000,
  kind: 'expense', date: '2026-12-04', note: 'lunch',
});
assert.equal(balance('seed-cash'), 470000);

// A transfer moves two balances and makes nothing.
const g = saveTransfer(bank, {
  from_id: 'seed-cash', to_id: bankId, amount_minor: 100000,
  date: '2026-12-05', note: 'to savings',
});
assert.equal(balance('seed-cash'), 370000, 'money left the cash account');
assert.equal(balance(bankId), 2600000, 'and arrived in the other one');
assert.equal(listTxns(bank, {}).length, 3, 'a transfer shows as two records');

const totals = monthTotals(bank, '2026-12');
assert.equal(totals.expense, 30000, 'a transfer is not an expense');
assert.equal(totals.income, 0, 'and it is not income');

// Saving it again edits it. It never doubles.
saveTransfer(bank, {
  group: g, from_id: 'seed-cash', to_id: bankId, amount_minor: 150000,
  date: '2026-12-05', note: 'to savings',
});
assert.equal(listTxns(bank, {}).length, 3, 'an edit must not make a third half');
assert.equal(balance('seed-cash'), 320000);
assert.equal(balance(bankId), 2650000);

const back = getTransfer(bank, g)!;
assert.equal(back.from_id, 'seed-cash');
assert.equal(back.to_id, bankId);
assert.equal(back.amount_minor, 150000);
assert.equal(back.note, 'to savings', 'the note stays the note you typed');

// Deleting takes both halves. Half a transfer would break both balances.
deleteTransfer(bank, g);
assert.equal(listTxns(bank, {}).length, 1, 'both halves go');
assert.equal(balance('seed-cash'), 470000, 'the balance goes back');
assert.equal(balance(bankId), 2500000);

// A transfer is not a category you "used", so it must not become the default.
assert.equal(lastUsedCategory(bank, 'expense'), 'seed-food');
saveTxn(bank, {
  id: uuid(), account_id: 'seed-cash', category_id: 'seed-bills', amount_minor: 90000,
  kind: 'expense', date: '2026-12-09', note: 'water',
});
assert.equal(lastUsedCategory(bank, 'expense'), 'seed-bills', 'the newest one wins');
assert.equal(lastUsedCategory(bank, 'income'), null, 'no income yet, so no default');

// A backup carries transfers and opening balances to the new phone.
const phone5 = makeDb();
migrate(phone5);
const g2 = saveTransfer(bank, {
  from_id: 'seed-cash', to_id: bankId, amount_minor: 25000, date: '2026-12-10', note: '',
});
const moved = parseBackup(JSON.stringify(buildBackup(readAll(bank))));
if (!moved.ok) throw new Error(moved.error);
upsertAll(phone5, moved.backup.data);
assert.equal(getTransfer(phone5, g2)!.amount_minor, 25000, 'the transfer travels');
assert.equal(
  accountBalances(phone5).find((a) => a.id === 'seed-cash')!.balance_minor,
  accountBalances(bank).find((a) => a.id === 'seed-cash')!.balance_minor,
  'and both phones agree on the balance',
);


// The upgrade a phone with real data will actually take: it sits at v2, with
// records already written, and must reach v3 without losing any of them.
import { MIGRATIONS } from './db.ts';

const old = makeDb();
old.execSync('PRAGMA journal_mode = WAL');
old.withTransactionSync(() => MIGRATIONS[0](old));
old.withTransactionSync(() => MIGRATIONS[1](old));
old.execSync('PRAGMA user_version = 2');

old.runSync(
  `INSERT INTO txns (id, account_id, category_id, amount_minor, kind, date, note, updated_at, deleted)
   VALUES ('kept', 'seed-cash', 'seed-food', 12345, 'expense', '2026-11-30', 'before the upgrade', 1, 0)`,
);
assert.equal(old.getAllSync('SELECT id FROM txns').length, 1);

migrate(old);
assert.equal(old.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version, 5);
assert.equal(getTxn(old, 'kept')!.amount_minor, 12345, 'the old record must survive');
assert.equal(getTxn(old, 'kept')!.transfer_group, null, 'and it is not a transfer');
assert.equal(listTxns(old, {}).length, 1, 'and it still lists');

// The new feature works on the upgraded database.
saveAccount(old, { name: 'Bank', type: 'bank', opening_minor: 0 });
const upBank = listAccounts(old).find((a) => a.name === 'Bank')!.id;
saveTransfer(old, {
  from_id: 'seed-cash', to_id: upBank, amount_minor: 5000, date: '2026-12-01', note: '',
});
assert.equal(listTxns(old, {}).length, 3);
assert.equal(monthTotals(old, '2026-12').expense, 0, 'the transfer stays out of the totals');

// Running migrate again must change nothing.
migrate(old);
assert.equal(listTxns(old, {}).length, 3, 'a second migrate must be harmless');


// --- the calendar grid ------------------------------------------------------
import { monthGrid } from './money.ts';

// December 2026 starts on a Tuesday, so the grid has one blank before day 1.
const dec = monthGrid('2026-12');
assert.equal(dec.length, 1 + 31, 'one lead blank plus 31 days');
assert.equal(dec[0], null);
assert.equal(dec[1], '2026-12-01');
assert.equal(dec[31], '2026-12-31');
assert.equal(new Date(`${dec[1]}T00:00:00`).getDay(), 2, 'the first is a Tuesday');

// A month that starts on a Monday has no blank at all.
const feb = monthGrid('2027-02');
assert.equal(feb[0], '2027-02-01');
assert.equal(feb.length, 28, 'February 2027 is 28 days and starts on Monday');

// A leap February has 29.
assert.equal(monthGrid('2028-02').filter(Boolean).length, 29);
// Every cell that is not blank must belong to the month it was asked for.
for (const iso of monthGrid('2027-08')) {
  if (iso) assert.equal(iso.slice(0, 7), '2027-08');
}


// --- where it went ----------------------------------------------------------
import { spendByCategory } from './db.ts';

const spend = makeDb();
migrate(spend);
saveAccount(spend, { name: 'Bank', type: 'bank', opening_minor: 0 });
const otherAcct = listAccounts(spend).find((a) => a.name === 'Bank')!.id;

const put = (cat: string | null, amount: number, kind: 'expense' | 'income', date = '2026-12-04') =>
  saveTxn(spend, {
    id: uuid(), account_id: 'seed-cash', category_id: cat,
    amount_minor: amount, kind, date, note: '',
  });

put('seed-food', 30000, 'expense');
put('seed-food', 20000, 'expense');
put('seed-bills', 150000, 'expense');
put(null, 500, 'expense');
put('seed-salary', 4000000, 'income');
put('seed-food', 99999, 'expense', '2026-11-04'); // another month
saveTransfer(spend, {
  from_id: 'seed-cash', to_id: otherAcct, amount_minor: 777000,
  date: '2026-12-05', note: 'moved, not spent',
});

const went = spendByCategory(spend, monthRange('2026-12'));
assert.equal(went.length, 3, 'three expense buckets this month');
assert.deepEqual(went.map((r) => r.name), ['Bills', 'Food', 'No category'], 'biggest first');
assert.equal(went[0].total_minor, 150000);
assert.equal(went[1].total_minor, 50000, 'the two Food records add up');
assert.equal(went[1].count, 2);
assert.equal(went[2].category_id, null, 'records with no category get their own bucket');
assert.equal(went[2].name, 'No category');
assert.equal(
  went.reduce((n, r) => n + r.total_minor, 0),
  monthTotals(spend, '2026-12').expense,
  'the breakdown must add up to the month total',
);

// A transfer moved money between your own accounts. It is not spending.
assert.ok(!went.some((r) => r.total_minor === 777000), 'a transfer must not appear');

// Income is the same query, the other way round.
const earned = spendByCategory(spend, monthRange('2026-12'), 'income');
assert.equal(earned.length, 1);
assert.equal(earned[0].name, 'Salary');
assert.equal(earned[0].total_minor, 4000000);

// Other months, and a deleted record.
assert.equal(spendByCategory(spend, monthRange('2026-11'))[0].total_minor, 99999, 'November stands alone');
assert.equal(spendByCategory(spend, monthRange('2026-10')).length, 0, 'an empty month is empty');

const doomed = listTxns(spend, { month: '2026-12' }).find((t) => t.amount_minor === 150000)!;
softDelete(spend, 'txns', doomed.id);
assert.equal(spendByCategory(spend, monthRange('2026-12')).length, 2, 'a deleted record leaves the breakdown');
assert.equal(spendByCategory(spend, monthRange('2026-12'))[0].name, 'Food', 'and the order follows');


// --- projection, rollover, undo, signed amounts -----------------------------
import {
  allowance, backupAge, changePct, daysInMonth, daysSince, monthRange, parseSigned, reminderBody, yearRange,
} from './money.ts';
import { undelete, undeleteTransfer } from './db.ts';


// An opening balance may be zero, or negative for a card you owe on.
assert.equal(parseSigned(''), 0, 'empty means zero, not invalid');
assert.equal(parseSigned('0'), 0);
assert.equal(parseSigned('1,500.50'), 150050);
assert.equal(parseSigned('-1500'), -150000, 'a card you owe on');
assert.equal(parseSigned('−1500'), -150000, 'a real minus works too');
assert.equal(parseSigned('-'), null, 'a lone minus is not a number');
assert.equal(parseSigned('abc'), null);
assert.equal(formatMoney(parseSigned('-1500')!), '−₱1,500.00');

assert.equal(daysInMonth('2026-02'), 28);
assert.equal(daysInMonth('2028-02'), 29);
assert.equal(daysInMonth('2026-12'), 31);
assert.equal(daysSince('2026-12-01', '2026-12-31'), 30);
assert.equal(daysSince('2026-12-31', '2026-12-01'), -30, 'the future reads negative');
assert.equal(daysSince('2026-12-05', '2026-12-05'), 0);

// The allowance is arithmetic on what is left, so it cannot come out absurd.
// It replaced a projection that averaged a bill dated the 16th across the
// first three days of the month and announced a loss of 183,768.
const share = allowance('2026-12', '2026-12-03', 4166170, 2181580);
assert.equal(share.left_minor, 1984590);
assert.equal(share.days_left, 29, 'today is not over, so it counts');
assert.equal(share.per_day_minor, Math.floor(1984590 / 29));
assert.ok(share.per_day_minor > 0, 'never a number nobody can act on');

// Spending past your income gives nothing to spread, not a negative daily rate.
const broke = allowance('2026-12', '2026-12-15', 100000, 250000);
assert.equal(broke.left_minor, -150000);
assert.equal(broke.per_day_minor, 0, 'no allowance when there is nothing left');

assert.equal(allowance('2026-12', '2026-12-31', 310000, 0).days_left, 1, 'the last day still counts');
assert.equal(allowance('2026-12', '2026-12-01', 310000, 0).days_left, 31);
assert.equal(allowance('2026-02', '2026-02-01', 2800, 0).per_day_minor, 100, 'a short month divides by its own length');

assert.equal(changePct(110, 100), 10);
assert.equal(changePct(80, 100), -20);
assert.equal(changePct(100, 0), null, 'nothing to compare with');
assert.equal(changePct(0, 100), -100, 'a month with nothing spent');

// --- undo -------------------------------------------------------------------
const undo = makeDb();
migrate(undo);
const gone = uuid();
saveTxn(undo, {
  id: gone, account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 4200, kind: 'expense', date: '2026-12-08', note: 'ramen',
});
softDelete(undo, 'txns', gone);
assert.equal(listTxns(undo, {}).length, 0, 'gone from the list');
undelete(undo, 'txns', gone);
assert.equal(listTxns(undo, {}).length, 1, 'and back again');
assert.equal(getTxn(undo, gone)!.amount_minor, 4200, 'with everything it had');
assert.equal(getTxn(undo, gone)!.note, 'ramen');

saveAccount(undo, { name: 'Bank', type: 'bank', opening_minor: 0 });
const undoBank = listAccounts(undo).find((a) => a.name === 'Bank')!.id;
const pair = saveTransfer(undo, {
  from_id: 'seed-cash', to_id: undoBank, amount_minor: 9000, date: '2026-12-09', note: '',
});
deleteTransfer(undo, pair);
assert.equal(listTxns(undo, {}).length, 1, 'both halves left');
undeleteTransfer(undo, pair);
assert.equal(listTxns(undo, {}).length, 3, 'both halves came back');

// --- budget rollover --------------------------------------------------------
const roll = makeDb();
migrate(roll);
setBudget(roll, 'seed-food', '2026-11', 500000);
saveTxn(roll, {
  id: uuid(), account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 300000, kind: 'expense', date: '2026-11-12', note: '',
});
setBudget(roll, 'seed-food', '2026-12', 500000);

const plain = listBudgets(roll, '2026-12').find((b) => b.category_id === 'seed-food')!;
assert.equal(plain.amount_minor, 500000, 'off by default');
assert.equal(plain.rolled_minor, 0);

const rolled = listBudgets(roll, '2026-12', true).find((b) => b.category_id === 'seed-food')!;
assert.equal(rolled.rolled_minor, 200000, 'November left 200000 unspent');
assert.equal(rolled.amount_minor, 700000, 'which is added to December');
assert.equal(rolled.set_minor, 500000, 'while the budget you set is untouched');

// Overspending last month does not eat into this month.
setBudget(roll, 'seed-bills', '2026-11', 100000);
saveTxn(roll, {
  id: uuid(), account_id: 'seed-cash', category_id: 'seed-bills',
  amount_minor: 400000, kind: 'expense', date: '2026-11-20', note: '',
});
setBudget(roll, 'seed-bills', '2026-12', 100000);
const over = listBudgets(roll, '2026-12', true).find((b) => b.category_id === 'seed-bills')!;
assert.equal(over.rolled_minor, 0, 'a debt does not roll, only a surplus');
assert.equal(over.amount_minor, 100000);

// Nothing rolls into a category you did not budget for this month.
const unset = listBudgets(roll, '2026-12', true).find((b) => b.category_id === 'seed-fun')!;
assert.equal(unset.amount_minor, 0);

// --- the category drill-down ------------------------------------------------
assert.equal(listTxns(roll, { categoryId: 'seed-food' }).length, 1);
assert.equal(listTxns(roll, { categoryId: 'seed-bills' }).length, 1);
assert.equal(listTxns(roll, { categoryId: 'seed-home' }).length, 0);
assert.equal(listTxns(roll, {}).length, 2, 'no filter, everything');
// A search with no month set reaches every month.
assert.equal(listTxns(roll, { month: '2026-12' }).length, 0, 'nothing in December');
assert.equal(listTxns(roll, { month: undefined }).length, 2, 'all months finds them');

// --- the backup reminder ----------------------------------------------------
assert.equal(backupAge('', '2026-12-10'), null, 'never exported');
assert.equal(backupAge('2026-11-10', '2026-12-10'), 30);
assert.match(reminderBody('', '2026-12-10'), /never exported/);
assert.match(reminderBody('2026-11-10', '2026-12-10'), /30 days old/);


// --- reading a receipt ------------------------------------------------------
import { findAmount, findDate, findMerchant, moneyIn, parseReceipt } from './receipt.ts';

const TODAY = '2026-12-10';

// A supermarket receipt, with the trap: CASH is bigger than TOTAL.
const grocery = `
SUPER8 GROCERY WAREHOUSE
123 Rizal Ave, Makati City
VAT REG TIN 005-123-456-000
OFFICIAL RECEIPT
12/04/2026  14:32
------------------------------
RICE 5KG            1 x 285.00
EGGS TRAY           2 x  95.00
COOKING OIL 1L      1 x 142.50
------------------------------
SUBTOTAL                617.50
VATABLE SALES           551.34
VAT 12%                  66.16
TOTAL                   617.50
CASH                  1,000.00
CHANGE                  382.50
THANK YOU COME AGAIN
`;
const rGrocery = parseReceipt(grocery, TODAY);
assert.equal(rGrocery.amount_minor, 61750, 'TOTAL wins, not CASH and not CHANGE');
assert.equal(rGrocery.date, '2026-12-04', 'MM/DD/YYYY, the usual order here');
assert.equal(rGrocery.merchant, 'SUPER8 GROCERY WAREHOUSE', 'the shop, not "OFFICIAL RECEIPT"');

// A restaurant bill: GRAND TOTAL outranks a plain TOTAL above it.
const diner = [
  'MANG INASAL',
  'SM North EDSA',
  'Date: Dec 8, 2026',
  'Chicken BBQ           189.00',
  'Extra Rice             25.00',
  'TOTAL                 214.00',
  'SERVICE CHARGE         21.40',
  'GRAND TOTAL           235.40',
];
const rDiner = parseReceipt(diner, TODAY);
assert.equal(rDiner.amount_minor, 23540, 'GRAND TOTAL outranks TOTAL');
assert.equal(rDiner.date, '2026-12-08', 'a written month works');
assert.equal(rDiner.merchant, 'MANG INASAL');

// AMOUNT DUE, a thousands separator, and a day above 12 forcing DD/MM.
const bill = [
  'MERALCO',
  'Statement Date 28/11/2026',
  'Previous Balance        0.00',
  'AMOUNT DUE          3,247.85',
];
const rBill = parseReceipt(bill, TODAY);
assert.equal(rBill.amount_minor, 324785, 'commas are read, not dropped');
assert.equal(rBill.date, '2026-11-28', 'a first number above 12 can only be a day');

// No total line anywhere: fall back to the largest properly formed amount.
assert.equal(findAmount(['SARI SARI STORE', 'Softdrinks 35.00', 'Bread 60.00']), 6000);
// But a bare integer with no centavos is a quantity, not money.
assert.equal(findAmount(['QTY 3', 'ITEM 7']), null, 'bare counts are not amounts');
assert.equal(findAmount([]), null);

// Money parsing on its own.
assert.deepEqual(moneyIn('TOTAL 1,234.50').map((m) => m.minor), [123450]);
assert.deepEqual(moneyIn('TOTAL 0.99').map((m) => m.minor), [99]);
assert.deepEqual(moneyIn('P 45.00').map((m) => m.minor), [4500]);
assert.equal(moneyIn('TIN 005-123-456-000').length, 0, 'an id is not money');
assert.equal(moneyIn('14:32').length, 0, 'a time is not money');
assert.equal(moneyIn('TOTAL 0.00').length, 0, 'zero is not an amount');

// Dates that must be refused rather than guessed at.
assert.equal(findDate(['Date: 12/25/2099'], TODAY), null, 'the future is a misread');
assert.equal(findDate(['Date: 02/30/2026'], TODAY), null, 'February has no 30th');
assert.equal(findDate(['Date: 13/13/2026'], TODAY), null, 'no such month or day');
assert.equal(findDate(['no date here'], TODAY), null);
assert.equal(findDate(['2026-12-04'], TODAY), '2026-12-04');
assert.equal(findDate(['Dec 4, 2026'], TODAY), '2026-12-04');
assert.equal(findDate(['04/12/26'], TODAY), '2026-04-12', 'a two digit year is this century');

// The shop name.
assert.equal(findMerchant(['OFFICIAL RECEIPT', '7-ELEVEN', 'Makati']), '7-ELEVEN');
assert.equal(findMerchant(['1234567890', '====', 'JOLLIBEE']), 'JOLLIBEE');
assert.equal(findMerchant(['**', '123', '-']), null, 'nothing that could be a name');

// Nothing readable at all must not throw, and must not invent anything.
const empty = parseReceipt('', TODAY);
assert.equal(empty.amount_minor, null);
assert.equal(empty.date, null);
assert.equal(empty.merchant, null);
const noise = parseReceipt('~~~~\n####\n....', TODAY);
assert.equal(noise.amount_minor, null);
assert.equal(noise.merchant, null);


// --- leaving on purpose -----------------------------------------------------
// The camera, the gallery, the share sheet and the file picker all background
// the app. The lock must not fire on a trip Tabi started itself.
import { enterAway, isAway, leaveAway, resetAway, withoutLocking } from './away.ts';

resetAway();
assert.equal(isAway(), false, 'idle by default');

// A pending timer only runs when we say so, so the delay is testable.
let pending: (() => void)[] = [];
const later = ((fn: () => void) => { pending.push(fn); }) as unknown as typeof setTimeout;
const runPending = () => { const q = pending; pending = []; for (const fn of q) fn(); };

enterAway();
assert.equal(isAway(), true, 'away while the other app is open');
leaveAway(2000, later);
assert.equal(isAway(), true, 'still away the instant the picker resolves');
runPending();
assert.equal(isAway(), false, 'and back once the delay passes');

// Two trips at once: taking a photo from inside a share, say. The pass must
// not drop until both are done.
resetAway();
enterAway();
enterAway();
leaveAway(0, later);
runPending();
assert.equal(isAway(), true, 'one of two trips finished');
leaveAway(0, later);
runPending();
assert.equal(isAway(), false, 'both finished');

// withoutLocking holds the pass across the call, and keeps holding it after.
resetAway();
let duringCall = false;
await withoutLocking(async () => { duringCall = isAway(); });
assert.equal(duringCall, true, 'away for the whole call');
assert.equal(isAway(), true, 'and still away right after it resolves');

// A throw must not leave the app permanently unlockable.
resetAway();
await withoutLocking(async () => { throw new Error('picker blew up'); }).catch(() => {});
assert.equal(isAway(), true, 'the pass is released on the timer, not lost');
await new Promise((r) => setTimeout(r, 2200));
assert.equal(isAway(), false, 'and it does release');

resetAway();


// --- shortcuts and today ----------------------------------------------------
import { commonAmounts, daySpend } from './db.ts';

const habit = makeDb();
migrate(habit);
const log = (cat: string | null, minor: number, date: string, kind: 'expense' | 'income' = 'expense') =>
  saveTxn(habit, {
    id: uuid(), account_id: 'seed-cash', category_id: cat,
    amount_minor: minor, kind, date, note: '',
  });

// A fare you pay twice a day, a lunch you buy often, and a one-off.
log('seed-transport', 1300, '2026-12-01');
log('seed-transport', 1300, '2026-12-01');
log('seed-transport', 1300, '2026-12-02');
log('seed-transport', 2500, '2026-12-03');
log('seed-transport', 2500, '2026-12-04');
log('seed-transport', 9900, '2026-12-05'); // only once
log('seed-food', 8000, '2026-12-05');

const fares = commonAmounts(habit, 'expense', 'seed-transport');
assert.deepEqual(fares, [1300, 2500], 'the repeats, most used first');
assert.ok(!fares.includes(9900), 'a one-off is noise, not a shortcut');
assert.deepEqual(commonAmounts(habit, 'expense', 'seed-food'), [], 'one record is not a habit');
assert.deepEqual(commonAmounts(habit, 'expense', null), [], 'no category, no shortcuts');
assert.deepEqual(commonAmounts(habit, 'income', 'seed-transport'), [], 'the other kind is separate');
assert.equal(commonAmounts(habit, 'expense', 'seed-transport', 1).length, 1, 'the limit holds');

// What today cost.
assert.equal(daySpend(habit, '2026-12-01'), 2600, 'two fares on the first');
assert.equal(daySpend(habit, '2026-12-05'), 17900, 'everything that day');
assert.equal(daySpend(habit, '2026-12-31'), 0, 'a day with nothing on it');

// Income and transfers are not spending.
log(null, 500000, '2026-12-06', 'income');
assert.equal(daySpend(habit, '2026-12-06'), 0, 'income is not spending');
saveAccount(habit, { name: 'Bank', type: 'bank', opening_minor: 0 });
saveTransfer(habit, {
  from_id: 'seed-cash', to_id: listAccounts(habit).find((a) => a.name === 'Bank')!.id,
  amount_minor: 300000, date: '2026-12-06', note: '',
});
assert.equal(daySpend(habit, '2026-12-06'), 0, 'and neither is a transfer');

// A deleted record stops counting, both ways.
const undone = uuid();
saveTxn(habit, {
  id: undone, account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 4444, kind: 'expense', date: '2026-12-07', note: '',
});
assert.equal(daySpend(habit, '2026-12-07'), 4444);
softDelete(habit, 'txns', undone);
assert.equal(daySpend(habit, '2026-12-07'), 0, 'a deleted record costs nothing');


// --- utang, goals, tags, splits ---------------------------------------------
import {
  addToGoal, deleteSplit, getSplit, listGoals, listPeople, listTags, listUtang,
  saveGoal, savePerson, saveSplit, saveTag, saveUtang, setTags, settlePerson,
  tagsOf, undeleteSplit, utangDelta, utangTotals,
} from './db.ts';

const led = makeDb();
migrate(led);
assert.equal(led.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version, 5);

// The sign comes from the kind, so an entry cannot disagree with itself.
assert.equal(utangDelta('lent', 1000), 1000, 'lending means they owe you more');
assert.equal(utangDelta('repaid_to_me', 1000), -1000);
assert.equal(utangDelta('borrowed', 1000), -1000, 'borrowing means you owe them');
assert.equal(utangDelta('repaid_by_me', 1000), 1000);
assert.equal(utangDelta('lent', -1000), 1000, 'a negative amount cannot flip the meaning');

const juan = savePerson(led, { name: 'Juan' });
const mila = savePerson(led, { name: 'Ate Mila' });
saveUtang(led, { person_id: juan, kind: 'lent', amount_minor: 150000, date: '2026-11-20' });
saveUtang(led, { person_id: juan, kind: 'repaid_to_me', amount_minor: 30000, date: '2026-12-01' });
saveUtang(led, { person_id: mila, kind: 'borrowed', amount_minor: 50000, date: '2026-12-03' });

const ledger = listPeople(led);
assert.equal(ledger.find((p) => p.id === juan)!.balance_minor, 120000, 'lent less repaid');
assert.equal(ledger.find((p) => p.id === mila)!.balance_minor, -50000, 'you owe her');
assert.equal(ledger.find((p) => p.id === juan)!.entries, 2);
assert.deepEqual(utangTotals(led), { owed_to_you: 120000, you_owe: 50000 });

// Lending is not spending. It must never reach a month total or a budget.
assert.equal(monthTotals(led, '2026-11').expense, 0, 'lending is not an expense');
assert.equal(monthTotals(led, '2026-12').income, 0, 'being repaid is not income');
assert.equal(listTxns(led, {}).length, 0, 'and it is not a record');

// Settling closes the balance whichever way it leaned.
settlePerson(led, juan, '2026-12-10');
assert.equal(listPeople(led).find((p) => p.id === juan)!.balance_minor, 0);
settlePerson(led, mila, '2026-12-10');
assert.equal(listPeople(led).find((p) => p.id === mila)!.balance_minor, 0);
settlePerson(led, juan, '2026-12-11');
assert.equal(listUtang(led, juan).length, 3, 'settling an even balance adds nothing');
saveUtang(led, { person_id: mila, kind: 'lent', amount_minor: 700, date: '2026-12-12' });
assert.equal(listPeople(led)[0].id, mila, 'an open balance comes first');

// --- goals ------------------------------------------------------------------
const laptop = saveGoal(led, { name: 'Laptop', target_minor: 2000000, due: '2027-06-30' });
addToGoal(led, laptop, 500000);
addToGoal(led, laptop, 250000);
assert.equal(listGoals(led)[0].saved_minor, 750000);
addToGoal(led, laptop, -100000);
assert.equal(listGoals(led)[0].saved_minor, 650000, 'you can take money back out');
addToGoal(led, laptop, -99999999);
assert.equal(listGoals(led)[0].saved_minor, 0, 'but never below nothing');
saveGoal(led, { id: laptop, name: 'Laptop fund', target_minor: 2500000 });
assert.equal(listGoals(led)[0].name, 'Laptop fund');
assert.equal(listGoals(led)[0].saved_minor, 0, 'an edit does not reset the pot');
const shoes = saveGoal(led, { name: 'Shoes', target_minor: 100 });
addToGoal(led, shoes, 100);
assert.equal(listGoals(led)[0].id, laptop, 'what is still open comes first');

// --- tags -------------------------------------------------------------------
const trip = saveTag(led, 'Trip');
assert.equal(saveTag(led, 'trip'), trip, 'the same tag, whatever the case');
assert.equal(saveTag(led, '  Trip  '), trip, 'and whatever the spacing');
const work = saveTag(led, 'Work');
assert.equal(listTags(led).length, 2);

const tagged = uuid();
saveTxn(led, {
  id: tagged, account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 5000, kind: 'expense', date: '2026-12-04', note: 'lunch',
});
setTags(led, tagged, [trip, work]);
assert.equal(tagsOf(led, tagged).length, 2);
assert.equal(listTxns(led, { tagId: trip }).length, 1, 'filtering by tag finds it');
setTags(led, tagged, [work]);
assert.deepEqual(tagsOf(led, tagged).map((t) => t.name), ['Work'], 'setting replaces the set');
assert.equal(listTxns(led, { tagId: trip }).length, 0, 'and the old one stops matching');
setTags(led, tagged, [trip, work]);
assert.equal(tagsOf(led, tagged).length, 2, 'a tag can come back without doubling');

// --- splits -----------------------------------------------------------------
const receipt = saveSplit(led, {
  account_id: 'seed-cash', kind: 'expense', date: '2026-12-05', note: 'Supermarket',
  parts: [
    { category_id: 'seed-food', amount_minor: 120000 },
    { category_id: 'seed-home', amount_minor: 45000 },
  ],
});
assert.equal(getSplit(led, receipt).length, 2);
assert.equal(monthTotals(led, '2026-12').expense, 5000 + 165000, 'each part counts once, never twice');
assert.equal(
  listBudgets(led, '2026-12').find((b) => b.category_id === 'seed-home')!.spent_minor,
  45000,
  'and each part lands in its own budget',
);

saveSplit(led, {
  group: receipt, account_id: 'seed-cash', kind: 'expense', date: '2026-12-05', note: 'Supermarket',
  parts: [{ category_id: 'seed-food', amount_minor: 165000 }],
});
assert.equal(getSplit(led, receipt).length, 1, 'a dropped part is gone');
assert.equal(monthTotals(led, '2026-12').expense, 5000 + 165000, 'and the total still adds up');

deleteSplit(led, receipt);
assert.equal(getSplit(led, receipt).length, 0, 'the parts go together');
assert.equal(monthTotals(led, '2026-12').expense, 5000);
undeleteSplit(led, receipt);
assert.equal(getSplit(led, receipt).length, 1, 'and come back together');

// --- all of it travels in a backup ------------------------------------------
const phone6 = makeDb();
migrate(phone6);
const carried = parseBackup(JSON.stringify(buildBackup(readAll(led))));
if (!carried.ok) throw new Error(carried.error);
upsertAll(phone6, carried.backup.data);
assert.equal(listPeople(phone6).length, 2, 'people travel');
assert.equal(listPeople(phone6).find((p) => p.id === mila)!.balance_minor, 700, 'with their balance');
assert.equal(listGoals(phone6).length, 2, 'goals travel');
assert.equal(listTags(phone6).length, 2, 'tags travel');
assert.equal(tagsOf(phone6, tagged).length, 2, 'and so does what they are on');
assert.equal(getSplit(phone6, receipt).length, 1, 'splits travel');


// --- what an import would do ------------------------------------------------
import { previewImport } from './db.ts';

const target = makeDb();
migrate(target);
const incoming = parseBackup(JSON.stringify(buildBackup(readAll(led))));
if (!incoming.ok) throw new Error(incoming.error);

const fresh = previewImport(target, incoming.backup.data);
assert.equal(fresh.updated, 0, 'nothing here to update yet');
assert.ok(fresh.added > 0, 'everything is new');
// The seed account and categories exist on both sides with updated_at 0, so
// they are already here rather than news.
assert.ok(fresh.unchanged > 0, 'the seed rows are not new');
assert.equal(fresh.added + fresh.updated + fresh.unchanged, countRows(incoming.backup),
  'every row is accounted for exactly once');

upsertAll(target, incoming.backup.data);
const again = previewImport(target, incoming.backup.data);
assert.equal(again.added, 0, 'the same file adds nothing the second time');
assert.equal(again.updated, 0, 'and updates nothing');
assert.equal(again.unchanged, countRows(incoming.backup), 'it is all already here');

// A row that moved on since the file was written counts as newer.
saveTxn(led, {
  id: tagged, account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 7777, kind: 'expense', date: '2026-12-04', note: 'lunch again',
});
const movedOn = parseBackup(JSON.stringify(buildBackup(readAll(led))));
if (!movedOn.ok) throw new Error(movedOn.error);
assert.equal(previewImport(target, movedOn.backup.data).updated, 1, 'one row moved on');

// The preview must not write anything.
const before = listTxns(target, {}).length;
previewImport(target, movedOn.backup.data);
assert.equal(listTxns(target, {}).length, before, 'a preview changes nothing');


// --- spans, days, categories, accounts --------------------------------------
import { allRange, shiftYear, yearOf } from './money.ts';
import { accountTxns, dailySpend, listCategories, saveCategory } from './db.ts';

assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2026-12-31', label: 'December 2026' });
assert.deepEqual(yearRange('2026'), { from: '2026-01-01', to: '2026-12-31', label: '2026' });
assert.equal(yearOf('2026-12-04'), '2026');
assert.equal(shiftYear('2026', -1), '2025');
assert.equal(shiftYear('2026', 1), '2027');
// "-31" as an upper bound: no real date in a month sorts above it.
assert.ok('2026-02-28' <= monthRange('2026-02').to, 'a short month still fits');
assert.ok('2026-12-31' <= monthRange('2026-12').to);
assert.ok('9999-12-31' <= allRange().to && '0001-01-01' >= allRange().from);

const span = makeDb();
migrate(span);
const add = (minor: number, date: string, cat = 'seed-food') =>
  saveTxn(span, {
    id: uuid(), account_id: 'seed-cash', category_id: cat,
    amount_minor: minor, kind: 'expense', date, note: '',
  });
add(1000, '2025-12-31');
add(2000, '2026-01-01');
add(3000, '2026-06-15', 'seed-bills');
add(4000, '2026-12-31');

assert.equal(listTxns(span, monthRange('2026-01')).length, 1, 'one month');
assert.equal(listTxns(span, yearRange('2026')).length, 3, 'a whole year');
assert.equal(listTxns(span, allRange()).length, 4, 'everything');
assert.equal(listTxns(span, yearRange('2025')).length, 1, 'the year before');

const yearTotal = spendByCategory(span, yearRange('2026'))
  .reduce((n, r) => n + r.total_minor, 0);
assert.equal(yearTotal, 9000, 'the breakdown spans a year');
assert.equal(spendByCategory(span, yearRange('2026')).length, 2, 'two categories in it');
assert.equal(spendByCategory(span, monthRange('2026-06'))[0].name, 'Bills');

// The heatmap reads one row per day that cost something.
add(500, '2026-06-15', 'seed-food');
const june = dailySpend(span, ...Object.values(monthRange('2026-06')).slice(0, 2) as [string, string]);
assert.equal(june.length, 1, 'one day, however many records');
assert.equal(june[0].total_minor, 3500, 'added up');
assert.equal(dailySpend(span, '2026-07-01', '2026-07-31').length, 0, 'a quiet month');

// --- editing a category -----------------------------------------------------
const made = saveCategory(span, { name: 'Coffee', icon: 'cafe', kind: 'expense' });
assert.equal(listCategories(span, 'expense').find((x) => x.id === made)!.icon, 'cafe');
saveCategory(span, { id: made, name: 'Kape', icon: 'fast-food', kind: 'expense' });
const fixed = listCategories(span, 'expense').find((x) => x.id === made)!;
assert.equal(fixed.name, 'Kape', 'a typo can be fixed');
assert.equal(fixed.icon, 'fast-food', 'and the icon changed');
assert.equal(listCategories(span, 'expense').filter((x) => x.id === made).length, 1, 'not a second one');
// Records keep pointing at it, with the new name.
add(100, '2026-06-20', made);
assert.equal(listTxns(span, { categoryId: made })[0].category_name, 'Kape');
// It can change sides.
saveCategory(span, { id: made, name: 'Kape', icon: 'fast-food', kind: 'income' });
assert.equal(listCategories(span, 'income').some((x) => x.id === made), true);
assert.equal(listCategories(span, 'expense').some((x) => x.id === made), false);

// --- what went through an account -------------------------------------------
saveAccount(span, { name: 'Bank', type: 'bank', opening_minor: 100000 });
const spanBank = listAccounts(span).find((a) => a.name === 'Bank')!.id;
assert.equal(accountTxns(span, 'seed-cash').length, 6, 'everything on cash');
assert.equal(accountTxns(span, spanBank).length, 0, 'nothing on the new one yet');
saveTransfer(span, {
  from_id: 'seed-cash', to_id: spanBank, amount_minor: 25000, date: '2026-06-21', note: '',
});
assert.equal(accountTxns(span, spanBank).length, 1, 'a transfer shows on both sides');
assert.equal(accountTxns(span, spanBank)[0].kind, 'income', 'as money arriving');
assert.equal(accountTxns(span, 'seed-cash', 2).length, 2, 'the limit holds');


// --- a goal set aside on an account -----------------------------------------
import { accountSplit } from './db.ts';

const aside = makeDb();
migrate(aside);
assert.equal(aside.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version, 5);

saveAccount(aside, { id: 'seed-cash', name: 'Cash', type: 'cash', opening_minor: 2000000 });
assert.deepEqual(accountSplit(aside, 'seed-cash'), {
  balance_minor: 2000000, set_aside_minor: 0, free_minor: 2000000,
}, 'nothing claimed, all of it free');

// Twenty thousand, with ten of it spoken for. The money does not move.
const pot = saveGoal(aside, {
  name: 'Savings', target_minor: 5000000, account_id: 'seed-cash',
});
addToGoal(aside, pot, 1000000);
assert.deepEqual(accountSplit(aside, 'seed-cash'), {
  balance_minor: 2000000, set_aside_minor: 1000000, free_minor: 1000000,
}, 'ten set aside, ten free, balance untouched');

// Two goals on one account add up.
const trip2 = saveGoal(aside, { name: 'Trip', target_minor: 1000000, account_id: 'seed-cash' });
addToGoal(aside, trip2, 250000);
assert.equal(accountSplit(aside, 'seed-cash').set_aside_minor, 1250000);
assert.equal(accountSplit(aside, 'seed-cash').free_minor, 750000);

// A goal on no account claims nothing from anybody.
const loose = saveGoal(aside, { name: 'Someday', target_minor: 9900000 });
addToGoal(aside, loose, 5000000);
assert.equal(accountSplit(aside, 'seed-cash').set_aside_minor, 1250000, 'still only the two');

// Spending comes out of the balance, so what is free shrinks first.
saveTxn(aside, {
  id: uuid(), account_id: 'seed-cash', category_id: 'seed-food',
  amount_minor: 500000, kind: 'expense', date: '2026-12-02', note: '',
});
assert.equal(accountSplit(aside, 'seed-cash').balance_minor, 1500000);
assert.equal(accountSplit(aside, 'seed-cash').free_minor, 250000, 'the goals keep their claim');

// Claiming more than is there goes negative rather than quietly clamping:
// the screen says so in red.
addToGoal(aside, pot, 1000000);
assert.ok(accountSplit(aside, 'seed-cash').free_minor < 0, 'over-claimed, and it shows');

// Moving a goal to another account moves the claim with it.
saveAccount(aside, { name: 'Bank', type: 'bank', opening_minor: 3000000 });
const asideBank = listAccounts(aside).find((a) => a.name === 'Bank')!.id;
saveGoal(aside, { id: pot, name: 'Savings', target_minor: 5000000, account_id: asideBank });
assert.equal(accountSplit(aside, asideBank).set_aside_minor, 2000000, 'the claim followed');
assert.equal(accountSplit(aside, 'seed-cash').set_aside_minor, 250000, 'and left the old one');
assert.equal(listGoals(aside).find((g) => g.id === pot)!.saved_minor, 2000000, 'the pot is intact');

// It all travels.
const phone7 = makeDb();
migrate(phone7);
const withGoals = parseBackup(JSON.stringify(buildBackup(readAll(aside))));
if (!withGoals.ok) throw new Error(withGoals.error);
upsertAll(phone7, withGoals.backup.data);
assert.equal(accountSplit(phone7, asideBank).set_aside_minor, 2000000, 'which account too');


// --- seeing what the goals claim --------------------------------------------
import { accountsWithGoals, totalSetAside } from './db.ts';

// What the report was: 45k on hand, a 5k goal put in, and nothing showing.
const seen = makeDb();
migrate(seen);
saveAccount(seen, { id: 'seed-cash', name: 'Cash', type: 'cash', opening_minor: 4500000 });
const savings = saveGoal(seen, {
  name: 'Savings', target_minor: 500000, account_id: 'seed-cash',
});
addToGoal(seen, savings, 500000);

assert.equal(totalSetAside(seen), 500000, 'the claim exists');
const [cashRow] = accountsWithGoals(seen);
assert.equal(cashRow.balance_minor, 4500000, 'the balance does not move');
assert.equal(cashRow.set_aside_minor, 500000, 'and the list can see the claim');
assert.equal(cashRow.free_minor, 4000000, 'so free is the difference');

// A goal with no account still counts in the total, just not against an account.
const vague = saveGoal(seen, { name: 'Someday', target_minor: 100000 });
addToGoal(seen, vague, 100000);
assert.equal(totalSetAside(seen), 600000, 'every goal counts in the total');
assert.equal(accountsWithGoals(seen)[0].set_aside_minor, 500000, 'only the linked one here');

// Deleting a goal releases its claim.
softDelete(seen, 'goals', savings);
assert.equal(totalSetAside(seen), 100000);
assert.equal(accountsWithGoals(seen)[0].free_minor, 4500000, 'all of it free again');

// --- one entry, whatever shape it is ----------------------------------------
import { deleteEntry, shapeOf, undeleteEntry } from './db.ts';
import { billsDue } from './recurring.ts';

const shapes = makeDb();
migrate(shapes);
const base = { account_id: 'seed-cash', kind: 'expense' as const, date: '2026-12-01', note: 'groceries' };
const halves = [
  { category_id: 'seed-food', amount_minor: 60000 },
  { category_id: null, amount_minor: 40000 },
];
const spentThen = () => monthTotals(shapes, '2026-12').expense;

// A record edited into a split used to stay behind and count twice.
saveTxn(shapes, { ...base, id: 'whole', category_id: 'seed-food', amount_minor: 100000 });
const whole = getTxn(shapes, 'whole')!;
assert.equal(shapeOf(whole), 'record');
const grp = saveSplit(shapes, { ...base, parts: halves });
deleteEntry(shapes, whole);
assert.equal(spentThen(), 100000, 'a record turned into a split counts once');

// And back again: every part goes, not only the one that was open.
const part = getSplit(shapes, grp)[0];
assert.equal(shapeOf(part), 'split');
saveTxn(shapes, { ...base, id: 'again', category_id: 'seed-food', amount_minor: 100000 });
deleteEntry(shapes, part);
assert.equal(spentThen(), 100000, 'a split turned back into a record counts once');
assert.equal(listTxns(shapes, {}).length, 1);

// Deleting any one part takes the split, and undo brings all of it back.
const grp2 = saveSplit(shapes, { ...base, parts: halves });
deleteEntry(shapes, getSplit(shapes, grp2)[1]);
assert.equal(spentThen(), 100000);
undeleteEntry(shapes, { id: `${grp2}:1`, transfer_group: null, split_group: grp2 });
assert.equal(spentThen(), 200000, 'undo returns every part');

// The search reaches a tag, and a tag taken off stops matching.
setTags(shapes, 'again', [saveTag(shapes, 'Baguio')]);
assert.equal(listTxns(shapes, { search: 'bagu' }).length, 1, 'search finds a tag');
setTags(shapes, 'again', []);
assert.equal(listTxns(shapes, { search: 'bagu' }).length, 0);

// --- bills still to come ----------------------------------------------------
const rent = { every: 'month' as const, day: 30, start_date: '2026-01-01', last_run: '2026-11-30', kind: 'expense', amount_minor: 2500000 };
const gym = { every: 'week' as const, day: 1, start_date: '2026-12-01', last_run: '2026-12-21', kind: 'expense', amount_minor: 10000 };
const pay = { ...rent, kind: 'income' };
const owed = billsDue([rent, gym, pay], '2026-12-27');
assert.deepEqual(owed.map((b) => b.dates), [['2026-12-28'], ['2026-12-30']], 'soonest first, income left out');
assert.equal(billsDue([{ ...rent, last_run: '2026-12-30' }], '2026-12-30').length, 0, 'a bill already written is not due');
assert.equal(billsDue([{ ...rent, start_date: '2027-01-01', last_run: null }], '2026-12-27').length, 0, 'next year is not this month');
assert.deepEqual(billsDue([{ ...rent, day: 31, last_run: null }], '2026-02-10')[0].dates, ['2026-02-28'], 'only this month');

// 30k in, 25k rent on the 30th: five days left share 5k, not 30k.
const kept = allowance('2026-12', '2026-12-27', 3000000, 0, 2500000);
assert.equal(kept.left_minor, 3000000);
assert.equal(kept.free_minor, 500000);
assert.equal(kept.per_day_minor, 100000, 'the rent is spoken for');
assert.equal(allowance('2026-12', '2026-12-27', 3000000, 1000000, 2500000).per_day_minor, 0, 'short for the bills');

// --- insights ---------------------------------------------------------------
import { insights } from './insights.ts';

const told = makeDb();
migrate(told);
const says = (today = '2026-12-10') => insights(told, today);
const line = (id: string, today?: string) => says(today).find((n) => n.id === id)?.text;
const eat = (date: string, minor: number, category_id: string | null = 'seed-food') =>
  saveTxn(told, { id: uuid(), account_id: 'seed-cash', category_id, amount_minor: minor, kind: 'expense', date, note: '' });

assert.deepEqual(says(), [], 'nothing logged, nothing to say');

// A first month has no usual to compare with.
eat('2026-12-09', 500000);
assert.ok(!says().some((n) => n.id.startsWith('drift') || n.id === 'pace'), 'no history, no comparison');

// Records from mid-October: that month is not whole, so it is not a baseline.
eat('2026-10-20', 90000);
assert.equal(line('drift:seed-food'), undefined, 'one whole month is not a habit');

// From 1 September: three whole months of 1000, 900 and 1100.
eat('2026-09-01', 100000);
eat('2026-11-05', 110000);
assert.equal(line('drift:seed-food'), 'Food is ₱5,000.00 so far. A whole month is usually ₱1,000.00.');
assert.equal(line('pace'), 'You spent ₱5,000.00 so far, 355% more than by this day last month.');
eat('2026-12-25', 700000);
assert.match(line('pace')!, /₱5,000\.00 so far/, 'a record dated later is not spent yet');
softDelete(told, 'txns', listTxns(told, { from: '2026-12-25' })[0].id);

// Budgets: quiet, then early, then over. Over replaces the line about usual.
setBudget(told, 'seed-food', '2026-12', 1000000);
assert.equal(line('near:seed-food'), undefined, 'half used is fine');
setBudget(told, 'seed-food', '2026-12', 600000);
assert.equal(line('near:seed-food'), 'Food has used 83% of its budget, with 22 days to go.');
setBudget(told, 'seed-food', '2026-12', 400000);
assert.equal(line('over:seed-food'), 'Food is ₱1,000.00 over its budget.');
assert.equal(line('drift:seed-food'), undefined, 'one line per category is enough');

// Two days off is a weekend. Three is a gap, and a rule writing rent is not you.
assert.equal(line('quiet', '2026-12-11'), undefined);
saveTxn(told, { id: 'rec:x:2026-12-12', account_id: 'seed-cash', category_id: null, amount_minor: 100, kind: 'expense', date: '2026-12-12', note: '' });
assert.equal(line('quiet', '2026-12-12'), 'Nothing written down since 9 Dec 2026.');

// Bills against what is free, and their share of income.
saveAccount(told, { id: 'seed-cash', name: 'Cash', type: 'cash', opening_minor: 2000100 });
saveTxn(told, { id: uuid(), account_id: 'seed-cash', category_id: null, amount_minor: 1000000, kind: 'income', date: '2026-12-01', note: '' });
saveRule(told, { id: 'rent', account_id: 'seed-cash', category_id: null, amount_minor: 2500000, kind: 'expense', note: 'Rent', every: 'month', day: 30, start_date: '2026-01-01', last_run: '2026-11-30' });
assert.equal(line('bills'), 'Bills to come are ₱25,000.00. You have ₱22,000.00 free.');
assert.equal(line('repeating'), 'Repeating bills take ₱25,000.00 this month, 250% of what came in.');

// A goal: per month while there are months, the whole rest when there are not.
saveGoal(told, { id: 'pc', name: 'Laptop', target_minor: 1000000, due: '2027-03-15' });
assert.equal(line('goal:pc'), '₱3,334.00 a month gets you Laptop by 15 Mar 2027.', 'rounded up, never short');
saveGoal(told, { id: 'pc', name: 'Laptop', target_minor: 1000000, due: '2026-12-31' });
assert.equal(line('goal:pc'), 'Laptop needs ₱10,000.00 more by 31 Dec 2026.');
saveGoal(told, { id: 'pc', name: 'Laptop', target_minor: 1000000, due: '2026-12-01' });
assert.equal(line('goal:pc'), 'Laptop passed its date with ₱10,000.00 to go.');

const tones = says().map((n) => n.tone === 'warn');
assert.equal(tones.lastIndexOf(true) + 1, tones.filter(Boolean).length, 'warnings come first');

// --- the note picks the category --------------------------------------------
import { budgetsToCopy, categoryForNote } from './db.ts';
import { byDay, dayLabel } from './money.ts';

const noted = makeDb();
migrate(noted);
const [catA, catB] = listCategories(noted, 'expense').map((x) => x.id);
const jot = (note: string, category_id: string | null, date: string, kind: 'expense' | 'income' = 'expense') =>
  saveTxn(noted, { id: uuid(), account_id: 'seed-cash', category_id, amount_minor: 100, kind, date, note });
jot('Jollibee lunch', catA, '2026-12-01');
jot('parent gift', catB, '2026-12-02');
assert.equal(categoryForNote(noted, 'jollibee', 'expense'), catA, 'any case');
assert.equal(categoryForNote(noted, 'Jollibee dinner ', 'expense'), catA, 'the first word is enough');
assert.equal(categoryForNote(noted, 'Jolli', 'expense'), null, 'half a word is not a match');
assert.equal(categoryForNote(noted, 'rent', 'expense'), null, 'nor is the middle of one');
assert.equal(categoryForNote(noted, '', 'expense'), null);
assert.equal(categoryForNote(noted, '%% off', 'expense'), null, 'no wildcards');
assert.equal(categoryForNote(noted, 'Jollibee', 'income'), null, 'income has its own categories');
jot('Jollibee party', catB, '2026-12-05');
assert.equal(categoryForNote(noted, 'Jollibee', 'expense'), catB, 'the latest wins');
assert.equal(categoryForNote(noted, 'Jollibee lunch', 'expense'), catA, 'but the same note wins over that');
softDelete(noted, 'categories', catA);
assert.equal(categoryForNote(noted, 'Jollibee lunch', 'expense'), catB, 'a deleted category is not offered');

// --- records by day ---------------------------------------------------------
const move = { transfer_group: 'g' };
const own = { transfer_group: null };
const cut = byDay([
  { date: '2026-12-02', kind: 'income', amount_minor: 900, ...own },
  { date: '2026-12-02', kind: 'expense', amount_minor: 200, ...own },
  { date: '2026-12-01', kind: 'expense', amount_minor: 500, ...move },
  { date: '2026-12-01', kind: 'expense', amount_minor: 50, ...own },
]);
assert.deepEqual(cut.map((d) => [d.date, d.data.length, d.total_minor]),
  [['2026-12-02', 2, 700], ['2026-12-01', 2, -50]], 'a transfer is listed, not counted');
assert.deepEqual(byDay([]), []);
assert.equal(dayLabel('2026-12-28', '2026-12-28'), 'Today');
assert.equal(dayLabel('2026-12-31', '2027-01-01'), 'Yesterday');
assert.equal(dayLabel('2026-12-28', '2027-01-01'), 'Mon 28 Dec 2026');

// --- copying budgets --------------------------------------------------------
const plan = makeDb();
migrate(plan);
const [bOne, bTwo, bThree] = listCategories(plan, 'expense').map((x) => x.id);
const offered = () => budgetsToCopy(plan, '2026-12').map((b) => b.category_id).sort();
assert.deepEqual(offered(), []);
for (const id of [bOne, bTwo, bThree]) setBudget(plan, id, '2026-11', 5000);
assert.deepEqual(offered(), [bOne, bTwo, bThree].sort());
setBudget(plan, bOne, '2026-12', 9000);
assert.deepEqual(offered(), [bTwo, bThree].sort(), 'one already set is left alone');
setBudget(plan, bTwo, '2026-12', 0);
assert.deepEqual(offered(), [bThree], 'one cleared by hand is not offered again');

console.log('ok — all checks passed (money, backup, SQL, repeats, transfers, upgrade, calendar, breakdown, allowance, rollover, undo, receipts, lock, shortcuts, utang, goals, tags, splits, preview, spans, heatmap, set aside, entries, bills, insights, notes, days, budget copy)');
