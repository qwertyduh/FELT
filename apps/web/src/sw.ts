/**
 * The service worker (P65). It only holds the app's own built files, so that the app opens offline;
 * nothing else is ever cached (the game server and Supabase are other origins and are not touched).
 *
 * Releases must always reach players, and no page may be left without its files:
 * - Pages come from the network. A stored index.html is used only when that fails or stalls; after
 *   the user's own Reload a stall is waited out. It is this worker's own release, unless a newer
 *   worker is waiting: then the release stored last.
 * - Each release has its own cache, and the two before the current one are kept, so a page on an
 *   older build still finds its files after a newer worker has taken over.
 * - A new worker waits. It takes over when a page already running its build says so, when the user
 *   taps Reload, or when every tab has closed. It never reloads a page.
 * - It never removes itself. To withdraw it, see docs/DEPLOY.md (scripts/kill-sw.js).
 */

// A module, so that `self` below is this file's own.
export {};

interface Waitable extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface FetchLike extends Waitable {
  request: Request;
  respondWith(response: Promise<Response>): void;
}

/** Only what is used: the DOM lib this project compiles with has no worker types. */
declare const self: {
  __WB_MANIFEST: { url: string; revision: string | null }[];
  location: { origin: string; href: string };
  clients: { claim(): Promise<void> };
  registration: { waiting: object | null };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'fetch', listener: (event: FetchLike) => void): void;
  addEventListener(type: 'install' | 'activate', listener: (event: Waitable) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
};

const NAVIGATION_TIMEOUT_MS = 5_000;
/** How long after the user's Reload a slow network is waited for instead of using a stored page. */
const FRESH_MS = 30_000;
const OLD_RELEASES_KEPT = 2;
const PREFIX = 'felt-';
/** Notes which release was stored last. Outside `PREFIX`, so never counted as a release. */
const LATEST = 'latest-felt';
const LATEST_KEY = '/latest';
// Preview and some hosts send `Vary: Origin`; a built file is the same whoever asks.
const MATCH = { ignoreVary: true };

const files = self.__WB_MANIFEST;
const paths = new Set(files.map((f) => new URL(f.url, self.location.href).pathname));

/** One name per release: any change to any file changes it. */
const CACHE =
  PREFIX +
  [...JSON.stringify(files)]
    .reduce((hash, c) => (Math.imul(hash, 31) + c.charCodeAt(0)) | 0, 0)
    .toString(36);

let freshUntil = 0;

const releases = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));

async function storedLast(): Promise<string | undefined> {
  return (await (await caches.open(LATEST)).match(LATEST_KEY))?.text();
}

async function storedPage(): Promise<Response | undefined> {
  // This worker's release, so that one rolled back is not served. A waiting worker means there is
  // a newer one than this: the last stored (which, after a rollback, is the one rolled back to).
  const latest = self.registration.waiting ? await storedLast() : undefined;
  const others = (await releases()).reverse();
  for (const name of [latest, CACHE, ...others]) {
    // `open` would create a cache that is not there.
    if (!name || !(await caches.has(name))) continue;
    const page = await (await caches.open(name)).match('/index.html', MATCH);
    if (page) return page;
  }
  return undefined;
}

/** Stores this release, all of it or nothing: a failure leaves no empty cache behind. */
async function store(): Promise<void> {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(
      files.map(
        (f) =>
          // Names with no hash in them must not come from the browser's own cache.
          new Request(new URL(f.url, self.location.href), {
            cache: f.revision === null ? 'default' : 'reload',
          }),
      ),
    );
  } catch (err) {
    if ((await cache.keys()).length === 0) await caches.delete(CACHE);
    throw err;
  }
}

let healing: Promise<void> | null = null;

/** Stores the release again if the browser has thrown it away. Only works while it is served. */
function heal(): Promise<void> {
  healing ??= (async () => {
    const cache = await caches.open(CACHE);
    if (!(await cache.match('/index.html', MATCH))) await store();
  })().finally(() => {
    healing = null;
  });
  return healing;
}

async function openPage(network: Promise<Response>): Promise<Response> {
  const stalled = new Promise<undefined>((resolve) => {
    if (Date.now() >= freshUntil) setTimeout(() => resolve(undefined), NAVIGATION_TIMEOUT_MS);
  });
  try {
    const answer = await Promise.race([network, stalled]);
    return answer ?? (await storedPage()) ?? (await network);
  } catch (err) {
    const stored = await storedPage();
    if (stored) return stored;
    throw err;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await store();
      await (await caches.open(LATEST)).put(LATEST_KEY, new Response(CACHE));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const older = (await releases()).filter((name) => name !== CACHE);
      await Promise.all(older.slice(0, -OLD_RELEASES_KEPT).map((name) => caches.delete(name)));
      // On the first visit this puts the open page in charge of the worker, so its later chunks
      // (and the bots' worker) are there offline without a reload.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  const path = url.pathname;
  if (request.mode === 'navigate') {
    // A path with an extension is a file, not one of the app's routes.
    if (path !== '/index.html' && /\.[^/]*$/.test(path)) return;
    const network = fetch(request);
    event.respondWith(openPage(network));
    event.waitUntil(network.then((answer) => (answer.ok ? heal() : undefined)).catch(() => {}));
    return;
  }
  // Hashed files never change, so any release's copy will do; the others only from this one.
  const hashed = path.startsWith('/assets/');
  if (!hashed && (path === '/index.html' || !paths.has(path))) return;
  event.respondWith(
    (async () => {
      const stored = hashed
        ? await caches.match(request, MATCH)
        : await (await caches.open(CACHE)).match(request, MATCH);
      return stored ?? fetch(request);
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data as { type?: unknown; path?: unknown } | null;
  if (data?.type === 'FRESH') {
    freshUntil = Date.now() + FRESH_MS;
    event.ports[0]?.postMessage(null);
  }
  const wanted =
    data?.type === 'SKIP_WAITING' ||
    (data?.type === 'SKIP_WAITING_IF_BUILD' &&
      typeof data.path === 'string' &&
      paths.has(data.path));
  if (wanted) void self.skipWaiting();
});
