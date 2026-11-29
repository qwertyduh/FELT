/** Loaded on demand by telemetry.ts: Sentry's bare client, with no integrations. */
import { createLimiter, safeError, scrubEvent, type ReportContext } from '@felt/protocol/telemetry';
import { BrowserClient, defaultStackParser, makeFetchTransport } from '@sentry/browser';

export const MAX_REPORTS = 10;

export function createSender(dsn: string, environment: string = import.meta.env.MODE) {
  const client = new BrowserClient({
    dsn,
    environment,
    integrations: [],
    stackParser: defaultStackParser,
    // The page's address holds the room code or recap slug: never sent as a referrer.
    transport: (options) =>
      makeFetchTransport({ ...options, fetchOptions: { referrerPolicy: 'no-referrer' } }),
    sendClientReports: false,
    dataCollection: { userInfo: false },
    beforeSend: (event, hint) =>
      scrubEvent(event, (hint.data ?? {}) as ReportContext, { app: 'web', environment }),
  });
  client.init();
  // For the whole page load: a render loop must not send for ever.
  const allow = createLimiter(MAX_REPORTS, Number.POSITIVE_INFINITY);
  return (thrown: unknown, context: ReportContext): void => {
    if (allow()) client.captureException(safeError(thrown), { data: context });
  };
}
