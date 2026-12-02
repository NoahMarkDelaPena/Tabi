import { useFocusEffect } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';

/**
 * Runs a query, and runs it again each time the screen gets focus or a dep
 * changes. ponytail: this is the whole state layer. No store, no cache.
 * `run` is left out of the deps on purpose: it is a new function each render.
 *
 * It lives apart from db.ts so that db.ts stays free of react and expo
 * imports, and `npm test` can run the real SQL under plain node.
 */
export function useQuery<T>(run: (db: SQLiteDatabase) => T, deps: unknown[] = []): T | null {
  const db = useSQLiteContext();
  const [data, setData] = useState<T | null>(null);
  useFocusEffect(
    useCallback(() => {
      setData(run(db));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, ...deps]),
  );
  return data;
}
