/**
 * The vibration and the sound of "your turn". The sound is two short WebAudio notes (no asset).
 * Browsers only let audio start from a user gesture, so the context is made and woken by taps.
 * Neither is available everywhere (iOS has no `vibrate`), and neither ever throws.
 */
import { useDeviceSettings } from './deviceSettings';
import { onGesture } from './gestures';

export const TURN_VIBRATION: readonly number[] = [200, 100, 200];
/** Hz, one after the other. */
export const TURN_NOTES: readonly number[] = [880, 1320];
const NOTE_SECONDS = 0.16;

let context: AudioContext | null = null;

export const canVibrate = () => typeof navigator.vibrate === 'function';

export function vibrateTurn(): void {
  try {
    if (canVibrate()) navigator.vibrate([...TURN_VIBRATION]);
  } catch {
    // The screen already says it is your turn.
  }
}

/** Call from a user gesture. Also wakes a context the system suspended in the background. */
export function unlockSound(): Promise<void> {
  try {
    if (typeof AudioContext !== 'function') return Promise.resolve();
    if (!context || context.state === 'closed') context = new AudioContext();
    if (context.state === 'running') return Promise.resolve();
    return context.resume().catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

/** Silent unless a gesture has unlocked audio: a note scheduled now would otherwise sound late. */
export function playTurnSound(): void {
  try {
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    TURN_NOTES.forEach((hz, i) => {
      const at = start + i * NOTE_SECONDS;
      const tone = context!.createOscillator();
      const volume = context!.createGain();
      tone.frequency.value = hz;
      // Faded in and out, so it does not click.
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_SECONDS);
      tone.connect(volume);
      volume.connect(context!.destination);
      tone.start(at);
      tone.stop(at + NOTE_SECONDS);
    });
  } catch {
    // As above.
  }
}

export function signalTurn(): void {
  const { sound, vibration } = useDeviceSettings.getState();
  if (vibration) vibrateTurn();
  if (sound) playTurnSound();
}

/** Call once, early: a remembered "sound on" is unlocked by whatever is tapped first. */
export function listenForSoundUnlock(): () => void {
  return onGesture(() => {
    if (useDeviceSettings.getState().sound) void unlockSound();
  });
}
