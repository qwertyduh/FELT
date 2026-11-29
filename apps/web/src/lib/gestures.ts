/** The events a browser counts as a user gesture (iOS does not count a touch's `pointerdown`). */
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/** Calls `run` from inside every gesture, until the returned function is called. */
export function onGesture(run: () => void): () => void {
  for (const name of GESTURES) window.addEventListener(name, run, true);
  return () => {
    for (const name of GESTURES) window.removeEventListener(name, run, true);
  };
}
