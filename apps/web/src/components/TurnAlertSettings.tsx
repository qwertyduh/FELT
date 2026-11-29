/** The sound and vibration switches for "your turn" (P66). */
import { setDeviceSetting, useDeviceSettings } from '../lib/deviceSettings';
import { canVibrate, playTurnSound, unlockSound, vibrateTurn } from '../lib/turnAlert';

const SWITCH =
  'min-h-11 min-w-0 rounded-xl border border-felt-700 px-1 text-sm font-semibold text-brass active:brightness-90 disabled:text-cream/40 aria-checked:border-brass aria-checked:bg-felt-700 aria-checked:text-cream';

export function TurnAlertSettings() {
  const sound = useDeviceSettings((s) => s.sound);
  const vibration = useDeviceSettings((s) => s.vibration);
  const vibrates = canVibrate();

  // Switching one on shows what it does; the tap is also what unlocks audio.
  const toggleSound = () => {
    setDeviceSetting('sound', !sound);
    if (!sound) void unlockSound().then(playTurnSound);
  };
  const toggleVibration = () => {
    setDeviceSetting('vibration', !vibration);
    if (!vibration) vibrateTurn();
  };

  return (
    <div
      role="group"
      aria-label="Your turn alerts"
      className="grid shrink-0 touch-none grid-cols-[auto_1fr_1fr] items-center gap-2"
    >
      <span aria-hidden="true" className="text-xs text-cream/75">
        My turn
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={sound}
        className={SWITCH}
        onClick={toggleSound}
      >
        Sound {sound ? 'on' : 'off'}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={vibrates && vibration}
        className={SWITCH}
        disabled={!vibrates}
        onClick={toggleVibration}
      >
        {vibrates ? `Vibrate ${vibration ? 'on' : 'off'}` : 'No vibration'}
      </button>
    </div>
  );
}
