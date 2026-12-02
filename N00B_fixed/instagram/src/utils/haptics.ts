/** A short buzz on phones that support it (a like, a follow, a send). Silent everywhere else, and never throws. */
export type HapticKind = 'tap' | 'success';
export function haptic(kind: HapticKind = 'tap'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    navigator.vibrate(kind === 'success' ? [12, 40, 18] : 10);
  } catch { /* vibration blocked */ }
}
