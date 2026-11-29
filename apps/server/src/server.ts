import { buildApp } from './app';
import { loadEnv } from './config/env';
import { closeRedis, connectRedis, createRedis } from './config/redis';
import { createReporter } from './telemetry/errors';
import { CAUSE } from './telemetry/logReports';

/** How long an exiting process waits for its last error report. */
const FLUSH_MS = 2_000;

async function main(): Promise<void> {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }

  // The client is created before the app (buildApp needs it), so log through a late-bound reference.
  const late: { app?: Awaited<ReturnType<typeof buildApp>> } = {};
  const redis = createRedis(env.REDIS_URL, {
    warn: (obj, msg) => late.app?.log.warn(obj, msg),
    info: (obj, msg) => late.app?.log.info(obj, msg),
  });
  const reporter = await createReporter({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    release: env.RENDER_GIT_COMMIT,
    warn: (msg) => console.warn(msg),
  });
  const server = await buildApp(env, { redis, reporter });
  late.app = server;
  if (reporter) {
    // Covers unhandled rejections too. The process still exits, once the report is away.
    process.on('uncaughtException', (err) => {
      server.log.fatal({ err, [CAUSE]: err }, 'uncaught exception');
      void reporter.flush(FLUSH_MS).finally(() => process.exit(1));
    });
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.log.info({ signal }, 'shutting down');
    try {
      await server.close();
      await closeRedis(redis);
      await reporter?.flush(FLUSH_MS);
      process.exit(0);
    } catch (err) {
      server.log.error(err, 'error during shutdown');
      await reporter?.flush(FLUSH_MS);
      process.exit(1);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  connectRedis(redis);
  try {
    await server.listen({ port: env.PORT, host: env.HOST });
  } catch (err) {
    server.log.error(err, 'failed to start');
    await reporter?.flush(FLUSH_MS);
    process.exit(1);
  }
  if (reporter && env.SENTRY_TEST === 'true') {
    const err = new Error('test');
    err.name = 'TelemetryTestError';
    server.log.error({ err }, 'telemetry test event');
  }
}

void main();
