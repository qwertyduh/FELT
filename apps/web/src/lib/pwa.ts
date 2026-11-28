/** The service worker's page side (P65): registering it, and moving to a new release. */

/** Longest the update screen's Reload waits for the new worker before reloading anyway. */
export const UPDATE_WAIT_MS = 4_000;

/** Calls `then` once the worker is in `state` (or later), at once if it already is. */
function whenState(worker: ServiceWorker, states: ServiceWorkerState[], then: () => void) {
  const check = () => {
    if (!states.includes(worker.state)) return;
    worker.removeEventListener('statechange', check);
    then();
  };
  worker.addEventListener('statechange', check);
  check();
}

/** A waiting worker is let in only if it holds the very script this page is running. */
function adopt(registration: ServiceWorkerRegistration | undefined): void {
  if (!registration) return; // some automation blocks workers this way
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (!entry) return;
  const path = new URL(entry.src).pathname;
  const offer = (worker: ServiceWorker | null) => {
    if (!worker) return;
    whenState(worker, ['installed'], () =>
      worker.postMessage({ type: 'SKIP_WAITING_IF_BUILD', path }),
    );
  };
  offer(registration.waiting);
  offer(registration.installing);
  registration.addEventListener('updatefound', () => offer(registration.installing));
}

/** Built app only: the dev server has no worker. Never reloads anything. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    // Refused (private window, policy): the app works as before, only not offline.
    navigator.serviceWorker.register('/sw.js').then(adopt, () => {});
  });
}

async function takeUpdate(
  container: ServiceWorkerContainer,
  givenUp: () => boolean,
): Promise<void> {
  const registration = await container.getRegistration();
  if (!registration) return;
  await registration.update();
  const next = registration.installing ?? registration.waiting;
  if (!next) return;
  await new Promise<void>((resolve) => {
    whenState(next, ['installed', 'activating', 'activated', 'redundant'], () => {
      // Too late: the reload is under way, and the worker must not change beneath it.
      if (givenUp()) return resolve();
      next.postMessage({ type: 'SKIP_WAITING' });
      whenState(next, ['activated', 'redundant'], resolve);
    });
  });
}

const within = (ms: number, work: Promise<unknown>) =>
  Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms))]);

/** Asks the worker in charge to wait for the network on the coming reload, however slow. */
function askForNetwork(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    worker.postMessage({ type: 'FRESH' }, [channel.port2]);
  });
}

/**
 * The user's own Reload: fetch the new worker first so the stored copy is current too, then reload.
 * The reload happens whatever goes wrong, and goes to the network.
 */
export async function reloadWithLatest(
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  const container = 'serviceWorker' in navigator ? navigator.serviceWorker : undefined;
  if (container) {
    let givenUp = false;
    await within(
      UPDATE_WAIT_MS,
      takeUpdate(container, () => givenUp).catch(() => {}),
    );
    givenUp = true;
    if (container.controller) await within(500, askForNetwork(container.controller));
  }
  reload();
}
