import { createRequire } from 'node:module';
import cors from '@fastify/cors';
import { stdSerializers } from 'pino';
import Fastify, {
  type FastifyInstance,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import type { Env } from './config/env';
import type { RedisLike } from './config/redis';
import { registerAuth } from './auth/plugin';
import { createRemoteKeySet, createVerifier, issuerFor, type KeySet } from './auth/verify';
import { isPlainObject, sanitizeLogObject, sanitizeValue } from './logging/sanitize';
import { registerHealth } from './http/health';
import { registerMe } from './http/me';
import { createDbFromEnv, type Db } from './db/supabase';
import { registerUsernameRoutes } from './usernames/routes';
import { attachRealtime, type Timers } from './realtime';
import { registerRoomRoutes } from './rooms/routes';
import { registerRecapRoutes } from './recap/routes';
import type { RoomRedis } from './rooms/redis';
import type { RandomInt } from './rooms/code';
import { RoomStore, type RoomRecord } from './rooms/roomStore';
import { RoomRegistry } from './rooms/roomRegistry';
import { JoinService } from './rooms/joinService';
import { SeatService } from './rooms/seatService';
import { GameService } from './rooms/gameService';
import { TopUpService } from './rooms/topUpService';
import { HostService } from './rooms/hostService';
import { ChatService } from './rooms/chatService';
import { PresenceService } from './rooms/presenceService';
import { KeepAliveService } from './rooms/keepAlive';
import { StateBroadcaster } from './rooms/broadcaster';
import { roomChannel } from './realtime/channels';
import type { ErrorReporter } from './telemetry/errors';
import { CAUSE, reportLogLine } from './telemetry/logReports';
import { Metrics, METRICS_INTERVAL_MS } from './telemetry/metrics';

function hasPinoPretty(): boolean {
  try {
    createRequire(import.meta.url).resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export interface AppDeps {
  redis: RedisLike & Partial<RoomRedis>;
  /** Room-code RNG; tests inject a deterministic one. Defaults to crypto.randomInt. */
  randomInt?: RandomInt;
  /** Destination for log lines; tests use it to capture output. Disables the pretty transport. */
  logStream?: { write(msg: string): void };
  /** JWT key source; tests inject a local JWKS. Defaults to the remote, cached `SUPABASE_JWKS_URL`. */
  keySet?: KeySet;
  /**
   * Service-role database client. Omitted: built from `SUPABASE_SERVICE_ROLE_KEY` when set.
   * `null` (or no key): `/me` and the username routes answer 503 `db_unavailable`.
   */
  db?: Db | null;
  /** Clock/timer for socket token-expiry disconnects; tests inject fakes. */
  realtimeTimers?: Timers;
  /** Clock/timer for room deadlines (join-request expiry, cooldowns); tests inject fakes. */
  roomTimers?: Timers;
  /** How long a departure waits before it is published (default 2s). */
  presenceDebounceMs?: number;
  /** How often connected rooms have their TTL refreshed (default 5 min). */
  keepAliveMs?: number;
  /** Where logged errors are also sent. Omitted or null: nowhere. */
  reporter?: ErrorReporter | null;
  /** How often the metrics line is logged (default 60s). */
  metricsIntervalMs?: number;
}

/**
 * No pino `redact` is used: its wildcard paths throw on Buffers nested in Fastify's error
 * payloads. `sanitizeLogObject` (via formatters.log and these serializers) handles secret keys,
 * including header names, at any depth.
 */
const LOG_ERROR_MARKER = { logSanitizeError: true };

/**
 * Error fields never logged. `rawPacket` (e.g. on ioredis/parser errors) carries raw request or
 * response bytes, which can include tokens; at trace level it would reach the logs.
 */
const DROPPED_ERROR_KEYS: ReadonlySet<string> = new Set(['rawPacket']);

/** Removes the keys at any depth of an already-sanitised (plain, acyclic, depth-capped) tree. */
function dropKeys(value: unknown, keys: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((v) => dropKeys(v, keys));
  if (typeof value !== 'object' || value === null || !isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (!keys.has(k)) out[k] = dropKeys(v, keys);
  return out;
}

export function errSerializer(e: unknown): unknown {
  try {
    const out: unknown = stdSerializers.err(e as Error);
    // Strings (`{ err: err.message }`), numbers, null etc. pass through verbatim.
    if (typeof out !== 'object' || out === null) return out;
    return dropKeys(sanitizeValue(out), DROPPED_ERROR_KEYS);
  } catch {
    return LOG_ERROR_MARKER;
  }
}

function stripQuery(url: string): string {
  const i = url.indexOf('?');
  return i === -1 ? url : url.slice(0, i);
}

/** Path only: query strings can carry tokens (`?access_token=`), so never log them. */
export function reqSerializer(req: unknown): unknown {
  try {
    const r = req as FastifyRequest;
    // Anything logged under `req` that is not a real request is sanitised and passed through.
    if (typeof r?.url !== 'string') return sanitizeValue(req);
    if (isPlainObject(r)) {
      const clean = sanitizeValue(req) as Record<string, unknown>;
      if (typeof clean.url === 'string') clean.url = stripQuery(clean.url);
      return clean;
    }
    return {
      method: r.method,
      url: stripQuery(r.url),
      host: r.host,
      remoteAddress: r.ip,
    };
  } catch {
    return LOG_ERROR_MARKER;
  }
}

/** Keys whose values pino hands to their own serializers (which sanitise); left raw here. */
const SERIALIZER_KEYS = ['req', 'res', 'err'];

/** `formatters.log`: sanitise everything except class instances owned by the req/res/err serializers. */
export function formatLogObject(obj: Record<string, unknown>): Record<string, unknown> {
  try {
    const keep: Record<string, unknown> = {};
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      const owned =
        SERIALIZER_KEYS.includes(key) &&
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        !isPlainObject(value);
      (owned ? keep : rest)[key] = value;
    }
    return { ...sanitizeLogObject(rest), ...keep };
  } catch {
    return { ...LOG_ERROR_MARKER };
  }
}

function loggerOptions(
  env: Env,
  logStream?: AppDeps['logStream'],
  reporter?: ErrorReporter | null,
): NonNullable<FastifyServerOptions['logger']> {
  return {
    level: env.LOG_LEVEL,
    ...(reporter
      ? {
          hooks: {
            logMethod(args, method, level) {
              try {
                reportLogLine(reporter, args, level);
              } catch {
                // Reporting never gets in the way of the log.
              }
              method.apply(this, args);
            },
          },
        }
      : {}),
    formatters: { log: formatLogObject },
    serializers: {
      // Own enumerable fields on Errors (`token`, `nested.password`...) are sanitised too.
      err: errSerializer as never,
      // Path only: query strings can carry tokens (`?access_token=`), so never log them.
      req: reqSerializer as never,
    },
    ...(logStream ? { stream: logStream } : {}),
    // pretty output only in development (optional dependency); JSON everywhere else
    ...(!logStream && env.NODE_ENV === 'development' && hasPinoPretty()
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        }
      : {}),
  };
}

export async function buildApp(env: Env, deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: loggerOptions(env, deps.logStream, deps.reporter),
    trustProxy: env.TRUST_PROXY,
  });

  await app.register(cors, { origin: env.WEB_ORIGIN });
  const verify = createVerifier({
    issuer: issuerFor(env.SUPABASE_URL),
    keySet: deps.keySet ?? createRemoteKeySet(env.SUPABASE_JWKS_URL),
  });
  const metrics = new Metrics();
  app.decorate(
    'realtime',
    attachRealtime(app, {
      verify,
      origins: env.WEB_ORIGIN,
      metrics,
      ...(deps.realtimeTimers ? { timers: deps.realtimeTimers } : {}),
    }),
  );
  // The only sender of `room:state`.
  const broadcaster = new StateBroadcaster(app.realtime.io, { log: app.log });
  // Room actors; null when Redis lacks the room commands (same optional pattern as the routes).
  const r = deps.redis as Partial<RoomRedis>;
  const late: {
    games?: GameService;
    topUps?: TopUpService;
    hosts?: HostService;
    presence?: PresenceService;
    joins?: JoinService;
    chat?: ChatService;
  } = {};
  const roomStore =
    typeof r.get === 'function' && typeof r.set === 'function'
      ? new RoomStore(r as RoomRedis, { log: app.log })
      : null;
  // After every committed change, including one learnt of by loading the room again.
  const committed = (room: Readonly<RoomRecord>, before: Readonly<RoomRecord>): void => {
    // First: it takes removed players out of the room before anything more is sent.
    late.hosts?.committed(room, before);
    broadcaster.publish(room);
    late.games?.committed(room, before);
    late.topUps?.committed(room, before);
    late.presence?.committed(room);
    late.chat?.committed(room);
  };
  const commitError = (err: unknown, room: Readonly<RoomRecord>): void =>
    app.log.error(
      {
        roomCode: room.code,
        handId: room.game?.hand?.handId,
        err: err instanceof Error ? err.name : 'unknown',
        [CAUSE]: err,
      },
      'room commit hook failed',
    );
  const roomRegistry: RoomRegistry | null = roomStore
    ? new RoomRegistry(roomStore, {
        // Rooms with admitted sockets in them are never evicted.
        isRoomActive: (code) => app.realtime.io.sockets.adapter.rooms.has(roomChannel(code)),
        actor: { onCommit: committed, onCommitError: commitError },
        rehydrate: (room) => late.games?.rehydrate(room) ?? room,
        onLoad: (room) => {
          late.games?.loaded(room);
          late.presence?.loaded(room);
        },
        onReload: (room, before) => {
          app.log.warn({ roomCode: room.code }, 'room was written elsewhere; loaded again');
          try {
            committed(room, before);
            late.joins?.reloaded(room, before);
          } catch (err) {
            commitError(err, room);
          }
        },
      })
    : null;
  app.decorate('roomRegistry', roomRegistry);
  const metricsTimer = setInterval(() => {
    const line = metrics.take({
      activeRooms: roomRegistry?.activeRooms ?? 0,
      sockets: app.realtime.connectedCount(),
      pendingJoinRequests: roomRegistry?.pendingJoinRequests() ?? 0,
    });
    if (line) app.log.info({ metrics: line }, 'metrics');
  }, deps.metricsIntervalMs ?? METRICS_INTERVAL_MS);
  metricsTimer.unref();
  app.addHook('onClose', async () => clearInterval(metricsTimer));
  app.addHook('onClose', async () => {
    await roomRegistry?.dispose();
  });
  registerAuth(app, verify); // after CORS (preflight is answered first); default-deny from here on
  const db = deps.db !== undefined ? deps.db : createDbFromEnv(env);
  registerHealth(app, deps.redis, { dbMissing: env.NODE_ENV === 'production' && db === null });
  if (roomRegistry && roomStore) {
    const keepAlive = new KeepAliveService({
      io: app.realtime.io,
      registry: roomRegistry,
      store: roomStore,
      log: app.log,
      ...(deps.keepAliveMs === undefined ? {} : { intervalMs: deps.keepAliveMs }),
    });
    app.addHook('onClose', async () => keepAlive.close());
    const chat = new ChatService({
      io: app.realtime.io,
      registry: roomRegistry,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    late.chat = chat;
    app.realtime.register(chat.register);
    const joins = new JoinService({
      io: app.realtime.io,
      registry: roomRegistry,
      broadcaster,
      db,
      onEntered: (code) => void keepAlive.refresh(code),
      welcome: (socket, room) => chat.welcome(socket, room),
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
      ...(deps.presenceDebounceMs === undefined
        ? {}
        : { presenceDebounceMs: deps.presenceDebounceMs }),
    });
    late.joins = joins;
    app.realtime.register(joins.register);
    app.addHook('onClose', async () => joins.close());
    const seats = new SeatService({
      registry: roomRegistry,
      db,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    app.realtime.register(seats.register);
    const games = new GameService({
      io: app.realtime.io,
      registry: roomRegistry,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    late.games = games;
    app.realtime.register(games.register);
    app.addHook('onClose', async () => games.close());
    const topUps = new TopUpService({
      io: app.realtime.io,
      registry: roomRegistry,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    late.topUps = topUps;
    app.realtime.register(topUps.register);
    const hosts = new HostService({
      io: app.realtime.io,
      registry: roomRegistry,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    late.hosts = hosts;
    app.realtime.register(hosts.register);
    const presence = new PresenceService({
      io: app.realtime.io,
      registry: roomRegistry,
      ...(deps.roomTimers ? { timers: deps.roomTimers } : {}),
    });
    late.presence = presence;
    app.addHook('onClose', async () => presence.close());
  }
  registerMe(app, db);
  await registerUsernameRoutes(app, db);
  registerRecapRoutes(app, {
    db,
    registry: roomRegistry,
    ...(deps.roomTimers ? { now: () => deps.roomTimers!.now() } : {}),
  });
  registerRoomRoutes(app, {
    db,
    redis: deps.redis,
    webOrigin: env.WEB_ORIGIN,
    ...(deps.randomInt ? { randomInt: deps.randomInt } : {}),
  });

  // Fastify's default 404 handler logs the full URL (query string included); use the path only.
  // Same body shape as the default. Not-found handlers run unauthenticated: never return data here.
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.replace(/\?.*$/s, '');
    request.log.info({ method: request.method, path }, 'route not found');
    return reply.code(404).send({
      message: `Route ${request.method}:${path} not found`,
      error: 'Not Found',
      statusCode: 404,
    });
  });

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    roomRegistry: RoomRegistry | null;
  }
}
