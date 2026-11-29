/*
 * Error reporting (P68), shared by web and server. Imported as `@felt/protocol/telemetry`; not part
 * of the wire protocol.
 *
 * Nothing is deny-listed. An outgoing event is built again from the few fields below, each checked
 * against a fixed list or shape, because free text (error messages, URLs, breadcrumbs, request
 * data) can hold cards, tokens, chat, names, ids, room codes or recap slugs. So the error message
 * is never sent.
 */

/** What a report may say about where it happened. Anything not listed is dropped. */
export const REPORT_WHERE = [
  // server: the log line's own fixed text
  'handler failed',
  'room commit hook failed',
  'invalid public room state',
  'public room state failed',
  'stored room record is invalid; left untouched',
  'stored recap is invalid',
  'error during shutdown',
  'failed to start',
  'uncaught exception',
  'telemetry test event',
  // web
  'window',
  'promise',
  'react',
] as const;

const ERROR_NAMES: ReadonlySet<string> = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'URIError',
  'EvalError',
  'AggregateError',
  'AbortError',
  'TimeoutError',
  'NetworkError',
  'NotAllowedError',
  'NotSupportedError',
  'InvalidStateError',
  'QuotaExceededError',
  'SecurityError',
  'ChunkLoadError',
  'ZodError',
  'ReplyError',
  'RedisError',
  'MaxRetriesPerRequestError',
  'RoomActorError',
  'RoomConflictError',
  'RoomGoneError',
  'AuthError',
  'AuthUnavailableError',
  'TelemetryTestError',
]);

/** Only the app's own files and its dependencies; never a page URL (it names the room). */
const FILES = [
  /\/(assets\/[\w.-]+\.js)$/,
  /\/(node_modules\/[\w@.+/-]+\.[cm]?[jt]sx?)$/,
  /\/(dist\/server\.js)$/,
  /\/((?:apps|packages)\/[\w./-]+\.tsx?)$/,
  /\/(src\/[\w./-]+\.tsx?)$/,
  /^(node:[\w/]+)$/,
];

export interface ReportContext {
  where?: string | undefined;
  /** A client event name. */
  event?: string | undefined;
}

export interface ScrubOptions {
  app: 'web' | 'server';
  environment: string;
  release?: string | undefined;
  /** The client event names that may be reported. */
  events?: ReadonlySet<string>;
}

interface Frame {
  filename?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
}

/** The parts of a Sentry event that are read; everything else is discarded unread. */
export interface RawEvent {
  type?: unknown;
  event_id?: string;
  timestamp?: number;
  sdk?: { name?: string; version?: string };
  exception?: { values?: { type?: string; stacktrace?: { frames?: Frame[] } }[] };
}

const errorName = (name: unknown): string =>
  typeof name === 'string' && ERROR_NAMES.has(name) ? name : 'Error';

function cleanFilename(filename: unknown): string | null {
  if (typeof filename !== 'string') return null;
  const path = filename.replace(/[?#].*$/s, '');
  for (const pattern of FILES) {
    const found = pattern.exec(path)?.[1];
    if (found) return found.startsWith('node:') ? found : `app:///${found}`;
  }
  return null;
}

const number = (n: unknown): number | undefined =>
  Number.isInteger(n) ? (n as number) : undefined;

function cleanFrames(frames: Frame[] | undefined): Frame[] {
  const out: Frame[] = [];
  for (const frame of (frames ?? []).slice(-30)) {
    const filename = cleanFilename(frame.filename);
    if (!filename) continue;
    const fn = frame.function;
    const lineno = number(frame.lineno);
    const colno = number(frame.colno);
    out.push({
      filename,
      ...(typeof fn === 'string' && /^[\w$.<>?[\] ]{1,80}$/.test(fn) ? { function: fn } : {}),
      ...(lineno === undefined ? {} : { lineno }),
      ...(colno === undefined ? {} : { colno }),
      in_app: !filename.includes('node_modules/') && !filename.startsWith('node:'),
    });
  }
  return out;
}

/** The event to send in place of `event`, or null for anything that is not an error. */
export function scrubEvent(event: RawEvent, context: ReportContext, options: ScrubOptions) {
  const first = event.exception?.values?.[0];
  if (event.type !== undefined || !first) return null;
  const where = REPORT_WHERE.find((w) => w === context.where);
  const name = context.event;
  const clientEvent = name && options.events?.has(name) ? name : undefined;
  const type = errorName(first.type);
  const frames = cleanFrames(first.stacktrace?.frames);
  const release = options.release;
  return {
    type: undefined,
    ...(event.event_id && /^[0-9a-f]{32}$/.test(event.event_id)
      ? { event_id: event.event_id }
      : {}),
    ...(typeof event.timestamp === 'number' ? { timestamp: event.timestamp } : {}),
    platform: options.app === 'web' ? 'javascript' : 'node',
    level: 'error' as const,
    environment: /^(production|development|test|preview)$/.test(options.environment)
      ? options.environment
      : 'unknown',
    ...(release && /^[0-9a-f]{7,40}$/.test(release) ? { release } : {}),
    ...(event.sdk?.name && event.sdk.version
      ? { sdk: { name: event.sdk.name, version: event.sdk.version } }
      : {}),
    exception: {
      values: [
        {
          type,
          value: clientEvent ?? where ?? 'message removed',
          ...(frames.length ? { stacktrace: { frames } } : {}),
        },
      ],
    },
    tags: {
      app: options.app,
      ...(where ? { where } : {}),
      ...(clientEvent ? { event: clientEvent } : {}),
    },
    // Without a stack, events would all be grouped as one.
    ...(frames.length ? {} : { fingerprint: [type, where ?? '', clientEvent ?? ''] }),
  };
}

/**
 * A stand-in for a thrown value, to give the SDK: its kind and stack lines, without its message.
 * A string is taken as an error's name (some log lines carry only that).
 */
export function safeError(thrown: unknown): Error {
  const source = (typeof thrown === 'object' && thrown !== null ? thrown : {}) as {
    name?: unknown;
    message?: unknown;
    stack?: unknown;
  };
  const name = errorName(typeof thrown === 'string' ? thrown : source.name);
  let stack = typeof source.stack === 'string' ? source.stack : '';
  // V8 repeats the message at the top of the stack, where its lines could pass for frames.
  const message = typeof source.message === 'string' ? source.message : '';
  const at = message ? stack.indexOf(message) : -1;
  const header = stack.slice(0, Math.max(at, 0));
  if (at >= 0 && header.endsWith(': ') && !header.includes('\n')) {
    stack = stack.slice(at + message.length);
  }
  const frames = stack.split('\n').filter((l) => /^\s+at |@.*:\d+:\d+$/.test(l));
  const error = new Error('removed');
  error.name = name;
  error.stack = [`${name}: removed`, ...frames].join('\n');
  return error;
}

/** At most `max` reports in each window: an error in a loop must not flood the CPU or the quota. */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  let start = now();
  let used = 0;
  return (): boolean => {
    if (now() - start >= windowMs) {
      start = now();
      used = 0;
    }
    used += 1;
    return used <= max;
  };
}

/** A DSN worth using: https (plain http only to this machine), a public key and a project. */
export function usableDsn(dsn: string): boolean {
  const found = /^(https?):\/\/\w+@([\w.-]+)(:\d+)?(\/[\w-]+)*\/\d+$/.exec(dsn);
  return !!found && (found[1] === 'https' || found[2] === '127.0.0.1' || found[2] === 'localhost');
}
