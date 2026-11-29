/*
 * Basic metrics (P68), written to the log only: there is no endpoint to protect. Counters cover the
 * time since the last line; gauges are read when it is written.
 */
export const METRICS_INTERVAL_MS = 60_000;
/** A connection this soon after the same user's disconnect counts as a reconnect. */
export const RECONNECT_WINDOW_MS = 2 * 60_000;
const MAX_SAMPLES = 1_000;
const MAX_REMEMBERED = 1_000;

export interface Gauges {
  activeRooms: number;
  sockets: number;
  pendingJoinRequests: number;
}

export class Metrics {
  private samples: number[] = [];
  private actions = 0;
  private reconnects = 0;
  private maxMs = 0;
  private readonly left = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  action(ms: number): void {
    this.samples[this.actions % MAX_SAMPLES] = ms;
    this.actions += 1;
    this.maxMs = Math.max(this.maxMs, ms);
  }

  connected(userId: string): void {
    const at = this.left.get(userId);
    if (at === undefined) return;
    this.left.delete(userId);
    if (this.now() - at <= RECONNECT_WINDOW_MS) this.reconnects += 1;
  }

  disconnected(userId: string): void {
    this.left.delete(userId); // re-inserted, so the oldest is always first
    this.left.set(userId, this.now());
    if (this.left.size > MAX_REMEMBERED) this.left.delete(this.left.keys().next().value!);
  }

  /** The line to log, and start counting afresh. Null when there is nothing to say. */
  take(gauges: Gauges) {
    for (const [userId, at] of this.left) {
      if (this.now() - at > RECONNECT_WINDOW_MS) this.left.delete(userId);
    }
    const sorted = this.samples.sort((a, b) => a - b);
    const at = (q: number) => Math.round(sorted[Math.ceil(q * sorted.length) - 1] ?? 0);
    const line = {
      ...gauges,
      reconnects: this.reconnects,
      actions: this.actions,
      actionP50Ms: at(0.5),
      actionP95Ms: at(0.95),
      actionMaxMs: Math.round(this.maxMs),
    };
    this.samples = [];
    this.actions = this.reconnects = this.maxMs = 0;
    return Object.values(line).some((v) => v > 0) ? line : null;
  }
}
