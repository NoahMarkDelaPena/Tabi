import { Directory, File, Paths } from 'expo-file-system';

/**
 * The last few exports, kept inside the app.
 *
 * A reminder tells you to export; this means a bad import is not the end of
 * the world either, because the file from before it is still here.
 *
 * ponytail: three files. They are small, and nobody has ever wanted the
 * fourth one back.
 */
export const KEEP = 3;

function folder(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

export function keepBackup(name: string, body: string): void {
  try {
    const dir = folder();
    const file = new File(dir, name);
    if (file.exists) file.delete();
    file.create();
    file.write(body);
    prune();
  } catch {
    // Keeping a spare copy must never be the reason an export fails.
  }
}

export type Kept = { name: string; date: string };

/** Newest first. The date is in the name, so no file has to be opened. */
export function listBackups(): Kept[] {
  try {
    return folder()
      .list()
      .filter((e): e is File => e instanceof File && e.name.endsWith('.json'))
      .map((f) => ({ name: f.name, date: f.name.replace(/^tabi-|\.json$/g, '') }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  } catch {
    return [];
  }
}

export function readBackup(name: string): string | null {
  try {
    const file = new File(folder(), name);
    return file.exists ? file.textSync() : null;
  } catch {
    return null;
  }
}

function prune(): void {
  for (const old of listBackups().slice(KEEP)) {
    try {
      new File(folder(), old.name).delete();
    } catch {
      // It will be tidied on the next export.
    }
  }
}
