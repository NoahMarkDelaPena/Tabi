// Pure logic only. No expo imports, so `npm test` can run this under plain node.

export const SCHEMA = 4; // 4 added people, utang, goals, tags and splits
export const TABLES = ['accounts', 'categories', 'txns', 'budgets', 'recurring',
  'people', 'utang', 'goals', 'tags', 'txn_tags'] as const;
export type TableName = (typeof TABLES)[number];

export type Backup = {
  app: 'tabi';
  schema: number;
  exportedAt: string;
  data: Record<TableName, any[]>;
};

export function buildBackup(data: Record<TableName, any[]>, at = new Date()): Backup {
  return { app: 'tabi', schema: SCHEMA, exportedAt: at.toISOString(), data };
}

export function backupFilename(at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `tabi-${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}.json`;
}

export function countRows(b: Backup): number {
  return TABLES.reduce((n, t) => n + (b.data[t]?.length ?? 0), 0);
}

export type ParseResult =
  | { ok: true; backup: Backup }
  | { ok: false; error: string };

/** Never trust a picked file. Check the shape before writing to the database. */
export function parseBackup(text: string): ParseResult {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'This file is empty.' };
  if (raw.app !== 'tabi') return { ok: false, error: 'This file is not a Tabi backup.' };
  if (typeof raw.schema !== 'number') return { ok: false, error: 'The file has no schema number.' };
  if (raw.schema > SCHEMA) {
    return { ok: false, error: `This file needs a newer Tabi (file ${raw.schema}, app ${SCHEMA}).` };
  }
  if (!raw.data || typeof raw.data !== 'object') return { ok: false, error: 'The file has no data.' };

  for (const t of TABLES) {
    const rows = raw.data[t];
    if (rows === undefined) { raw.data[t] = []; continue; }
    if (!Array.isArray(rows)) return { ok: false, error: `The "${t}" part is damaged.` };
    for (const r of rows) {
      if (!r || typeof r.id !== 'string' || typeof r.updated_at !== 'number') {
        return { ok: false, error: `A row in "${t}" has no id or no date.` };
      }
    }
  }
  return { ok: true, backup: raw as Backup };
}

/** Newest wins. Used by the import, and by the database upsert rule. */
export function pickNewer<T extends { updated_at: number }>(local: T | undefined, incoming: T): T {
  if (!local) return incoming;
  return incoming.updated_at >= local.updated_at ? incoming : local;
}

const esc = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export type CsvTxn = {
  date: string; kind: string; amount_minor: number;
  category_name?: string | null; account_name?: string | null; note?: string;
};

/** One way only. Tabi does not import CSV. */
export function toCsv(txns: CsvTxn[]): string {
  const head = 'date,kind,category,account,amount,note';
  const body = txns.map((t) =>
    [t.date, t.kind, t.category_name ?? '', t.account_name ?? '',
      (t.amount_minor / 100).toFixed(2), t.note ?? ''].map(esc).join(','));
  return [head, ...body].join('\n');
}
