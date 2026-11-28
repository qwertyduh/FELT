/**
 * The lesson format (P62). A lesson is a list of steps over scripted hands on the practice table.
 * The player is `you` in seat 0; the other players take seats 1.. in the order listed.
 *
 * What the table does during a step:
 * - `read` and `open_ranks`: nothing moves. Bots wait. `open_ranks` ends when the sheet is closed.
 * - `watch`: bots take their scripted moves, `moves` of them, or all until it is your turn or the
 *   hand ends. Then Next works.
 * - `act`: bots move until it is your turn; the step ends only with the expected move.
 *
 * Every card that matters belongs in the script; the rest are random but the same on every visit.
 * Scripted bots are strict: a bot with no move left, or a move the rules refuse, stops the lesson
 * (it never improvises). `checkLesson` plays a lesson through and reports such mistakes, moves
 * left unplayed when a table is replaced or the lesson ends, and a bet or raise of a whole stack.
 */
import type { Card } from '@felt/engine';
import type { Move } from '../lib/actions';

export const YOU = 'you';

export interface LessonPlayer {
  id: string;
  name: string;
  /** Default: the hand's `stack`. */
  stack?: number;
}

/** A new table and its one hand. Nothing carries over from the hand before. */
export interface LessonHand {
  /** One to five bots, seats 1.. in order. */
  players: readonly LessonPlayer[];
  /** Seat of the dealer button (0 = you). */
  button: number;
  /** Default 1000. */
  stack?: number;
  yourStack?: number;
  /** Default 5 / 10. */
  smallBlind?: number;
  bigBlind?: number;
  /** Hole cards by player id (`you` included). */
  hole?: Readonly<Record<string, readonly [Card, Card]>>;
  /** Flop first, up to five. */
  board?: readonly Card[];
  /** Each bot's moves in order, all streets. `amount` is the street total ("raise to"). */
  moves?: Readonly<Record<string, readonly Move[]>>;
}

/** What a step can point at. A seat is named by player id. */
export type Target =
  | { seat: string }
  | 'dealer'
  | 'small_blind'
  | 'big_blind'
  | 'board'
  | 'pot'
  | 'hole_cards'
  | 'stack'
  | 'to_call'
  | 'result'
  | 'ranks'
  | 'action_bar'
  | 'fold'
  | 'check_call'
  | 'bet_raise'
  /** In the bet-size sheet. */
  | 'size_amount'
  | 'confirm';

interface BaseStep {
  /** The coach's words. Keep it to a few short lines. */
  text: string;
  highlight?: Target | readonly Target[];
  /** Deals a new table as the step begins. The first step must have one. */
  deal?: LessonHand;
}

export type Step =
  | (BaseStep & { type: 'read' })
  | (BaseStep & { type: 'watch'; moves?: number })
  | (BaseStep & { type: 'open_ranks' })
  | (BaseStep & {
      type: 'act';
      /**
       * The one move allowed. For bet and raise the amount is exact (street total), so pick one the
       * size sheet offers in a tap: the minimum (where it opens), a pot preset, or a small range.
       * A bet or raise of the whole stack must be written `all_in`: that is what the sheet sends.
       */
      expect: Move;
      /** Shown when another move is tried. */
      hint: string;
      /** Right kind of move, wrong amount. */
      amountHint?: string;
    });

export interface Lesson {
  /** Stable: progress is saved under it. */
  id: string;
  title: string;
  summary: string;
  steps: readonly Step[];
}
