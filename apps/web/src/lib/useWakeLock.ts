/**
 * Keeps the screen on while `active` (PRD 5.11, P66). The browser drops the lock when the page is
 * hidden, so it is asked for again on coming back, and on the next tap if it was refused (Safari
 * can want one). Where there is no wake lock, or it stays refused (low battery), nothing happens.
 */
import { useEffect } from 'react';
import { onGesture } from './gestures';

function release(lock: WakeLockSentinel): void {
  try {
    lock.release().catch(() => {});
  } catch {
    // Already gone.
  }
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let done = false;
    let held: WakeLockSentinel | null = null;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (held && !held.released)) return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        // It may arrive after we have gone, or after another request already got one.
        if (done || (held && !held.released)) release(lock);
        else held = lock;
      } catch {
        // Silent: the screen dims as usual.
      }
    };
    const seen = () => void acquire();
    document.addEventListener('visibilitychange', seen);
    const stop = onGesture(seen);
    void acquire();
    return () => {
      done = true;
      stop();
      document.removeEventListener('visibilitychange', seen);
      if (held) release(held);
      held = null;
    };
  }, [active]);
}
