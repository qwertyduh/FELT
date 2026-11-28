/**
 * What the player on turn is looking at. The bots decide from this, and the hints (P59) are
 * meant to explain from it.
 */
import { bestOf7, equityMonteCarlo, isNuts, outs, potOdds, HandCategory } from '@felt/engine';
import type { BestHand, Card, Out, RandInt } from '@felt/engine';
import type { BotPlayer, BotView } from './view';

export type Bucket = 'monster' | 'strong' | 'medium' | 'draw' | 'weak';

export interface Features {
  me: BotPlayer;
  /** Players still holding cards, besides me. */
  opponents: number;
  /** Chips a call puts in (0 when checking is free). */
  toCall: number;
  /** Chips in the middle that I can win; less than the whole pot when I am short. */
  pot: number;
  /** Equity a call needs to break even. */
  potOdds: number;
  /** 0 first to act after the flop (worst) .. 1 the button, among players still in. */
  position: number;
}

export interface PostflopFeatures extends Features {
  hand: BestHand;
  /** Against `opponents` random hands. */
  equity: number;
  /** `equity` rescaled to one opponent, so one set of thresholds serves any table size. */
  strength: number;
  outs: Out[];
  /** Outs that make a straight or better. */
  drawOuts: number;
  nuts: boolean;
  /** True when my cards make the hand better than the board alone. */
  usesHole: boolean;
  bucket: Bucket;
}

export function tableFeatures(view: BotView): Features {
  const { options } = view;
  const me = view.players.find((p) => p.seat === options?.seat);
  if (!options || !me) throw new RangeError('nobody is on turn');
  const toCall = options.call ?? 0;
  const cap = me.committed + toCall;
  const pot = view.players.reduce((sum, p) => sum + Math.min(p.committed, cap), 0);
  const live = view.players.filter((p) => p.status !== 'folded');
  // Postflop order: clockwise from the seat after the button.
  const order = [
    ...live.filter((p) => p.seat > view.button),
    ...live.filter((p) => p.seat <= view.button),
  ];
  const position = order.length > 1 ? order.indexOf(me) / (order.length - 1) : 1;
  return { me, opponents: live.length - 1, toCall, pot, potOdds: potOdds(pot, toCall), position };
}

/** Five board cards on their own, compared with my best five. */
function beatsBoard(hand: BestHand, board: readonly Card[]): boolean {
  if (board.length < 5) return false;
  const alone = bestOf7(board);
  if (hand.category !== alone.category) return hand.category > alone.category;
  return hand.tiebreak.some((v, i) => v > (alone.tiebreak[i] ?? 0));
}

/** For the flop, turn and river (3 to 5 board cards). */
export function postflopFeatures(
  view: BotView,
  hole: readonly [Card, Card],
  randInt: RandInt,
  iterations = 400,
): PostflopFeatures {
  const base = tableFeatures(view);
  const { board } = view;
  const hand = bestOf7([...hole, ...board]);
  const equity = equityMonteCarlo(hole, board, Math.max(1, base.opponents), iterations, randInt);
  const strength = equity ** (1 / Math.max(1, base.opponents));
  const found = outs(hole, board);
  const drawOuts = found.filter((o) => o.category >= HandCategory.Straight).length;
  const nuts = isNuts(hole, board);
  const bucket: Bucket =
    nuts || strength >= 0.85
      ? 'monster'
      : strength >= 0.7
        ? 'strong'
        : drawOuts >= 8
          ? 'draw'
          : strength >= 0.5
            ? 'medium'
            : 'weak';
  const usesHole = board.length < 5 || beatsBoard(hand, board);
  return { ...base, hand, equity, strength, outs: found, drawOuts, nuts, usesHole, bucket };
}
