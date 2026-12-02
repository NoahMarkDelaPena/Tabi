// Telling "the user left" apart from "Tabi opened the camera".
//
// The app lock watches for the app going to the background. But the camera,
// the photo gallery, the share sheet and the file picker are all separate
// apps, so every one of them backgrounds Tabi — and the lock would fire on a
// trip Tabi started itself.
//
// No expo imports, so `npm test` can run the counter.

let depth = 0;

/** True while Tabi is deliberately handing the phone to another app. */
export const isAway = () => depth > 0;

export function enterAway(): void {
  depth += 1;
}

/**
 * The app comes back a moment after the picker's promise resolves, so the
 * pass is held a little longer than the call itself. Without the delay the
 * returning `active` event arrives after the count is already back to zero.
 */
export function leaveAway(after = 2000, schedule: typeof setTimeout = setTimeout): void {
  schedule(() => {
    depth = Math.max(0, depth - 1);
  }, after);
}

/** Wrap anything that opens another app on purpose. */
export async function withoutLocking<T>(run: () => Promise<T>): Promise<T> {
  enterAway();
  try {
    return await run();
  } finally {
    leaveAway();
  }
}

/** Tests only. */
export function resetAway(): void {
  depth = 0;
}

// ponytail: a counter, not a timer on the lock itself. If you put the phone
// down with the camera open and come back an hour later, Tabi is still
// unlocked. Locking that case means timing how long the trip took, and the
// trip is the one time the user is definitely still holding the phone.
