/** Offering to install the app (P65). Only ever shown where `InstallPrompt` is placed. */
import { create } from 'zustand';

/** Chrome's event; not in the DOM types. */
export interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const DISMISS_KEY = 'felt-install-dismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export const useInstallStore = create<{ event: InstallEvent | null; dismissed: boolean }>(() => ({
  event: null,
  dismissed: readDismissed(),
}));

export function dismissInstall(): void {
  useInstallStore.setState({ dismissed: true });
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Remembered for this visit only.
  }
}

/** Call once, early: the browser's offer can come before the screen that shows it. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    useInstallStore.setState({ event: event as InstallEvent });
  });
  window.addEventListener('appinstalled', () => useInstallStore.setState({ event: null }));
}

export async function askToInstall(event: InstallEvent): Promise<void> {
  // The browser lets each offer be used once.
  useInstallStore.setState({ event: null });
  try {
    await event.prompt();
    if ((await event.userChoice).outcome === 'dismissed') dismissInstall();
  } catch {
    // Nothing to do: the browser's own menu still installs.
  }
}

export function isInstalled(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** iPhone and iPad have no install offer; an iPad may call itself a Mac. */
export function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}
