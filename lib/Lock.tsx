import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useSQLiteContext } from 'expo-sqlite';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { getMeta, setMeta } from './db';
import { space, useColors } from './theme';
import { Button, Label, Title } from './ui';
import { Mark } from './Logo';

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
 * has been in the background. ponytail: the data is not encrypted by this —
 * it is a screen over the top, which is what a budget app needs and all a
 * passing glance will get past.
 */
export function Lock({ children }: { children: ReactNode }) {
  const c = useColors();
  const db = useSQLiteContext();
  const enabled = lockOn(db);
  const [unlocked, setUnlocked] = useState(!enabled);
  const asking = useRef(false);

  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Tabi',
        fallbackLabel: 'Use your passcode',
      });
      if (result.success) setUnlocked(true);
    } catch {
      // No sensor, or the prompt could not open. Do not trap the user out.
      setUnlocked(true);
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    if (enabled && !unlocked) ask();
  }, [enabled, unlocked, ask]);

  // Lock again once the app has been away.
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') setUnlocked(false);
    });
    return () => sub.remove();
  }, [enabled]);

  if (!enabled || unlocked) return <>{children}</>;

  return (
    <View style={{
      flex: 1, backgroundColor: c.background,
      alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl,
    }}>
      <Mark height={40} />
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Title>Tabi is locked</Title>
        <Label style={{ textAlign: 'center' }}>Your records stay on this phone, behind this.</Label>
      </View>
      <Button
        title="Unlock"
        icon="finger-print"
        onPress={ask}
        style={{ paddingHorizontal: space.xxl }}
      />
    </View>
  );
}
