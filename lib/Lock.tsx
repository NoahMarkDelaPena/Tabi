import * as LocalAuthentication from 'expo-local-authentication';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { isAway } from './away';
import { getMeta, setMeta } from './db';
import { Mark } from './Logo';
import { space, useColors } from './theme';
import { Button, Label, Title } from './ui';

export { withoutLocking } from './away';

/** Whether the lock screen is up. Anything that wants to navigate on launch
 *  has to wait for this to be false. */
const LockedContext = createContext(false);
export const useLocked = () => useContext(LockedContext);

export const lockOn = (db: SQLiteDatabase) => getMeta(db, 'lock', '0') === '1';
export const setLockOn = (db: SQLiteDatabase, on: boolean) => setMeta(db, 'lock', on ? '1' : '0');

/** Whether this phone can actually do it. A toggle that does nothing is worse
 *  than no toggle. */
export async function canLock(): Promise<boolean> {
  const hardware = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return hardware && enrolled;
}

/**
 * Covers the app until the phone says it is you, and covers it again after it
 * has been in the background.
 *
 * The lock is drawn *over* the app, never in place of it. Replacing the app
 * unmounts every screen, so a half-typed record — or the details just read
 * off a receipt — would be gone by the time you unlocked.
 *
 * ponytail: this is a screen on top, not encryption. That is what a budget
 * app needs, and it is all a passing glance will get past.
 */
export function Lock({ children }: { children: ReactNode }) {
  const c = useColors();
  const db = useSQLiteContext();
  const enabled = lockOn(db);
  const [locked, setLocked] = useState(enabled);
  const asking = useRef(false);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Tabi',
        fallbackLabel: 'Use your passcode',
      });
      if (result.success) setLocked(false);
    } catch {
      // No sensor, or the prompt could not open. Do not trap the user out.
      setLocked(false);
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    if (enabled && locked) ask();
  }, [enabled, locked, ask]);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      // The camera, the gallery, the share sheet and the file picker all
      // background Tabi. Those are trips Tabi started, not the user leaving.
      if (state === 'background' && !isAway()) setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);

  return (
    <LockedContext.Provider value={enabled && locked}>
    <View style={{ flex: 1 }}>
      {children}
      {enabled && locked && (
        <View
          style={[StyleSheet.absoluteFill, {
            backgroundColor: c.background, zIndex: 100, elevation: 100,
            alignItems: 'center', justifyContent: 'center',
            gap: space.lg, padding: space.xl,
          }]}
        >
          <Mark height={40} />
          <View style={{ alignItems: 'center', gap: space.xs }}>
            <Title>Tabi is locked</Title>
            <Label style={{ textAlign: 'center' }}>Your records stay on this phone, behind this.</Label>
          </View>
          <Button title="Unlock" icon="finger-print" onPress={ask} style={{ paddingHorizontal: space.xxl }} />
        </View>
      )}
    </View>
    </LockedContext.Provider>
  );
}
