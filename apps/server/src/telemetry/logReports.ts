/*
 * What is reported is what is logged: every line at `error` or above, and any line carrying a
 * thrown value under `CAUSE` (a symbol, so it never appears in the log itself).
 */
import type { ErrorReporter } from './errors';

export const CAUSE: unique symbol = Symbol('felt.cause');

const ERROR_LEVEL = 50;
/** Expected under load, and answered with a retryable error: not bugs. */
const EXPECTED = new Set(['RoomConflictError', 'RoomGoneError']);

export function reportLogLine(reporter: ErrorReporter, args: unknown[], level: number): void {
  const [first, second] = args;
  const fields = (typeof first === 'object' && first !== null ? first : {}) as {
    [CAUSE]?: unknown;
    err?: unknown;
    event?: unknown;
  };
  const cause = fields[CAUSE];
  if (level < ERROR_LEVEL && cause === undefined) return;
  const thrown = cause ?? (first instanceof Error ? first : fields.err);
  if (thrown instanceof Error && EXPECTED.has(thrown.name)) return;
  const message = typeof first === 'string' ? first : second;
  reporter.capture(thrown, {
    where: typeof message === 'string' ? message : undefined,
    event: typeof fields.event === 'string' ? fields.event : undefined,
  });
}
