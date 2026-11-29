/*
 * Server error reporting (P68): off unless `SENTRY_DSN` is set. It uses Sentry's bare client with
 * no integrations, so nothing is collected or patched; what is sent is what `scrubEvent` builds.
 */
import { clientEventSchemas } from '@felt/protocol';
import {
  createLimiter,
  safeError,
  scrubEvent,
  usableDsn,
  type ReportContext,
} from '@felt/protocol/telemetry';

export interface ErrorReporter {
  capture(thrown: unknown, context: ReportContext): void;
  /** Waits (at most `ms`) for what is on its way. */
  flush(ms: number): Promise<void>;
}

export interface ReporterOptions {
  dsn: string | undefined;
  environment: string;
  release?: string | undefined;
  warn?: (msg: string) => void;
}

export const MAX_REPORTS_PER_MINUTE = 20;
const SEND_TIMEOUT_MS = 5_000;

/** Null when reporting is off, in which case the SDK is not even loaded. */
export async function createReporter(options: ReporterOptions): Promise<ErrorReporter | null> {
  const { dsn, warn } = options;
  if (!dsn) return null;
  if (!usableDsn(dsn)) {
    warn?.('SENTRY_DSN is not a usable DSN; error reporting is off');
    return null;
  }
  try {
    const [core, server] = await Promise.all([
      import('@sentry/core'),
      import('@sentry/core/server'),
    ]);
    const events = new Set(Object.keys(clientEventSchemas));
    const scrub = {
      app: 'server' as const,
      environment: options.environment,
      release: options.release,
      events,
    };
    const client = new server.ServerRuntimeClient({
      dsn,
      environment: options.environment,
      integrations: [],
      stackParser: core.createStackParser(server.nodeStackLineParser()),
      sendClientReports: false,
      dataCollection: { userInfo: false },
      transport: (transport) =>
        core.createTransport(transport, async (request) => {
          const response = await fetch(transport.url, {
            method: 'POST',
            body: request.body as string,
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
          });
          await response.arrayBuffer();
          return {
            statusCode: response.status,
            headers: {
              'x-sentry-rate-limits': response.headers.get('x-sentry-rate-limits'),
              'retry-after': response.headers.get('retry-after'),
            },
          };
        }),
      beforeSend: (event, hint) => scrubEvent(event, (hint.data ?? {}) as ReportContext, scrub),
    });
    client.init();
    const allow = createLimiter(MAX_REPORTS_PER_MINUTE, 60_000);
    return {
      capture(thrown, context) {
        if (allow()) client.captureException(safeError(thrown), { data: context });
      },
      async flush(ms) {
        await client.flush(ms);
      },
    };
  } catch {
    // Reporting must never keep the server from starting.
    warn?.('error reporting could not be started');
    return null;
  }
}
