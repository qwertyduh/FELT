/**
 * How this device says "your turn" (PRD 5.11, P66), remembered over visits. Written only when
 * changed; where storage is blocked the choice lasts for this visit.
 */
import { create } from 'zustand';

export const DEVICE_KEY = 'felt:device';

export interface DeviceSettings {
  sound: boolean;
  vibration: boolean;
}

/** Sound is something you ask for; vibration was there already. */
export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = { sound: false, vibration: true };

export function readDeviceSettings(): DeviceSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null') as Partial<
      Record<keyof DeviceSettings, unknown>
    > | null;
    const read = (key: keyof DeviceSettings) => {
      const value = stored?.[key];
      return typeof value === 'boolean' ? value : DEFAULT_DEVICE_SETTINGS[key];
    };
    return { sound: read('sound'), vibration: read('vibration') };
  } catch {
    return { ...DEFAULT_DEVICE_SETTINGS };
  }
}

export const useDeviceSettings = create<DeviceSettings>(() => readDeviceSettings());

export function setDeviceSetting(key: keyof DeviceSettings, on: boolean): void {
  useDeviceSettings.setState({ [key]: on });
  const { sound, vibration } = useDeviceSettings.getState();
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ sound, vibration }));
  } catch {
    // Remembered for this visit only.
  }
}
