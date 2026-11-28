/** Scripted hands for the tutorial (P62): who has what, what comes down, what the bots do. */
import {
  createDeck,
  isCard,
  shuffle,
  startHand,
  type Card,
  type RandInt,
  type TableState,
} from '@felt/engine';
import type { Move } from '../lib/actions';

export interface HandScript {
  /** Seat of the button; the seat must have chips. */
  button?: number;
  /** Hole cards by player id; anyone left out is dealt at random. */
  hole?: Readonly<Record<string, readonly [Card, Card]>> | undefined;
  /** Up to five board cards, flop first; the rest are random. */
  board?: readonly Card[] | undefined;
  /**
   * Moves by bot id, one per turn in order. A bot listed here checks if it can and else folds
   * once its list is used up; a bot not listed decides for itself.
   */
  bots?: Readonly<Record<string, readonly Move[]>>;
  /**
   * Lessons: no bot ever improvises. One with no move left, or whose move is refused, does not
   * act at all; the session reports it in `scriptError` and the table stops there.
   */
  strict?: boolean;
}

/** A shuffled deck with the script's cards where the engine will deal them from. */
export function dealDeck(table: TableState, script: HandScript, randInt: RandInt): Card[] {
  const hole = Object.entries(script.hole ?? {});
  const board = script.board ?? [];
  const fixed = [...hole.flatMap(([, cards]) => [...cards]), ...board];
  if (board.length > 5 || !fixed.every(isCard) || new Set(fixed).size !== fixed.length) {
    throw new RangeError('script has invalid or duplicate cards');
  }
  const rest = shuffle(
    createDeck().filter((card) => !fixed.includes(card)),
    randInt,
  );
  if (!fixed.length) return rest;
  // Ask the engine for its deal order rather than repeat the rule here.
  const probe = startHand(table, createDeck());
  if (!probe.ok) throw new RangeError(probe.error.message);
  const event = probe.value.events.find((e) => e.type === 'hole_cards_dealt')!;
  const order = (event as Extract<typeof event, { type: 'hole_cards_dealt' }>).playerIds;
  if (hole.some(([id]) => !order.includes(id))) {
    throw new RangeError('script deals to a player who is not in the hand');
  }
  const dealt = (round: 0 | 1) => order.map((id) => script.hole?.[id]?.[round] ?? rest.pop()!);
  const first = dealt(0);
  const second = dealt(1);
  const shared = Array.from({ length: 5 }, (_, i) => board[i] ?? rest.pop()!);
  return [...first, ...second, ...shared, ...rest];
}
