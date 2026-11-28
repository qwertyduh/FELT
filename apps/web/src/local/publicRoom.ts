/**
 * The practice table in the shape of `room:state`, so the multiplayer components can show it. It
 * mirrors the server's `publicState.ts` and `reveal.ts`: written field by field, and the only
 * cards in it are the board and the hands the rules (or their owner) turned face up at the end.
 */
import { legalActions, potsOnShow, type HandState } from '@felt/engine';
import {
  MAX_SEATS,
  RoomCodeSchema,
  type PublicHand,
  type PublicRoomState,
  type PublicSeat,
  type ShownHand,
} from '@felt/protocol';

export const PRACTICE_CODE = RoomCodeSchema.parse('FELT-PRAC');
/** No player has this id, so nobody gets host controls. */
export const PRACTICE_HOST = 'practice-house';

export interface TablePlayer {
  id: string;
  name: string;
  /** Between hands; while one runs the engine's figure is shown. */
  stack: number;
}

export interface LocalHand {
  handId: string;
  turnSeq: number;
  state: HandState;
  /** Board cards face up when an all-in run-out began. */
  runoutFrom?: 0 | 3 | 4;
  /** The last player to bet or raise on the river (they show first). */
  aggressor?: string;
  /** Who chose to show after the hand. */
  shown: string[];
}

export interface TableSnapshot {
  version: number;
  /** Index = seat. */
  players: readonly TablePlayer[];
  hand: LocalHand | null;
  paused: boolean;
  nextHandAt: number | null;
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
}

function shownHands({ state, runoutFrom, shown, aggressor }: LocalHand): ShownHand[] {
  const { result } = state;
  if (state.street !== 'ended' || !result) return [];
  const byRules = new Set(
    runoutFrom === undefined
      ? result.awards.filter((a) => a.contested).flatMap((a) => [...a.winners])
      : result.showdown.map((s) => s.playerId),
  );
  const lead = state.players.find((p) => p.playerId === aggressor && p.status !== 'folded');
  const first = lead?.seat ?? state.button + 1;
  const order = (seat: number) => (seat - first + MAX_SEATS) % MAX_SEATS;
  return state.players
    .filter((p) => p.hole && (byRules.has(p.playerId) || shown.includes(p.playerId)))
    .sort((a, b) => order(a.seat) - order(b.seat))
    .map((p) => ({
      userId: p.playerId,
      cards: [p.hole![0], p.hole![1]],
      handName: result.showdown.find((s) => s.playerId === p.playerId)?.handName ?? null,
      voluntary: !byRules.has(p.playerId),
    }));
}

function publicHand(live: LocalHand, nextHandAt: number | null): PublicHand {
  const { state } = live;
  const legal = legalActions(state);
  return {
    handId: live.handId,
    turnSeq: live.turnSeq,
    options: legal && {
      check: legal.check,
      call: legal.call,
      raise: legal.raise && {
        type: legal.raise.type,
        min: legal.raise.min,
        max: legal.raise.max,
      },
    },
    street: state.street,
    board: [...state.board],
    pots: potsOnShow(state).map((p) => ({
      id: p.id,
      amount: p.amount,
      eligible: [...p.eligible],
    })),
    departedBet: 0,
    undo: null,
    currentBet: state.currentBet,
    lastFullRaise: state.lastFullRaise,
    currentActor: state.currentActor,
    button: state.button,
    smallBlindSeat: state.smallBlindSeat,
    bigBlindSeat: state.bigBlindSeat,
    turnDeadline: null,
    awaitingHost: false,
    pendingAwards: [],
    ...(state.result
      ? {
          outcome: {
            runoutFrom: live.runoutFrom ?? null,
            hands: shownHands(live),
            awards: state.result.awards.map((a) => ({
              potId: a.potId,
              winners: [...a.winners],
              amounts: { ...a.amounts },
              contested: a.contested,
              handNames: { ...a.handNames },
            })),
            nextHandAt,
          },
        }
      : {}),
  };
}

export function toPracticeRoom(t: TableSnapshot): PublicRoomState {
  const state = t.hand?.state;
  const seats = t.players.map((player, seat): PublicSeat => {
    const dealt = state?.players.find((p) => p.playerId === player.id);
    return {
      seat,
      userId: player.id,
      username: player.name,
      stack: dealt && state!.street !== 'ended' ? dealt.stack : player.stack,
      bet: dealt?.bet ?? 0,
      handStatus: dealt?.status ?? null,
      sittingOut: false,
      connected: true,
      muted: false,
      leaving: false,
      onLeave: null,
    };
  });
  return {
    version: t.version,
    code: PRACTICE_CODE,
    status: t.paused ? 'paused' : 'playing',
    settings: {
      mode: 'online',
      minBuyIn: t.startingStack,
      maxBuyIn: null,
      smallBlind: t.smallBlind,
      bigBlind: t.bigBlind,
      maxSeats: seats.length,
      turnTimerSeconds: null,
      blindIncreaseMinutes: null,
      blindIncreaseMultiplier: 2,
    },
    hostId: PRACTICE_HOST,
    seats,
    button: state?.button ?? null,
    hand: t.hand ? publicHand(t.hand, t.nextHandAt) : null,
    pendingTopUps: {},
    nextBlindIncreaseAt: null,
    paused: t.paused,
    log: [],
  };
}
