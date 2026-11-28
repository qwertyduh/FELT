/**
 * "Install FELT", in the page's own flow (never floating), and only on the home screen: so it is
 * never over an action bar or on a table. Not now is remembered.
 */
import { OUTLINE } from '../lib/actionUi';
import { askToInstall, dismissInstall, isInstalled, isIos, useInstallStore } from '../lib/install';

export function InstallPrompt() {
  const { event, dismissed } = useInstallStore();
  if (dismissed || isInstalled() || (!event && !isIos())) return null;
  return (
    <aside
      aria-label="Install FELT"
      data-testid="install-prompt"
      className="mt-6 flex flex-col gap-2 rounded-2xl border border-felt-700 p-3"
    >
      <p className="text-sm text-cream">
        {event
          ? 'Install FELT for a full-screen table on your home screen.'
          : 'Add FELT to your home screen: open the Share menu, then choose Add to Home Screen.'}
      </p>
      {/* iOS keeps the home-screen app's storage apart from Safari's. */}
      {!event && (
        <p className="text-sm text-cream">
          The installed app starts as a new player: you&apos;ll need a new name, and your current
          seats stay in Safari. Invite links still open in Safari.
        </p>
      )}
      <div className="flex gap-2">
        {event && (
          <button
            type="button"
            className={`${OUTLINE} flex-1`}
            onClick={() => void askToInstall(event)}
          >
            Install
          </button>
        )}
        <button type="button" className={`${OUTLINE} flex-1`} onClick={dismissInstall}>
          Not now
        </button>
      </div>
    </aside>
  );
}
