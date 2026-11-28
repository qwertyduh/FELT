/**
 * Runs one lesson (P62) on a local practice table. It decides when the bots move, lets through only
 * the move a step expects, and rebuilds any step by playing the lesson up to it again (for Back,
 * Replay and resuming after a reload), so a step always starts from the same table.
 */
import type { RandInt } from '@felt/engine';
import type { Ack } from '@felt/protocol';
import { createStore, type StoreApi } from 'zustand';
import type { Move } from '../lib/actions';
import type { SocketClient } from '../lib/realtime/socketClient';
import { inlineBrain } from '../local/brain';
import { createLocalRunner, type LocalRunner } from '../local/runner';
import { YOU, type Lesson, type LessonHand, type Step } from './types';

/** Before each bot move the player watches. */
export const BOT_MOVE_MS = 900;

export interface TutorialState {
  index: number;
  status: 'running' | 'done' | 'broken';
  /** Nothing more will move by itself in this step. */
  settled: boolean;
  /** Why the last attempt was turned down. */
  hint: string | null;
  /** The script went wrong (a lesson bug). */
  problem: string | null;
  /** The current table. */
  runner: LocalRunner | null;
  /** Goes up whenever the table is rebuilt: key the table's components by it. */
  build: number;
}

export interface Tutorial {
  readonly state: StoreApi<TutorialState>;
  /** For `ActionBar`: moves are checked against the step before the table sees them. */
  readonly client: Pick<SocketClient, 'emitWithAck'>;
  act(move: Move): Ack;
  /** Moves on from a `read` or a settled `watch` step. */
  next(): void;
  back(): void;
  replay(): void;
  /**
   * The hand-rank sheet was opened and put away again. Not on opening: the next step may deal, and
   * a new table would take the sheet with it.
   */
  ranksClosed(): void;
  dispose(): void;
}

export interface TutorialDeps {
  /** Step to start at (saved progress); clamped to the lesson. */
  from?: number;
  /** Called as each step begins and when the lesson is done. */
  onProgress?: (step: number, done: boolean) => void;
  schedule?: (fn: () => void, ms: number) => () => void;
}

/** The same random cards for the same step on every visit. */
function seeded(text: string): RandInt {
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return (max) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

const blocked = (message: string): Ack => ({
  ok: false,
  error: { code: 'illegal_action', message: message.slice(0, 300) },
});

function yourTurn(runner: LocalRunner): boolean {
  const hand = runner.store.getState().room?.hand;
  return hand !== null && hand !== undefined && hand.street !== 'ended' && hand.currentActor === 0;
}

/** Whether the move tried is the one asked for. */
function judge(expect: Move, tried: Move, runner: LocalRunner): 'ok' | 'amount' | 'no' {
  if (expect.type === 'bet' || expect.type === 'raise') {
    if (tried.type === expect.type) return tried.amount === expect.amount ? 'ok' : 'amount';
    return tried.type === 'all_in' ? 'amount' : 'no';
  }
  if (tried.type === expect.type) return 'ok';
  // Going all in by calling is going all in.
  const room = runner.store.getState().room!;
  const call = room.hand?.options?.call ?? null;
  return expect.type === 'all_in' &&
    tried.type === 'call' &&
    call !== null &&
    call >= room.seats[0]!.stack
    ? 'ok'
    : 'no';
}

export function createTutorial(lesson: Lesson, deps: TutorialDeps = {}): Tutorial {
  const schedule = deps.schedule ?? defaultSchedule;
  const last = lesson.steps.length - 1;
  const clamp = (n: number) => (Number.isInteger(n) ? Math.min(Math.max(n, 0), last) : 0);
  const state = createStore<TutorialState>(() => ({
    index: 0,
    status: 'running',
    settled: false,
    hint: null,
    problem: null,
    runner: null,
    build: 0,
  }));
  /** The bot move the table is waiting to make; this decides when it happens. */
  let pending: (() => void) | null = null;
  let timer: (() => void) | null = null;
  /** Bot moves made in this step. */
  let ran = 0;
  let disposed = false;

  const step = (): Step => lesson.steps[state.getState().index]!;

  function halt() {
    timer?.();
    timer = null;
  }

  function fail(problem: string) {
    halt();
    pending = null;
    state.setState({ status: 'broken', problem, settled: true, hint: null });
  }

  function drop() {
    halt();
    pending = null;
    state.getState().runner?.dispose();
  }

  function deal(hand: LessonHand, index: number) {
    drop();
    const { players, stack, yourStack, smallBlind, bigBlind } = hand;
    const runner = createLocalRunner(
      {
        bots: players.map((p) => ({ id: p.id, name: p.name, stack: p.stack, style: 'tag' })),
        startingStack: stack,
        playerStack: yourStack,
        smallBlind,
        bigBlind,
        autoDeal: false,
        scripts: [
          {
            button: hand.button,
            hole: hand.hole,
            board: hand.board,
            bots: Object.fromEntries(players.map((p) => [p.id, hand.moves?.[p.id] ?? []])),
            strict: true,
          },
        ],
      },
      {
        randInt: seeded(`${lesson.id}:${index}`),
        // Every bot is scripted: nobody ever thinks.
        brain: inlineBrain(),
        thinkMs: [0, 0],
        schedule: (fn) => {
          pending = fn;
          return () => {
            if (pending === fn) pending = null;
          };
        },
      },
      YOU,
    );
    state.setState({ runner, build: state.getState().build + 1 });
    runner.start();
  }

  /** Makes the waiting bot move now. False when the script failed. */
  function move(): boolean {
    const fn = pending!;
    pending = null;
    ran++;
    fn();
    const error = state.getState().runner!.session.getState().scriptError;
    if (error) fail(error);
    return !error;
  }

  /** Whether the current step still has a bot move to show. */
  function moving(): boolean {
    const now = step();
    if (!pending) return false;
    if (now.type === 'act') return true;
    return now.type === 'watch' && (now.moves === undefined || ran < now.moves);
  }

  function pump() {
    if (disposed || timer || state.getState().status !== 'running') return;
    if (moving()) {
      state.setState({ settled: false });
      timer = schedule(() => {
        timer = null;
        if (disposed || !pending) return;
        if (move()) pump();
      }, BOT_MOVE_MS);
      return;
    }
    const now = step();
    if (now.type === 'act' && !yourTurn(state.getState().runner!)) {
      return fail('the step expects your move, but it is not your turn');
    }
    if (now.type === 'watch' && now.moves !== undefined && ran < now.moves) {
      return fail('there are fewer bot moves than the step watches');
    }
    state.setState({ settled: true });
  }

  /** A step as the lesson was played through it, without waiting. False when it cannot be. */
  function playThrough(index: number): boolean {
    const past = lesson.steps[index]!;
    if (past.deal) deal(past.deal, index);
    if (state.getState().runner!.session.getState().scriptError) return false;
    ran = 0;
    if (past.type === 'watch') {
      while (pending && (past.moves === undefined || ran < past.moves)) if (!move()) return false;
    } else if (past.type === 'act') {
      while (pending) if (!move()) return false;
      const runner = state.getState().runner!;
      const done = yourTurn(runner) ? runner.act(past.expect) : blocked('it is not your turn');
      if (!done.ok) {
        fail(done.error.message);
        return false;
      }
    }
    return true;
  }

  /** Begins a step on the table as it stands. */
  function enter(index: number) {
    halt();
    ran = 0;
    state.setState({ index, status: 'running', settled: false, hint: null, problem: null });
    const { deal: hand } = lesson.steps[index]!;
    if (hand) deal(hand, index);
    if (!state.getState().runner) return fail('the first step must deal a hand');
    deps.onProgress?.(index, false);
    pump();
  }

  /** Anything the script can throw (impossible cards, seats or blinds) stops the lesson. */
  function guarded(run: () => void) {
    try {
      run();
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  }

  function goto(target: number) {
    if (disposed) return;
    drop();
    state.setState({
      runner: null,
      index: target,
      status: 'running',
      settled: false,
      hint: null,
      problem: null,
    });
    guarded(() => {
      for (let i = 0; i < target; i++) {
        if (i === 0 && !lesson.steps[0]!.deal) return fail('the first step must deal a hand');
        if (!playThrough(i)) {
          const { problem } = state.getState();
          return fail(problem ?? state.getState().runner!.session.getState().scriptError!);
        }
      }
      // A run-out seen on the way here is not dealt again.
      const store = state.getState().runner?.store;
      const hand = store?.getState().room?.hand;
      if (store && hand?.outcome && !lesson.steps[target]!.deal) {
        store.setState({ releasedHandId: hand.handId });
      }
      enter(target);
    });
  }

  function advance() {
    const { index } = state.getState();
    if (index < last) return guarded(() => enter(index + 1));
    halt();
    state.setState({ status: 'done', settled: true, hint: null });
    deps.onProgress?.(index, true);
  }

  const running = () => !disposed && state.getState().status === 'running';

  /** Why no move is wanted now, or null on an `act` step that is ready for one. */
  function closed(): string | null {
    if (!running()) return 'This lesson is over. Replay it to play it again.';
    const now = step();
    if (now.type === 'open_ranks') return 'First tap Ranks.';
    if (now.type !== 'act') return 'First tap Next.';
    return state.getState().settled ? null : 'Wait for your turn.';
  }

  /** Checks the move against the step, then lets `send` put it on the table. */
  function attempt(tried: Move, send: () => Ack): Ack {
    const no = closed();
    if (no) {
      state.setState({ hint: no });
      return blocked(no);
    }
    const now = step() as Extract<Step, { type: 'act' }>;
    const verdict = judge(now.expect, tried, state.getState().runner!);
    if (verdict !== 'ok') {
      const hint =
        verdict === 'amount' && 'amount' in now.expect
          ? (now.amountHint ?? `Right idea. Set the amount to ${now.expect.amount}.`)
          : now.hint;
      state.setState({ hint });
      return blocked(hint);
    }
    const ack = send();
    if (ack.ok) advance();
    else if (ack.error.code !== 'stale_hand') fail(ack.error.message);
    return ack;
  }

  const client: Pick<SocketClient, 'emitWithAck'> = {
    emitWithAck(event, payload) {
      const runner = state.getState().runner;
      if (!runner) return Promise.resolve(blocked('there is no table'));
      // Showing your cards after a hand changes nothing in a lesson.
      if (event !== 'game:act') return runner.client.emitWithAck(event, payload);
      const { handId, turnSeq, ...tried } = payload as {
        handId: string;
        turnSeq: number;
      } & Move;
      const hand = runner.store.getState().room?.hand;
      if (hand?.handId !== handId || hand?.turnSeq !== turnSeq) {
        // Late: the table's own check answers.
        return runner.client.emitWithAck(event, payload);
      }
      // `act` is what the runner's client would call with this payload.
      const ack = attempt(tried as Move, () => runner.act(tried as Move));
      return Promise.resolve(ack);
    },
  };

  goto(clamp(deps.from ?? 0));

  return {
    state,
    client,
    act: (tried) => attempt(tried, () => state.getState().runner!.act(tried)),
    next() {
      const { settled } = state.getState();
      if (!running()) return;
      const { type } = step();
      if (type === 'read' || (type === 'watch' && settled)) advance();
    },
    back() {
      const { index, status } = state.getState();
      goto(clamp(status === 'done' ? index : index - 1));
    },
    replay: () => goto(0),
    ranksClosed() {
      if (running() && step().type === 'open_ranks') advance();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      drop();
    },
  };
}
