/**
 * Practice mode's table (P60): the engine and the bots running in the browser, with no server and
 * no sign-in. It plays the server's part: it holds the deck and everyone's cards (in this closure
 * only), applies the moves and writes `room:state`-shaped snapshots and the player's own cards into
 * its own room store. Give that store to the table components with `TableStoreContext`.
 */
import { toBotView, type BotStyle, type BotView, type Hint } from '@felt/bots';
import {
  advanceStreet,
  applyAction,
  legalActions,
  startHand,
  type Card,
  type HandState,
  type PlayerAction,
  type RandInt,
  type TableState,
} from '@felt/engine';
import { MAX_CHIPS, type Ack, type ErrorCode } from '@felt/protocol';
import { createStore, type StoreApi } from 'zustand';
import type { Move } from '../lib/actions';
import { createRoomStore, initialRoomState, type RoomStore } from '../lib/realtime/roomStore';
import type { SocketClient } from '../lib/realtime/socketClient';
import { createBrain, type Brain } from './brain';
import { toPracticeRoom, type LocalHand, type TablePlayer } from './publicRoom';
import { secureRandInt } from './rng';
import { dealDeck, type HandScript } from './script';

export const MAX_BOTS = 5;
export const DEFAULT_STACK = 1_000;
/** A bot waits this long before it moves, at random within the range. */
export const THINK_MS: readonly [number, number] = [700, 1_600];
/** As on the server (rooms/game.ts): how long an ended hand stays up. */
export const NEXT_HAND_DELAY_MS = 5_000;
export const SHOWDOWN_DELAY_MS = 8_000;
export const RUNOUT_STEP_MS = 2_000;
export const SHOW_LINGER_MS = 3_000;

const BOT_NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli'];
const RUNOUT_STREETS = { 0: 3, 3: 2, 4: 1 } as const;

export interface LocalBot {
  style: BotStyle;
  /** Default: bot-1, bot-2, ... in seat order. */
  id?: string;
  name?: string;
  stack?: number | undefined;
}

export interface LocalConfig {
  /** One to five, seated after the player. */
  bots: readonly LocalBot[];
  playerName?: string;
  /** Default 1000, for everyone without their own. */
  startingStack?: number | undefined;
  playerStack?: number | undefined;
  /** Default 5 / 10. */
  smallBlind?: number | undefined;
  bigBlind?: number | undefined;
  /** Deal the next hand by itself, as online does (default). Otherwise call `nextHand`. */
  autoDeal?: boolean;
  /** Script of the session's first, second, ... hand; hands past the list are random. */
  scripts?: readonly HandScript[];
}

export interface LocalDeps {
  /** Shuffles and bot delays. */
  randInt?: RandInt;
  brain?: Brain;
  now?: () => number;
  /** Runs `fn` after `ms`; returns the cancel. */
  schedule?: (fn: () => void, ms: number) => () => void;
  thinkMs?: readonly [number, number];
}

export interface LocalSession {
  phase: 'idle' | 'playing' | 'hand_over' | 'over';
  paused: boolean;
  /** Hands dealt in this session. */
  handNumber: number;
  /**
   * Why the session cannot go on: the player is out of chips, or every bot is. Set with the last
   * hand, so a screen must not show it while that hand's result is held (`useLocalSession`).
   */
  over: 'busted' | 'won' | null;
  /** Players out of chips; they keep their seat and are not dealt in. Same care as `over`. */
  bustedIds: readonly string[];
  /** A scripted move that could not be made (a tutorial bug); see `HandScript.strict`. */
  scriptError: string | null;
}

export interface LocalRunner {
  readonly userId: string;
  /** Feeds the table: `room`, `privateHand`, `names`, `releasedHandId`. */
  readonly store: RoomStore;
  readonly session: StoreApi<LocalSession>;
  /** For `ActionBar`: `game:act` and `hand:show`. */
  readonly client: Pick<SocketClient, 'emitWithAck'>;
  /** Deals the first hand. */
  start(): void;
  /** Bots with scripted moves still unused in the current hand (lesson checks). */
  unplayed(): string[];
  act(move: Move): Ack;
  /** Turn the player's own cards face up after a hand. */
  show(): Ack;
  nextHand(script?: HandScript): Ack;
  pause(): void;
  resume(): void;
  /** Fresh stacks and a new first hand, with this config or the one given. */
  newSession(config?: LocalConfig): void;
  /** What the player sees of the running hand, with their own cards: for hints. Else null. */
  heroView(): { view: BotView; hole: [Card, Card] } | null;
  /** The player's equity against the live opponents' unknown cards; null without a live hand. */
  equity(iterations?: number): Promise<number | null>;
  /**
   * The hint for the player's own turn, worked out off the main thread; null when it is not their
   * turn. Like `equity`, it may never settle once the runner is disposed.
   */
  hint(): Promise<Hint | null>;
  dispose(): void;
}

const OK: Ack = { ok: true };
const refuse = (code: ErrorCode, message: string): Ack => ({
  ok: false,
  error: { code, message: message.slice(0, 300) },
});

const defaultSchedule = (fn: () => void, ms: number) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

const IDLE: LocalSession = {
  phase: 'idle',
  paused: false,
  handNumber: 0,
  over: null,
  bustedIds: [],
  scriptError: null,
};

interface Seated extends TablePlayer {
  /** Null for the player. */
  style: BotStyle | null;
}

function seat(config: LocalConfig, userId: string): Seated[] {
  const { bots, startingStack = DEFAULT_STACK, smallBlind = 5, bigBlind = 10 } = config;
  if (bots.length < 1 || bots.length > MAX_BOTS) {
    throw new RangeError(`practice takes 1 to ${MAX_BOTS} bots`);
  }
  const players: Seated[] = [
    {
      id: userId,
      name: config.playerName ?? 'You',
      stack: config.playerStack ?? startingStack,
      style: null,
    },
    ...bots.map((b, i) => ({
      id: b.id ?? `bot-${i + 1}`,
      name: b.name ?? BOT_NAMES[i]!,
      stack: b.stack ?? startingStack,
      style: b.style,
    })),
  ];
  const chips = (n: number) => Number.isInteger(n) && n > 0 && n <= MAX_CHIPS;
  if (![smallBlind, bigBlind, startingStack, ...players.map((p) => p.stack)].every(chips)) {
    throw new RangeError('stacks and blinds must be positive whole chips');
  }
  if (smallBlind > bigBlind) throw new RangeError('the small blind is above the big blind');
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new RangeError('player ids must differ');
  }
  return players;
}

export function createLocalRunner(
  initial: LocalConfig,
  deps: LocalDeps = {},
  userId = 'you',
): LocalRunner {
  const randInt = deps.randInt ?? secureRandInt;
  const now = deps.now ?? Date.now;
  const schedule = deps.schedule ?? defaultSchedule;
  const [thinkMin, thinkMax] = deps.thinkMs ?? THINK_MS;
  const brain = deps.brain ?? createBrain();
  const store = createRoomStore();
  const session = createStore<LocalSession>(() => IDLE);

  let config = initial;
  let players = seat(config, userId);
  let hand: LocalHand | null = null;
  let button: number | null = null;
  let moves: Record<string, Move[]> = {};
  let strict = false;
  let nextHandAt: number | null = null;
  let version = 0;
  /** Never reused, so a held result of an earlier session cannot match a later hand. */
  let handCount = 0;
  let disposed = false;
  let cancel: (() => void) | null = null;
  /** Goes up whenever pending work (a timer, a bot still thinking) stops being wanted. */
  let generation = 0;

  function drop() {
    generation++;
    cancel?.();
    cancel = null;
  }

  function publish() {
    const { smallBlind = 5, bigBlind = 10, startingStack = DEFAULT_STACK } = config;
    const paused = session.getState().paused;
    const room = toPracticeRoom({
      version: ++version,
      players,
      hand,
      paused,
      nextHandAt,
      smallBlind,
      bigBlind,
      startingStack,
    });
    const own = hand?.state.players.find((p) => p.playerId === userId)?.hole;
    store.setState({
      room,
      lastVersion: version,
      status: 'ready',
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      privateHand: own ? { handId: hand!.handId, holeCards: [own[0], own[1]] } : null,
    });
  }

  function delayAfter(ended: LocalHand): number {
    if (!ended.state.result?.showdown.length) return NEXT_HAND_DELAY_MS;
    const streets = ended.runoutFrom === undefined ? 0 : RUNOUT_STREETS[ended.runoutFrom];
    return SHOWDOWN_DELAY_MS + streets * RUNOUT_STEP_MS;
  }

  /** Arms whatever happens by itself next: a bot's move, or the next deal. */
  function arm() {
    drop();
    const { phase, paused } = session.getState();
    if (disposed || paused) return;
    const mine = generation;
    if (phase === 'hand_over' && nextHandAt !== null) {
      cancel = schedule(() => deal(), Math.max(0, nextHandAt - now()));
      return;
    }
    if (phase !== 'playing' || !hand) return;
    const actor = hand.state.players.find((p) => p.seat === hand!.state.currentActor);
    if (!actor || actor.playerId === userId) return;
    const wait = thinkMin + randInt(thinkMax - thinkMin + 1);
    cancel = schedule(() => void botTurn(actor.playerId, mine), wait);
  }

  async function botTurn(id: string, mine: number) {
    if (mine !== generation || !hand) return;
    const { state } = hand;
    const passive: PlayerAction = {
      type: legalActions(state)!.check ? 'check' : 'fold',
      playerId: id,
    };
    const scripted = moves[id];
    if (strict && !scripted?.length) {
      session.setState({ scriptError: `${id}: no scripted move left` });
      return;
    }
    if (scripted) {
      const move = scripted.shift();
      const action = move ? ({ ...move, playerId: id } as PlayerAction) : passive;
      const refused = apply(action);
      if (refused.ok) return;
      session.setState({ scriptError: `${id}: ${refused.error.message}` });
      if (!strict) apply(passive);
      return;
    }
    const style = players.find((p) => p.id === id)!.style!;
    const hole = state.players.find((p) => p.playerId === id)!.hole!;
    let action = passive;
    try {
      action = await brain.run({ kind: 'decide', view: toBotView(state), hole, style });
    } catch {
      // A bot that cannot think must still not stall the table.
    }
    // Paused, disposed or restarted while it thought: this answer is for a table that is gone.
    if (mine !== generation) return;
    if (!apply(action).ok) apply(passive);
  }

  /**
   * Takes an engine step. An ended hand writes the stacks back and times the next deal; the session
   * is told by `report`, after the room is published, so it is never ahead of the table.
   */
  function advance(state: HandState, boardBefore: number) {
    const ran = state.street === 'ended' && Boolean(state.result?.showdown.length);
    hand = {
      ...hand!,
      state,
      turnSeq: hand!.turnSeq + 1,
      // Went to showdown with board cards still to come: nobody could bet any more.
      ...(ran && (boardBefore === 0 || boardBefore === 3 || boardBefore === 4)
        ? { runoutFrom: boardBefore }
        : {}),
    };
    if (state.street !== 'ended') return;
    players = players.map((p) => {
      const dealt = state.players.find((x) => x.playerId === p.id);
      return dealt ? { ...p, stack: dealt.stack } : p;
    });
    nextHandAt = (config.autoDeal ?? true) && !outcome() ? now() + delayAfter(hand) : null;
  }

  /** Why the session cannot go on after this hand, or null. */
  function outcome(): LocalSession['over'] {
    const left = players.filter((p) => p.stack > 0);
    if (!left.some((p) => p.id === userId)) return 'busted';
    return left.length === 1 ? 'won' : null;
  }

  function report() {
    publish();
    if (hand!.state.street !== 'ended') return;
    const over = outcome();
    session.setState({
      phase: over ? 'over' : 'hand_over',
      over,
      bustedIds: players.filter((p) => p.stack === 0).map((p) => p.id),
    });
  }

  function apply(action: PlayerAction): Ack {
    const was = hand!.state;
    const r = applyAction(was, action);
    if (!r.ok) return refuse(r.error.code, r.error.message);
    const { state } = r.value;
    if (was.street === 'river' && state.currentBet > was.currentBet) {
      hand = { ...hand!, aggressor: action.playerId };
    }
    advance(state, was.board.length);
    report();
    arm();
    return OK;
  }

  function deal(override?: HandScript) {
    drop();
    const { handNumber } = session.getState();
    const script = override ?? config.scripts?.[handNumber] ?? {};
    const { smallBlind = 5, bigBlind = 10 } = config;
    const table: TableState = {
      mode: 'online',
      seats: players.map((p) => ({ playerId: p.id, stack: p.stack, sittingOut: false })),
      // The engine moves on from the seat given: give the one before the scripted button.
      button:
        script.button === undefined
          ? button
          : (script.button + players.length - 1) % players.length,
      smallBlind,
      bigBlind,
    };
    const r = startHand(table, dealDeck(table, script, randInt));
    if (!r.ok) throw new RangeError(r.error.message);
    let { state } = r.value;
    if (script.button !== undefined && state.button !== script.button) {
      throw new RangeError(`seat ${script.button} cannot take the button`);
    }
    // The blinds can put everyone all-in: then there is nothing to wait for.
    if (state.currentActor === null) {
      const ran = advanceStreet(state);
      if (!ran.ok) throw new RangeError(ran.error.message);
      state = ran.value.state;
    }
    button = state.button;
    moves = Object.fromEntries(Object.entries(script.bots ?? {}).map(([id, m]) => [id, [...m]]));
    strict = script.strict ?? false;
    nextHandAt = null;
    hand = { handId: `practice-${++handCount}`, turnSeq: -1, state, shown: [] };
    session.setState({ phase: 'playing', handNumber: handNumber + 1, scriptError: null });
    advance(state, 0);
    report();
    arm();
  }

  /** Why the player cannot send anything now, or null. */
  function closed(): Ack | null {
    if (disposed || !hand) return refuse('no_hand', 'no hand is running');
    return null;
  }

  function act(move: Move): Ack {
    const no = closed();
    if (no) return no;
    if (session.getState().paused) return refuse('room_paused', 'the game is paused');
    return apply({ ...move, playerId: userId } as PlayerAction);
  }

  function show(): Ack {
    const no = closed();
    if (no) return no;
    if (hand!.state.street !== 'ended') {
      return refuse('illegal_action', 'cards can be shown after the hand ends');
    }
    if (!hand!.state.players.some((p) => p.playerId === userId)) {
      return refuse('not_seated', 'you were not dealt into this hand');
    }
    if (hand!.shown.includes(userId)) return OK;
    hand = { ...hand!, shown: [...hand!.shown, userId] };
    if (nextHandAt !== null) nextHandAt = Math.max(nextHandAt, now() + SHOW_LINGER_MS);
    publish();
    arm();
    return OK;
  }

  function nextHand(script?: HandScript): Ack {
    const { phase, paused } = session.getState();
    if (disposed || phase !== 'hand_over') {
      return refuse('illegal_action', 'there is no ended hand to move on from');
    }
    if (paused) return refuse('room_paused', 'the game is paused');
    deal(script);
    return OK;
  }

  function heroView() {
    const state = hand?.state;
    const me = state?.players.find((p) => p.playerId === userId);
    if (disposed || !state || state.street === 'ended' || !me?.hole) return null;
    return { view: toBotView(state), hole: [me.hole[0], me.hole[1]] as [Card, Card] };
  }

  const client: Pick<SocketClient, 'emitWithAck'> = {
    emitWithAck(event, payload) {
      const sent = payload as { handId?: string; turnSeq?: number; type?: Move['type'] };
      const stale = sent?.handId !== hand?.handId;
      let ack: Ack;
      if (event === 'game:act') {
        const { handId, turnSeq, ...move } = sent;
        void handId;
        ack =
          stale || turnSeq !== hand?.turnSeq
            ? refuse('stale_hand', 'the table has moved on')
            : act(move as Move);
      } else if (event === 'hand:show') {
        ack = stale ? refuse('stale_hand', 'that hand is over') : show();
      } else {
        ack = refuse('wrong_mode', 'not part of practice');
      }
      return Promise.resolve(ack);
    },
  };

  return {
    userId,
    store,
    session,
    client,
    start() {
      if (!disposed && session.getState().phase === 'idle') deal();
    },
    unplayed: () => Object.keys(moves).filter((id) => moves[id]!.length > 0),
    act,
    show,
    nextHand,
    pause() {
      if (disposed || session.getState().paused || !hand) return;
      drop();
      session.setState({ paused: true });
      // The countdown to the next deal starts over on resume.
      if (session.getState().phase === 'hand_over') nextHandAt = null;
      publish();
    },
    resume() {
      const { paused, phase } = session.getState();
      if (disposed || !paused) return;
      session.setState({ paused: false });
      if (phase === 'hand_over' && (config.autoDeal ?? true)) {
        nextHandAt = now() + delayAfter(hand!);
      }
      publish();
      arm();
    },
    newSession(next) {
      if (disposed) return;
      const wanted = next ?? config;
      const seated = seat(wanted, userId); // throws before anything changes
      drop();
      config = wanted;
      players = seated;
      hand = null;
      button = null;
      nextHandAt = null;
      session.setState(IDLE);
      store.setState({ ...initialRoomState });
      deal();
    },
    heroView,
    async equity(iterations = 1_000) {
      const seen = heroView();
      if (!seen) return null;
      const live = seen.view.players.filter((p) => p.status !== 'folded');
      if (!live.some((p) => p.playerId === userId) || live.length < 2) return null;
      return brain.run({
        kind: 'equity',
        hole: seen.hole,
        board: seen.view.board,
        opponents: live.length - 1,
        iterations,
      });
    },
    async hint() {
      const seen = heroView();
      if (!seen || session.getState().paused) return null;
      // `heroView` belongs to whoever is on turn: only our own turn, so never after folding.
      const me = seen.view.players.find((p) => p.playerId === userId);
      if (me?.status !== 'active' || hand!.state.currentActor !== me.seat) return null;
      return brain.run({ kind: 'hint', view: seen.view, hole: seen.hole });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      drop();
      brain.dispose();
    },
  };
}
