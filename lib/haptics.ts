import * as Haptics from 'expo-haptics';

// A phone that answers back feels like it belongs to the platform. Every call
// swallows its own errors: a device with no motor, or one with vibration
// switched off, must never break a save.
//
// ponytail: four verbs, called from two places. `toast()` covers everything
// that reports an outcome, and `Chip` covers everything you select.

const quiet = () => {};

/** Picking something: a chip, a tab, a day. */
export const tapped = () => { Haptics.selectionAsync().catch(quiet); };

/** It worked. */
export const worked = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet);
};

/** It did not work, or it needs your attention. */
export const warned = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(quiet);
};

/** It failed. */
export const failed = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(quiet);
};

/** Something is about to go away. */
export const pressed = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(quiet);
};
