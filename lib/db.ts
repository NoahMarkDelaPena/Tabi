import type { SQLiteDatabase } from 'expo-sqlite';
import { shiftMonth, todayIso } from './money.ts';
import { dueDates, type Rule } from './recurring.ts';

export type Kind = 'expense' | 'income';

export type Account = {
  id: string; name: string; type: string; opening_minor: number;
  updated_at: number; deleted: number;
};
export type Category = {
  id: string; name: string; icon: string; kind: Kind;
  updated_at: number; deleted: number;
};
export type Txn = {
  id: string; account_id: string; category_id: string | null;
  amount_minor: number; kind: Kind; date: string; note: string;
  /** Set on both halves of a transfer. Null on an ordinary record. */
  transfer_group: string | null;
  /** Set on every part of a split record. Null when it stands alone. */
  split_group: string | null;
  updated_at: number; deleted: number;
};
export type Budget = {
  id: string; category_id: string; month: string; amount_minor: number;
  updated_at: number; deleted: number;
};
export type Recurring = Rule & {
  id: string; account_id: string; category_id: string | null;
  amount_minor: number; kind: Kind; note: string;
  updated_at: number; deleted: number;
};

export const uuid = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const now = () => Date.now();

// ---------------------------------------------------------------- migrations

export const MIGRATIONS: ((db: SQLiteDatabase) => void)[] = [
  function v1(db) {
    db.execSync(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        opening_minor INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE categories (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        icon TEXT NOT NULL,
        kind TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE txns (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL,
        category_id TEXT,
        amount_minor INTEGER NOT NULL,
        kind TEXT NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE budgets (
        id TEXT PRIMARY KEY NOT NULL,
        category_id TEXT NOT NULL,
        month TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE INDEX txns_date ON txns (date);
      CREATE INDEX txns_cat ON txns (category_id);
      CREATE INDEX budgets_month ON budgets (month);
    `);

    // ponytail: the seed rows get a fixed id and updated_at = 0. A fixed id
    // means an import onto a fresh install lands on top of the seed instead of
    // making a second "Cash" and a second "Food". updated_at = 0 means any real
    // edit, on any phone, beats the default.
    db.runSync(
      `INSERT INTO accounts (id, name, type, opening_minor, updated_at) VALUES ('seed-cash', 'Cash', 'cash', 0, 0)`,
    );
    const seed: [string, string, Kind][] = [
      ['Food', 'fast-food', 'expense'],
      ['Transport', 'bus', 'expense'],
      ['Bills', 'receipt', 'expense'],
      ['Shopping', 'bag-handle', 'expense'],
      ['Health', 'medkit', 'expense'],
      ['Fun', 'game-controller', 'expense'],
      ['Home', 'home', 'expense'],
      ['Other', 'ellipsis-horizontal', 'expense'],
      ['Salary', 'cash', 'income'],
      ['Gift', 'gift', 'income'],
    ];
    for (const [name, icon, kind] of seed) {
      db.runSync(
        `INSERT INTO categories (id, name, icon, kind, updated_at) VALUES (?, ?, ?, ?, 0)`,
        [`seed-${name.toLowerCase()}`, name, icon, kind],
      );
    }
    db.runSync(`INSERT INTO meta (key, value) VALUES ('currency', '₱')`);
  },

  function v2(db) {
    db.execSync(`
      CREATE TABLE recurring (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL,
        category_id TEXT,
        amount_minor INTEGER NOT NULL,
        kind TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        every TEXT NOT NULL,
        day INTEGER NOT NULL DEFAULT 1,
        start_date TEXT NOT NULL,
        last_run TEXT,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
    `);
  },

  function v3(db) {
    db.execSync(`ALTER TABLE txns ADD COLUMN transfer_group TEXT`);
    db.execSync(`CREATE INDEX txns_transfer ON txns (transfer_group)`);
  },

  function v4(db) {
    db.execSync(`
      -- Utang: a ledger per person. Lending is not spending, so it lives
      -- apart from txns and never touches a month total.
      CREATE TABLE people (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE utang (
        id TEXT PRIMARY KEY NOT NULL,
        person_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX utang_person ON utang (person_id);

      CREATE TABLE goals (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        target_minor INTEGER NOT NULL,
        saved_minor INTEGER NOT NULL DEFAULT 0,
        due TEXT,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE tags (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      -- The id is derived from both sides, so the same pair cannot land twice
      -- and a backup upserts it like every other row.
      CREATE TABLE txn_tags (
        id TEXT PRIMARY KEY NOT NULL,
        txn_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX txn_tags_txn ON txn_tags (txn_id);
      CREATE INDEX txn_tags_tag ON txn_tags (tag_id);
    `);
    // A split is several records sharing a group, the way a transfer is two.
    // Each half carries its own category and amount, so every total that
    // already sums txns keeps working with nothing added to it.
    db.execSync(`ALTER TABLE txns ADD COLUMN split_group TEXT`);
    db.execSync(`CREATE INDEX txns_split ON txns (split_group)`);
  },

  function v5(db) {
    // A goal can sit on an account. The money does not move anywhere: it is
    // the same balance, with part of it spoken for.
    db.execSync(`ALTER TABLE goals ADD COLUMN account_id TEXT`);
  },
];

export function migrate(db: SQLiteDatabase): void {
  db.execSync('PRAGMA journal_mode = WAL');
  const row = db.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  const from = row?.user_version ?? 0;
  for (let i = from; i < MIGRATIONS.length; i++) {
    db.withTransactionSync(() => MIGRATIONS[i](db));
  }
  db.execSync(`PRAGMA user_version = ${MIGRATIONS.length}`);
}

// ponytail: sync API on the JS thread. Fine for a few thousand rows.
// Move to the async API if a list ever stutters.

// ------------------------------------------------------------------- queries

export const listAccounts = (db: SQLiteDatabase) =>
  db.getAllSync<Account>(`SELECT * FROM accounts WHERE deleted = 0 ORDER BY name`);

export const listCategories = (db: SQLiteDatabase, kind?: Kind) =>
  kind
    ? db.getAllSync<Category>(
        `SELECT * FROM categories WHERE deleted = 0 AND kind = ? ORDER BY name`, [kind])
    : db.getAllSync<Category>(
        `SELECT * FROM categories WHERE deleted = 0 ORDER BY kind DESC, name`);

export const getAccount = (db: SQLiteDatabase, id: string) =>
  db.getFirstSync<Account>(`SELECT * FROM accounts WHERE id = ?`, [id]);

/** Adds an account when `id` is left out, and edits it when it is given. */
export function saveAccount(db: SQLiteDatabase, a: {
  id?: string; name: string; type: string; opening_minor: number;
}) {
  db.runSync(
    `INSERT INTO accounts (id, name, type, opening_minor, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, type = excluded.type,
       opening_minor = excluded.opening_minor, updated_at = excluded.updated_at, deleted = 0`,
    [a.id ?? uuid(), a.name.trim(), a.type, a.opening_minor, now()],
  );
}

/**
 * The amounts you log again and again for a category. Jeepney fare is always
 * the same number, and typing it fifty times a month is the friction that
 * kills a budget app.
 *
 * ponytail: only amounts used more than once. A one-off is noise, and a row
 * of noise is worse than an empty row.
 */
export function commonAmounts(
  db: SQLiteDatabase, kind: Kind, categoryId: string | null, limit = 4,
): number[] {
  if (!categoryId) return [];
  return db.getAllSync<{ amount_minor: number }>(
    `SELECT amount_minor, COUNT(*) AS used
     FROM txns
     WHERE deleted = 0 AND transfer_group IS NULL AND kind = ? AND category_id = ?
     GROUP BY amount_minor
     HAVING used > 1
     ORDER BY used DESC, MAX(date) DESC
     LIMIT ?`,
    [kind, categoryId, limit],
  ).map((r) => r.amount_minor);
}

/** What one day cost. Transfers moved money, so they are not in it. */
export function daySpend(db: SQLiteDatabase, date: string): number {
  const row = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(amount_minor), 0) AS total
     FROM txns
     WHERE deleted = 0 AND transfer_group IS NULL AND kind = 'expense' AND date = ?`,
    [date],
  );
  return row?.total ?? 0;
}

/**
 * The category you gave this shop last time. A receipt knows the name of the
 * shop, and you have almost certainly logged it before.
 */
export function guessCategory(db: SQLiteDatabase, merchant: string | null): string | null {
  if (!merchant) return null;
  // The whole name first, then the first word: a note saying "Super8" should
  // still match a receipt headed "SUPER8 GROCERY WAREHOUSE".
  const tries = [merchant, merchant.split(/\s+/)[0]].filter((t) => t.length >= 3);
  for (const text of tries) {
    const row = db.getFirstSync<{ category_id: string }>(
      `SELECT category_id FROM txns
       WHERE deleted = 0 AND transfer_group IS NULL AND category_id IS NOT NULL
         AND note LIKE ?
       ORDER BY date DESC, updated_at DESC LIMIT 1`,
      [`%${text}%`],
    );
    if (row?.category_id) return row.category_id;
  }
  return null;
}

/**
 * The category you filed this under last time, going by the note. Whole words
 * only, because it runs while you type: "rent" must not find "parent gift".
 * The same note wins over one that only starts with the same word.
 */
export function categoryForNote(db: SQLiteDatabase, note: string, kind: Kind): string | null {
  const text = note.trim();
  const word = text.split(/\s+/)[0];
  if (word.length < 2) return null;
  return db.getFirstSync<{ category_id: string }>(
    `SELECT t.category_id FROM txns t JOIN categories c ON c.id = t.category_id
     WHERE t.deleted = 0 AND c.deleted = 0 AND t.transfer_group IS NULL AND t.kind = ?
       AND substr(t.note || ' ', 1, length(?) + 1) = ? || ' ' COLLATE NOCASE
     ORDER BY (t.note = ? COLLATE NOCASE) DESC, t.date DESC, t.updated_at DESC LIMIT 1`,
    [kind, word, word, text],
  )?.category_id ?? null;
}

/** The category you used last for this kind. The add screen starts there. */
export const lastUsedCategory = (db: SQLiteDatabase, kind: Kind): string | null =>
  db.getFirstSync<{ category_id: string }>(
    `SELECT category_id FROM txns
     WHERE deleted = 0 AND kind = ? AND category_id IS NOT NULL AND transfer_group IS NULL
     ORDER BY date DESC, updated_at DESC LIMIT 1`,
    [kind],
  )?.category_id ?? null;

export function addCategory(db: SQLiteDatabase, name: string, kind: Kind, icon = 'pricetag') {
  db.runSync(
    `INSERT INTO categories (id, name, icon, kind, updated_at) VALUES (?, ?, ?, ?, ?)`,
    [uuid(), name.trim(), icon, kind, now()],
  );
}

/** Soft delete. The row stays, so a backup file can carry the delete. */
export function softDelete(db: SQLiteDatabase, table: TableName, id: string) {
  db.runSync(`UPDATE ${table} SET deleted = 1, updated_at = ? WHERE id = ?`, [now(), id]);
}

/** Puts back what softDelete hid. The row never left, so this is a flag flip. */
export function undelete(db: SQLiteDatabase, table: TableName, id: string) {
  db.runSync(`UPDATE ${table} SET deleted = 0, updated_at = ? WHERE id = ?`, [now(), id]);
}

/** Both halves of a transfer come back together, the same way they went. */
export function undeleteTransfer(db: SQLiteDatabase, group: string) {
  db.runSync(`UPDATE txns SET deleted = 0, updated_at = ? WHERE transfer_group = ?`, [now(), group]);
}

export type TxnRow = Txn & { category_name: string | null; icon: string | null; account_name: string };

export function listTxns(
  db: SQLiteDatabase,
  opts: { month?: string; kind?: Kind; search?: string; limit?: number; categoryId?: string; tagId?: string;
    from?: string; to?: string } = {},
): TxnRow[] {
  const where = ['t.deleted = 0'];
  const args: (string | number)[] = [];
  if (opts.month) { where.push(`t.date LIKE ?`); args.push(`${opts.month}-%`); }
  if (opts.from) { where.push(`t.date >= ?`); args.push(opts.from); }
  if (opts.to) { where.push(`t.date <= ?`); args.push(opts.to); }
  if (opts.kind) { where.push(`t.kind = ?`); args.push(opts.kind); }
  if (opts.categoryId) { where.push(`t.category_id = ?`); args.push(opts.categoryId); }
  if (opts.tagId) {
    where.push(`EXISTS (SELECT 1 FROM txn_tags x WHERE x.txn_id = t.id AND x.tag_id = ? AND x.deleted = 0)`);
    args.push(opts.tagId);
  }
  if (opts.search?.trim()) {
    where.push(`(t.note LIKE ? OR c.name LIKE ? OR EXISTS (
      SELECT 1 FROM txn_tags x JOIN tags g ON g.id = x.tag_id
      WHERE x.txn_id = t.id AND x.deleted = 0 AND g.deleted = 0 AND g.name LIKE ?))`);
    const q = `%${opts.search.trim()}%`;
    args.push(q, q, q);
  }
  const limit = opts.limit ? `LIMIT ${opts.limit}` : '';
  return db.getAllSync<TxnRow>(
    `SELECT t.*, c.name AS category_name, c.icon AS icon, a.name AS account_name
     FROM txns t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN accounts a ON a.id = t.account_id
     WHERE ${where.join(' AND ')}
     ORDER BY t.date DESC, t.updated_at DESC ${limit}`,
    args,
  );
}

export const getTxn = (db: SQLiteDatabase, id: string) =>
  db.getFirstSync<Txn>(`SELECT * FROM txns WHERE id = ?`, [id]);

/** An ordinary record. A transfer goes through saveTransfer instead. */
export function saveTxn(db: SQLiteDatabase, t: Omit<Txn, 'updated_at' | 'deleted' | 'transfer_group' | 'split_group'>) {
  db.runSync(
    `INSERT INTO txns (id, account_id, category_id, amount_minor, kind, date, note, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       account_id = excluded.account_id, category_id = excluded.category_id,
       amount_minor = excluded.amount_minor, kind = excluded.kind,
       date = excluded.date, note = excluded.note, updated_at = excluded.updated_at`,
    [t.id, t.account_id, t.category_id, t.amount_minor, t.kind, t.date, t.note, now()],
  );
}

/** A transfer moves money, it does not make or spend it, so it is left out. */
export function monthTotals(db: SQLiteDatabase, month: string) {
  const row = db.getFirstSync<{ expense: number; income: number }>(
    `SELECT
       COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_minor END), 0) AS expense,
       COALESCE(SUM(CASE WHEN kind = 'income'  THEN amount_minor END), 0) AS income
     FROM txns
     WHERE deleted = 0 AND transfer_group IS NULL AND date LIKE ?`,
    [`${month}-%`],
  );
  return row ?? { expense: 0, income: 0 };
}

export type SpendRow = {
  category_id: string | null;
  name: string;
  icon: string | null;
  total_minor: number;
  count: number;
};

/**
 * Where the month went: one row per category, biggest first.
 * Transfers are left out — they moved money, they did not spend it. Records
 * with no category fall into one bucket of their own rather than vanishing.
 */
export function spendByCategory(
  db: SQLiteDatabase, span: { from: string; to: string }, kind: Kind = 'expense',
): SpendRow[] {
  return db.getAllSync<SpendRow>(
    `SELECT t.category_id AS category_id,
            COALESCE(c.name, 'No category') AS name,
            c.icon AS icon,
            SUM(t.amount_minor) AS total_minor,
            COUNT(*) AS count
     FROM txns t
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.deleted = 0 AND t.transfer_group IS NULL
       AND t.kind = ? AND t.date >= ? AND t.date <= ?
     GROUP BY t.category_id
     ORDER BY total_minor DESC, name`,
    [kind, span.from, span.to],
  );
}

export type BudgetRow = {
  category_id: string; name: string; icon: string;
  /** What you can spend: the budget you set, plus anything rolled over. */
  amount_minor: number; spent_minor: number; budget_id: string | null;
  /** The part of amount_minor that came from last month. */
  rolled_minor: number;
  /** The budget as you set it, before any rollover. */
  set_minor: number;
};

/**
 * Budgets for a month, with what each category has spent.
 *
 * With `rollover`, whatever a category did not spend last month is added to
 * this month. ponytail: one month back, not a chain. A year of leftovers
 * compounding is a different feature, and nobody has asked for it.
 */
export function listBudgets(db: SQLiteDatabase, month: string, rollover = false): BudgetRow[] {
  const rows = budgetRows(db, month);
  if (!rollover) return rows;

  const leftovers = new Map<string, number>();
  for (const p of budgetRows(db, shiftMonth(month, -1))) {
    if (p.amount_minor > 0) {
      leftovers.set(p.category_id, Math.max(0, p.amount_minor - p.spent_minor));
    }
  }
  return rows.map((r) => {
    // Nothing rolls into a category you have not budgeted for this month.
    const rolled = r.set_minor > 0 ? (leftovers.get(r.category_id) ?? 0) : 0;
    return { ...r, rolled_minor: rolled, amount_minor: r.set_minor + rolled };
  });
}

function budgetRows(db: SQLiteDatabase, month: string): BudgetRow[] {
  return db.getAllSync<BudgetRow>(
    `SELECT c.id AS category_id, c.name, c.icon,
            COALESCE(b.amount_minor, 0) AS amount_minor,
            COALESCE(b.amount_minor, 0) AS set_minor,
            0 AS rolled_minor,
            b.id AS budget_id,
            COALESCE((SELECT SUM(t.amount_minor) FROM txns t
                      WHERE t.deleted = 0 AND t.kind = 'expense'
                        AND t.category_id = c.id AND t.date LIKE ?), 0) AS spent_minor
     FROM categories c
     LEFT JOIN budgets b ON b.category_id = c.id AND b.month = ? AND b.deleted = 0
     WHERE c.deleted = 0 AND c.kind = 'expense'
     ORDER BY (COALESCE(b.amount_minor, 0) = 0), c.name`,
    [`${month}-%`, month],
  );
}

/** ponytail: the id is derived, so one category+month can only have one row.
 *  That removes the need for a second unique key during an import. */
export const budgetId = (categoryId: string, month: string) => `${categoryId}|${month}`;

export function setBudget(db: SQLiteDatabase, categoryId: string, month: string, minor: number) {
  db.runSync(
    `INSERT INTO budgets (id, category_id, month, amount_minor, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       amount_minor = excluded.amount_minor, updated_at = excluded.updated_at, deleted = 0`,
    [budgetId(categoryId, month), categoryId, month, minor, now()],
  );
}

/**
 * Last month's budgets that this month has no answer for. One you cleared by
 * hand still has its row, so it is not offered again.
 */
export function budgetsToCopy(db: SQLiteDatabase, month: string): BudgetRow[] {
  const answered = new Set(
    budgetRows(db, month).filter((b) => b.budget_id).map((b) => b.category_id),
  );
  return budgetRows(db, shiftMonth(month, -1))
    .filter((b) => b.set_minor > 0 && !answered.has(b.category_id));
}

export function accountBalances(db: SQLiteDatabase) {
  return db.getAllSync<{ id: string; name: string; type: string; balance_minor: number }>(
    `SELECT a.id, a.name, a.type,
            a.opening_minor + COALESCE((
              SELECT SUM(CASE WHEN t.kind = 'income' THEN t.amount_minor ELSE -t.amount_minor END)
              FROM txns t WHERE t.deleted = 0 AND t.account_id = a.id), 0) AS balance_minor
     FROM accounts a WHERE a.deleted = 0 ORDER BY a.name`,
  );
}

export const getMeta = (db: SQLiteDatabase, key: string, fallback = '') =>
  db.getFirstSync<{ value: string }>(`SELECT value FROM meta WHERE key = ?`, [key])?.value ?? fallback;

export const setMeta = (db: SQLiteDatabase, key: string, value: string) =>
  db.runSync(`INSERT INTO meta (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [key, value]);

// ----------------------------------------------------------------- transfers

/**
 * A transfer is two records that share a group: money leaves one account and
 * arrives in the other. Both ids come from the group, so saving the same
 * transfer again edits it instead of making a second pair.
 *
 * ponytail: a transfer is edited by deleting it and writing it again. Editing
 * two rows in place needs a screen that knows about both halves, and nobody
 * has asked for it.
 */
export function saveTransfer(db: SQLiteDatabase, t: {
  group?: string; from_id: string; to_id: string;
  amount_minor: number; date: string; note: string;
}): string {
  const group = t.group ?? uuid();
  // The note stays the note you typed. Each half already shows its own account,
  // so the pair reads as "out of Cash" and "into Bank" with nothing parsed.
  const note = t.note.trim();

  const leg = (id: string, accountId: string, kind: Kind) =>
    db.runSync(
      `INSERT INTO txns (id, account_id, category_id, amount_minor, kind, date, note,
                         transfer_group, updated_at, deleted)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT(id) DO UPDATE SET
         account_id = excluded.account_id, amount_minor = excluded.amount_minor,
         date = excluded.date, note = excluded.note,
         updated_at = excluded.updated_at, deleted = 0`,
      [id, accountId, t.amount_minor, kind, t.date, note, group, now()],
    );


  db.withTransactionSync(() => {
    leg(`${group}:out`, t.from_id, 'expense');
    leg(`${group}:in`, t.to_id, 'income');
  });
  return group;
}

/** Both halves of a transfer, so the add screen can show it again. */
export function getTransfer(db: SQLiteDatabase, group: string) {
  const legs = db.getAllSync<Txn>(
    `SELECT * FROM txns WHERE transfer_group = ? AND deleted = 0`, [group],
  );
  const out = legs.find((l) => l.kind === 'expense');
  const into = legs.find((l) => l.kind === 'income');
  if (!out || !into) return null;
  return {
    group,
    from_id: out.account_id,
    to_id: into.account_id,
    amount_minor: out.amount_minor,
    date: out.date,
    note: out.note,
  };
}

/** Both halves go together. Half a transfer would break both balances. */
export function deleteTransfer(db: SQLiteDatabase, group: string) {
  db.runSync(`UPDATE txns SET deleted = 1, updated_at = ? WHERE transfer_group = ?`, [now(), group]);
}

// ----------------------------------------------------------------- recurring

export const listRules = (db: SQLiteDatabase) =>
  db.getAllSync<Recurring>(
    `SELECT r.*, c.name AS category_name, c.icon AS icon
     FROM recurring r LEFT JOIN categories c ON c.id = r.category_id
     WHERE r.deleted = 0 ORDER BY r.every, r.day`,
  ) as (Recurring & { category_name: string | null; icon: string | null })[];

export function saveRule(db: SQLiteDatabase, r: Omit<Recurring, 'updated_at' | 'deleted' | 'last_run'> & { last_run?: string | null }) {
  db.runSync(
    `INSERT INTO recurring (id, account_id, category_id, amount_minor, kind, note,
                            every, day, start_date, last_run, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       account_id = excluded.account_id, category_id = excluded.category_id,
       amount_minor = excluded.amount_minor, kind = excluded.kind, note = excluded.note,
       every = excluded.every, day = excluded.day, start_date = excluded.start_date,
       updated_at = excluded.updated_at, deleted = 0`,
    [r.id, r.account_id, r.category_id, r.amount_minor, r.kind, r.note,
      r.every, r.day, r.start_date, r.last_run ?? null, now()],
  );
}

/**
 * Makes the records that each rule owes, up to today. Safe to call at every
 * launch: the record id is made from the rule and the date, and the insert
 * does nothing when that id is already there. Therefore a second run adds
 * nothing, and a record you edited or deleted by hand stays as you left it.
 */
export function runRecurring(db: SQLiteDatabase, today = todayIso()): number {
  const rules = db.getAllSync<Recurring>(`SELECT * FROM recurring WHERE deleted = 0`);
  let made = 0;
  db.withTransactionSync(() => {
    for (const rule of rules) {
      const dates = dueDates(rule, today);
      for (const date of dates) {
        const result = db.runSync(
          `INSERT INTO txns (id, account_id, category_id, amount_minor, kind, date, note, updated_at, deleted)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
           ON CONFLICT(id) DO NOTHING`,
          [`rec:${rule.id}:${date}`, rule.account_id, rule.category_id,
            rule.amount_minor, rule.kind, date, rule.note, now()],
        );
        made += result.changes;
      }
      if (dates.length) {
        db.runSync(`UPDATE recurring SET last_run = ?, updated_at = ? WHERE id = ?`,
          [dates[dates.length - 1], now(), rule.id]);
      }
    }
  });
  return made;
}

// --------------------------------------------------------- backup read/write

export const TABLES = ['accounts', 'categories', 'txns', 'budgets', 'recurring',
  'people', 'utang', 'goals', 'tags', 'txn_tags'] as const;
export type TableName = (typeof TABLES)[number];

export function readAll(db: SQLiteDatabase): Record<TableName, any[]> {
  const out = {} as Record<TableName, any[]>;
  for (const t of TABLES) out[t] = db.getAllSync(`SELECT * FROM ${t}`);
  return out;
}

const COLUMNS: Record<TableName, string[]> = {
  accounts: ['id', 'name', 'type', 'opening_minor', 'updated_at', 'deleted'],
  categories: ['id', 'name', 'icon', 'kind', 'updated_at', 'deleted'],
  txns: ['id', 'account_id', 'category_id', 'amount_minor', 'kind', 'date', 'note',
    'transfer_group', 'split_group', 'updated_at', 'deleted'],
  budgets: ['id', 'category_id', 'month', 'amount_minor', 'updated_at', 'deleted'],
  recurring: ['id', 'account_id', 'category_id', 'amount_minor', 'kind', 'note',
    'every', 'day', 'start_date', 'last_run', 'updated_at', 'deleted'],
  people: ['id', 'name', 'updated_at', 'deleted'],
  utang: ['id', 'person_id', 'kind', 'amount_minor', 'date', 'note', 'updated_at', 'deleted'],
  goals: ['id', 'name', 'target_minor', 'saved_minor', 'due', 'account_id', 'updated_at', 'deleted'],
  tags: ['id', 'name', 'updated_at', 'deleted'],
  txn_tags: ['id', 'txn_id', 'tag_id', 'updated_at', 'deleted'],
};

/**
 * Writes rows from a backup file. The newest row wins, so the same file can be
 * imported two times with no damage, and files can arrive in any order.
 */
export function upsertAll(db: SQLiteDatabase, data: Record<TableName, any[]>): number {
  let written = 0;
  db.withTransactionSync(() => {
    for (const table of TABLES) {
      for (const row of data[table] ?? []) {
        const cols = COLUMNS[table];
        const set = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
        const r = db.runSync(
          `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
           ON CONFLICT(id) DO UPDATE SET ${set}
           WHERE excluded.updated_at >= ${table}.updated_at`,
          cols.map((c) => row[c] ?? null),
        );
        written += r.changes;
      }
    }
  });
  return written;
}

// --------------------------------------------------------------------- utang

/** What a ledger entry does to the balance between you and one person. */
export type UtangKind = 'lent' | 'repaid_to_me' | 'borrowed' | 'repaid_by_me';

/**
 * Positive means they owe you more. The sign comes from the kind, so an
 * entry can never disagree with itself.
 */
export const UTANG_SIGN: Record<UtangKind, 1 | -1> = {
  lent: 1,
  repaid_to_me: -1,
  borrowed: -1,
  repaid_by_me: 1,
};

export const utangDelta = (kind: UtangKind, amount_minor: number) =>
  UTANG_SIGN[kind] * Math.abs(amount_minor);

export type Person = {
  id: string; name: string; updated_at: number; deleted: number;
};
export type Utang = {
  id: string; person_id: string; kind: UtangKind; amount_minor: number;
  date: string; note: string; updated_at: number; deleted: number;
};
export type PersonRow = Person & { balance_minor: number; entries: number };

const BALANCE = `SUM(CASE u.kind
      WHEN 'lent' THEN u.amount_minor
      WHEN 'repaid_by_me' THEN u.amount_minor
      ELSE -u.amount_minor END)`;

/** Everyone with an open balance first, then the settled ones. */
export function listPeople(db: SQLiteDatabase): PersonRow[] {
  return db.getAllSync<PersonRow>(
    `SELECT p.*,
            COALESCE((SELECT ${BALANCE} FROM utang u
                      WHERE u.person_id = p.id AND u.deleted = 0), 0) AS balance_minor,
            COALESCE((SELECT COUNT(*) FROM utang u
                      WHERE u.person_id = p.id AND u.deleted = 0), 0) AS entries
     FROM people p
     WHERE p.deleted = 0
     ORDER BY (balance_minor = 0), ABS(balance_minor) DESC, p.name`,
  );
}

export const listUtang = (db: SQLiteDatabase, personId: string) =>
  db.getAllSync<Utang>(
    `SELECT * FROM utang WHERE person_id = ? AND deleted = 0
     ORDER BY date DESC, updated_at DESC`, [personId],
  );

export function savePerson(db: SQLiteDatabase, p: { id?: string; name: string }) {
  const id = p.id ?? uuid();
  db.runSync(
    `INSERT INTO people (id, name, updated_at, deleted) VALUES (?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name,
       updated_at = excluded.updated_at, deleted = 0`,
    [id, p.name.trim(), now()],
  );
  return id;
}

export function saveUtang(db: SQLiteDatabase, u: {
  id?: string; person_id: string; kind: UtangKind;
  amount_minor: number; date: string; note?: string;
}) {
  db.runSync(
    `INSERT INTO utang (id, person_id, kind, amount_minor, date, note, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       person_id = excluded.person_id, kind = excluded.kind,
       amount_minor = excluded.amount_minor, date = excluded.date,
       note = excluded.note, updated_at = excluded.updated_at, deleted = 0`,
    [u.id ?? uuid(), u.person_id, u.kind, Math.abs(u.amount_minor), u.date, u.note ?? '', now()],
  );
}

/** One entry that brings the balance to nothing, whichever way it leaned. */
export function settlePerson(db: SQLiteDatabase, personId: string, date: string) {
  const person = listPeople(db).find((p) => p.id === personId);
  if (!person || person.balance_minor === 0) return;
  saveUtang(db, {
    person_id: personId,
    kind: person.balance_minor > 0 ? 'repaid_to_me' : 'repaid_by_me',
    amount_minor: Math.abs(person.balance_minor),
    date,
    note: 'Settled up',
  });
}

/** What you are owed, and what you owe, across everyone. */
export function utangTotals(db: SQLiteDatabase) {
  const people = listPeople(db);
  return {
    owed_to_you: people.filter((p) => p.balance_minor > 0)
      .reduce((n, p) => n + p.balance_minor, 0),
    you_owe: people.filter((p) => p.balance_minor < 0)
      .reduce((n, p) => n - p.balance_minor, 0),
  };
}

// --------------------------------------------------------------------- goals

export type Goal = {
  id: string; name: string; target_minor: number; saved_minor: number;
  due: string | null;
  /** Which account the money is sitting in, if you said. */
  account_id: string | null;
  updated_at: number; deleted: number;
};

export const listGoals = (db: SQLiteDatabase) =>
  db.getAllSync<Goal>(
    `SELECT * FROM goals WHERE deleted = 0
     ORDER BY (saved_minor >= target_minor), COALESCE(due, '9999'), name`,
  );

export function saveGoal(db: SQLiteDatabase, g: {
  id?: string; name: string; target_minor: number; saved_minor?: number;
  due?: string | null; account_id?: string | null;
}) {
  const id = g.id ?? uuid();
  db.runSync(
    `INSERT INTO goals (id, name, target_minor, saved_minor, due, account_id, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, target_minor = excluded.target_minor,
       due = excluded.due, account_id = excluded.account_id,
       updated_at = excluded.updated_at, deleted = 0`,
    [id, g.name.trim(), g.target_minor, g.saved_minor ?? 0, g.due ?? null,
      g.account_id ?? null, now()],
  );
  return id;
}

/** ponytail: a running total, not a list of deposits. Nobody has asked to see
 *  the history of a goal, and a number you can nudge is the whole feature. */
export function addToGoal(db: SQLiteDatabase, id: string, minor: number) {
  db.runSync(
    `UPDATE goals SET saved_minor = MAX(0, saved_minor + ?), updated_at = ? WHERE id = ?`,
    [minor, now(), id],
  );
}

// ---------------------------------------------------------------------- tags

export type Tag = { id: string; name: string; updated_at: number; deleted: number };

export const listTags = (db: SQLiteDatabase) =>
  db.getAllSync<Tag>(`SELECT * FROM tags WHERE deleted = 0 ORDER BY name`);

export function saveTag(db: SQLiteDatabase, name: string) {
  const clean = name.trim();
  const already = db.getFirstSync<{ id: string }>(
    `SELECT id FROM tags WHERE deleted = 0 AND name = ? COLLATE NOCASE`, [clean],
  );
  if (already) return already.id;
  const id = uuid();
  db.runSync(`INSERT INTO tags (id, name, updated_at, deleted) VALUES (?, ?, ?, 0)`,
    [id, clean, now()]);
  return id;
}

export const tagsOf = (db: SQLiteDatabase, txnId: string) =>
  db.getAllSync<Tag>(
    `SELECT t.* FROM tags t JOIN txn_tags x ON x.tag_id = t.id
     WHERE x.txn_id = ? AND x.deleted = 0 AND t.deleted = 0 ORDER BY t.name`,
    [txnId],
  );

/** Replaces the whole set for one record, so the screen can just hand it over. */
export function setTags(db: SQLiteDatabase, txnId: string, tagIds: string[]) {
  db.withTransactionSync(() => {
    db.runSync(`UPDATE txn_tags SET deleted = 1, updated_at = ? WHERE txn_id = ?`, [now(), txnId]);
    for (const tagId of tagIds) {
      db.runSync(
        `INSERT INTO txn_tags (id, txn_id, tag_id, updated_at, deleted) VALUES (?, ?, ?, ?, 0)
         ON CONFLICT(id) DO UPDATE SET deleted = 0, updated_at = excluded.updated_at`,
        [`${txnId}|${tagId}`, txnId, tagId, now()],
      );
    }
  });
}

// -------------------------------------------------------------------- splits

export type SplitPart = { category_id: string | null; amount_minor: number };

/**
 * One receipt across several categories, as several records sharing a group —
 * the same shape as a transfer.
 *
 * Every total in the app already sums txns, so a split needs nothing added to
 * any of them. A parent row with children underneath would have been counted
 * twice by every one.
 */
export function saveSplit(db: SQLiteDatabase, s: {
  group?: string; account_id: string; kind: Kind; date: string; note: string;
  parts: SplitPart[];
}): string {
  const group = s.group ?? uuid();
  db.withTransactionSync(() => {
    // Parts can be removed between edits, so clear the group and write it
    // again. A dropped part also loses its group: left in it, undoing a later
    // delete of the split would bring back a part you took out on purpose.
    db.runSync(
      `UPDATE txns SET deleted = 1, split_group = NULL, updated_at = ? WHERE split_group = ?`,
      [now(), group],
    );
    s.parts.forEach((part, i) => {
      db.runSync(
        `INSERT INTO txns (id, account_id, category_id, amount_minor, kind, date, note,
                           transfer_group, split_group, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0)
         ON CONFLICT(id) DO UPDATE SET
           account_id = excluded.account_id, category_id = excluded.category_id,
           amount_minor = excluded.amount_minor, kind = excluded.kind,
           date = excluded.date, note = excluded.note,
           split_group = excluded.split_group,
           updated_at = excluded.updated_at, deleted = 0`,
        [`${group}:${i}`, s.account_id, part.category_id, Math.abs(part.amount_minor),
          s.kind, s.date, s.note, group, now()],
      );
    });
  });
  return group;
}

export const getSplit = (db: SQLiteDatabase, group: string) =>
  db.getAllSync<Txn>(
    `SELECT * FROM txns WHERE split_group = ? AND deleted = 0 ORDER BY id`, [group],
  );

/** The parts of a split go together: half a receipt is not a record. */
export function deleteSplit(db: SQLiteDatabase, group: string) {
  db.runSync(`UPDATE txns SET deleted = 1, updated_at = ? WHERE split_group = ?`, [now(), group]);
}

export function undeleteSplit(db: SQLiteDatabase, group: string) {
  db.runSync(`UPDATE txns SET deleted = 0, updated_at = ? WHERE split_group = ?`, [now(), group]);
}

// ------------------------------------------------------------------- entries

type Entry = Pick<Txn, 'id' | 'transfer_group' | 'split_group'>;

/** One thing you logged is one row, two halves or several parts. */
export const shapeOf = (t: Entry) =>
  t.transfer_group ? 'transfer' : t.split_group ? 'split' : 'record';

/**
 * Deletes everything one entry is made of. Also the last step of an edit that
 * changes the shape: a record that becomes a split is new rows, and the old
 * row left behind would be counted a second time.
 */
export function deleteEntry(db: SQLiteDatabase, t: Entry) {
  if (t.transfer_group) deleteTransfer(db, t.transfer_group);
  else if (t.split_group) deleteSplit(db, t.split_group);
  else softDelete(db, 'txns', t.id);
}

export function undeleteEntry(db: SQLiteDatabase, t: Entry) {
  if (t.transfer_group) undeleteTransfer(db, t.transfer_group);
  else if (t.split_group) undeleteSplit(db, t.split_group);
  else undelete(db, 'txns', t.id);
}

/**
 * What an import would do, without doing it. Same rule as upsertAll: a row
 * wins when it is at least as new as the one already here.
 */
export function previewImport(db: SQLiteDatabase, data: Record<TableName, any[]>) {
  let added = 0, updated = 0, unchanged = 0;
  for (const table of TABLES) {
    for (const row of data[table] ?? []) {
      const here = db.getFirstSync<{ updated_at: number }>(
        `SELECT updated_at FROM ${table} WHERE id = ?`, [row.id],
      );
      if (!here) added += 1;
      else if ((row.updated_at ?? 0) > here.updated_at) updated += 1;
      else unchanged += 1;
    }
  }
  return { added, updated, unchanged };
}

/** Every day in a span that cost something. The heatmap reads this. */
export function dailySpend(db: SQLiteDatabase, from: string, to: string) {
  return db.getAllSync<{ date: string; total_minor: number }>(
    `SELECT date, SUM(amount_minor) AS total_minor
     FROM txns
     WHERE deleted = 0 AND transfer_group IS NULL AND kind = 'expense'
       AND date >= ? AND date <= ?
     GROUP BY date`,
    [from, to],
  );
}

/** Adds a category, or edits one when `id` is given. */
export function saveCategory(db: SQLiteDatabase, cat: {
  id?: string; name: string; icon: string; kind: Kind;
}) {
  const id = cat.id ?? uuid();
  db.runSync(
    `INSERT INTO categories (id, name, icon, kind, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, icon = excluded.icon, kind = excluded.kind,
       updated_at = excluded.updated_at, deleted = 0`,
    [id, cat.name.trim(), cat.icon, cat.kind, now()],
  );
  return id;
}

/** What went through one account, newest first. */
export const accountTxns = (db: SQLiteDatabase, accountId: string, limit = 200) =>
  db.getAllSync<TxnRow>(
    `SELECT t.*, c.name AS category_name, c.icon AS icon, a.name AS account_name
     FROM txns t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN accounts a ON a.id = t.account_id
     WHERE t.deleted = 0 AND t.account_id = ?
     ORDER BY t.date DESC, t.updated_at DESC
     LIMIT ?`,
    [accountId, limit],
  );

/**
 * What is spoken for on an account, and what is actually free.
 *
 * Money set aside for a goal does not go anywhere — it is the same balance
 * with a label on part of it. ponytail: a sum, not a second ledger. Moving it
 * for real would mean an account per goal and a transfer every time you saved
 * a hundred pesos.
 */
export function accountSplit(db: SQLiteDatabase, accountId: string) {
  const balance = accountBalances(db).find((a) => a.id === accountId)?.balance_minor ?? 0;
  const row = db.getFirstSync<{ set_aside: number }>(
    `SELECT COALESCE(SUM(saved_minor), 0) AS set_aside
     FROM goals WHERE deleted = 0 AND account_id = ?`,
    [accountId],
  );
  const set_aside_minor = row?.set_aside ?? 0;
  return {
    balance_minor: balance,
    set_aside_minor,
    free_minor: balance - set_aside_minor,
  };
}

/** Everything claimed by goals, across every account and none. */
export function totalSetAside(db: SQLiteDatabase) {
  const row = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(saved_minor), 0) AS total FROM goals WHERE deleted = 0`,
  );
  return row?.total ?? 0;
}

/** Each account with what its goals claim, for the list in More. */
export function accountsWithGoals(db: SQLiteDatabase) {
  return accountBalances(db).map((a) => {
    const row = db.getFirstSync<{ set_aside: number }>(
      `SELECT COALESCE(SUM(saved_minor), 0) AS set_aside
       FROM goals WHERE deleted = 0 AND account_id = ?`,
      [a.id],
    );
    const set_aside_minor = row?.set_aside ?? 0;
    return { ...a, set_aside_minor, free_minor: a.balance_minor - set_aside_minor };
  });
}
