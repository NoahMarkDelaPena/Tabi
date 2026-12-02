import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getMeta, setMeta } from './db.ts';
import { backupAge, REMIND_AFTER_DAYS, reminderBody } from './money.ts';
export { backupAge, REMIND_AFTER_DAYS, reminderBody };

/**
 * A backup you forget is not a backup. Tabi keeps everything on one phone, so
 * the export file is the only copy there will ever be.
 *
 * ponytail: one notification, rescheduled at every launch. No background task,
 * no server, nothing to go stale.
 */

const ID = 'tabi-backup-reminder';

/**
 * Clears the old reminder and sets the next one, counting from the last
 * export. Safe to call at every launch and after every export.
 */
export async function refreshReminder(db: SQLiteDatabase, allowAsk = false): Promise<boolean> {
  if (getMeta(db, 'remind', '1') !== '1') {
    await cancel();
    return false;
  }
  const granted = await ensurePermission(allowAsk);
  if (!granted) return false;

  const lastExport = getMeta(db, 'last_export', '');
  const age = backupAge(lastExport) ?? REMIND_AFTER_DAYS;
  const days = Math.max(1, REMIND_AFTER_DAYS - age);

  await cancel();
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: {
      title: 'Back up Tabi',
      body: reminderBody(lastExport),
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: days * 86400,
      repeats: false,
    },
  });
  return true;
}

export async function cancel(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(ID);
  } catch {
    // Nothing was scheduled. That is the state we wanted anyway.
  }
}

// Only ask when the user reaches for the switch. Asking at first launch,
// before anything has been shown, is how an app gets a permanent No.
async function ensurePermission(allowAsk: boolean): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!allowAsk || !current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export function setReminderOn(db: SQLiteDatabase, on: boolean) {
  setMeta(db, 'remind', on ? '1' : '0');
}

export const reminderOn = (db: SQLiteDatabase) => getMeta(db, 'remind', '1') === '1';
