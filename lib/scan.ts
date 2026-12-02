import TextRecognition from '@react-native-ml-kit/text-recognition';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { withoutLocking } from './away';
import { parseReceipt, type Receipt } from './receipt';

/**
 * Reads a receipt with the camera and throws the picture away.
 *
 * The recognition runs on the phone — ML Kit on Android, Vision on iOS. No
 * image leaves the device, which is the whole point: a cloud OCR service
 * would mean posting a photo of your shopping to someone's server, and it
 * would not work with no reception either.
 *
 * ponytail: we keep the numbers, never the photo. That is what makes this
 * cheaper than attachments — nothing to store, nothing to bloat the backup.
 */

export type ScanResult =
  | { ok: true; receipt: Receipt }
  | { ok: false; reason: 'cancelled' | 'denied' | 'unavailable' | 'unreadable' };

export async function scanReceipt(source: 'camera' | 'library'): Promise<ScanResult> {
  const permission = await withoutLocking(() => (source === 'camera'
    ? ImagePicker.requestCameraPermissionsAsync()
    : ImagePicker.requestMediaLibraryPermissionsAsync()));
  if (!permission.granted) return { ok: false, reason: 'denied' };

  // The camera is another app, so Tabi goes to the background here. Without
  // this the app lock would fire on a trip Tabi started itself.
  const picked = await withoutLocking(() => (source === 'camera'
    ? ImagePicker.launchCameraAsync({ quality: 1, exif: false })
    : ImagePicker.launchImageLibraryAsync({ quality: 1, exif: false })));
  if (picked.canceled || !picked.assets?.[0]) return { ok: false, reason: 'cancelled' };

  const uri = picked.assets[0].uri;
  try {
    const found = await TextRecognition.recognize(uri);
    const lines = found.blocks
      .flatMap((b) => b.lines)
      // ML Kit does not promise reading order. A receipt is read down the page.
      .sort((a, b) => (a.frame?.top ?? 0) - (b.frame?.top ?? 0))
      .map((l) => l.text);

    if (!lines.length) return { ok: false, reason: 'unreadable' };
    return { ok: true, receipt: parseReceipt(lines) };
  } catch {
    // The native module is missing, which means Expo Go rather than a build.
    return { ok: false, reason: 'unavailable' };
  } finally {
    discard(uri);
  }
}

/** The photo was a means to an end. It does not get to stay. */
function discard(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // A temporary file the system will clear anyway.
  }
}
