/**
 * Web error reporting (P68). Used only in a build made with `VITE_SENTRY_DSN`; without it none of
 * this, nor the SDK, is in the bundle.
 */
import { usableDsn, type ReportContext } from '@felt/protocol/telemetry';

const MAX_WAITING = 10;

type Send = (thrown: unknown, context: ReportContext) => void;

/** Listens for errors at once; the SDK follows in its own file. Returns options for `createRoot`. */
export function startTelemetry(dsn: string) {
  if (!usableDsn(dsn)) return {};
  const waiting: Parameters<Send>[] = [];
  let send: Send = (thrown, context) => {
    if (waiting.length < MAX_WAITING) waiting.push([thrown, context]);
  };
  window.addEventListener('error', (e) => {
    // No error object: a browser notice or another origin's script, with nothing to report.
    if (e.error != null) send(e.error, { where: 'window' });
  });
  window.addEventListener('unhandledrejection', (e) => send(e.reason, { where: 'promise' }));
  import('./sentry').then(
    ({ createSender }) => {
      send = createSender(dsn);
      for (const report of waiting.splice(0)) send(...report);
    },
    () => {}, // offline before it was stored: this visit goes unreported
  );
  return {
    // Errors an error boundary handled reach no listener. Uncaught ones reach `window`.
    onCaughtError(error: unknown) {
      console.error(error);
      send(error, { where: 'react' });
    },
  };
}
