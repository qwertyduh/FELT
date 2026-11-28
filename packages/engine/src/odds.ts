/**
 * Outs, pot odds and Monte Carlo equity (P57). Pure: randomness is injected.
 */
import { isCard } from './cards';
import { createDeck, type RandInt } from './deck';
import { CATEGORY_UNIT, scoreIds } from './fast-eval';
import { HandCategory, type HandCategoryValue } from './hand';
import type { Card } from './types';

const DECK = createDeck();
const ID = new Map<Card, number>(DECK.map((card, i) => [card, i]));

/** Validates `hole` (2) and `board` (within bounds), all distinct; returns their card ids. */
function toIds(hole: readonly Card[], board: readonly Card[], minBoard = 0) {
  if (hole.length !== 2) throw new RangeError(`expected 2 hole cards, got ${hole.length}`);
  if (board.length < minBoard || board.length > 5) {
    throw new RangeError(`expected ${minBoard} to 5 board cards, got ${board.length}`);
  }
  const all = [...hole, ...board];
  if (!all.every(isCard)) throw new RangeError('invalid card');
  if (new Set(all).size !== all.length) throw new RangeError('duplicate card');
  const ids = all.map((c) => ID.get(c) as number);
  return { mine: ids.slice(0, 2), shared: ids.slice(2) };
}

const unseen = (known: readonly number[]): number[] =>
  DECK.map((_, i) => i).filter((i) => !known.includes(i));

const score = (ids: readonly number[]): number => scoreIds(ids, ids.length);
const categoryOf = (s: number): HandCategoryValue =>
  Math.floor(s / CATEGORY_UNIT) as HandCategoryValue;

export interface Out {
  card: Card;
  /** The hand it would give you. */
  category: HandCategoryValue;
}

/**
 * The cards that, dealt next, improve your hand in a way that matters. Only for the flop and turn
 * (3 or 4 board cards); any other board has no outs. In deck order.
 *
 * An unseen card is an out when ALL of these hold:
 * 1. Your hand moves up a CATEGORY (pair to two pair, straight to flush, ...). A better kicker or
 *    a higher hand of the same category does not count.
 * 2. The new category is not one the board alone gives everybody (e.g. the board pairing or
 *    tripling while you hold nothing of it). Exception: a straight or flush that the board also
 *    makes counts when yours is strictly better than the board's.
 * 3. It is not "two pair" made by pairing the board: everyone gets that pair. (Pairing the board
 *    to make a full house or trips with your own cards does count.)
 *
 * Not considered: opponents' cards (an out may still lose), two-card "backdoor" draws, and hands
 * you could only make with two more cards. Pairing one of your hole cards counts, so overcards
 * add outs: group by `category` to report, say, just the flush outs.
 */
export function outs(hole: readonly Card[], board: readonly Card[]): Out[] {
  const { mine, shared } = toIds(hole, board);
  if (shared.length !== 3 && shared.length !== 4) return [];
  const current = categoryOf(score([...mine, ...shared]));
  const boardRanks = new Set(shared.map((id) => id % 13));
  const found: Out[] = [];
  for (const id of unseen([...mine, ...shared])) {
    const nextBoard = [...shared, id];
    const after = score([...mine, ...nextBoard]);
    const category = categoryOf(after);
    if (category <= current) continue;
    if (category === HandCategory.TwoPair && boardRanks.has(id % 13)) continue;
    const boardAlone = score(nextBoard);
    if (category === categoryOf(boardAlone)) {
      // Only five-card hands can be beaten from inside their own category in a way that matters.
      const fiveCard =
        category === HandCategory.Straight ||
        category === HandCategory.Flush ||
        category === HandCategory.StraightFlush;
      if (!fiveCard || after <= boardAlone) continue;
    }
    found.push({ card: DECK[id] as Card, category });
  }
  return found;
}

/**
 * The chance (0..1) that at least one of `outCount` cards arrives, from your point of view (52
 * minus your two cards and the board are unseen). `cardsToCome` defaults to all that are left:
 * a flush draw (9) on the flop is 0.35 by the river, 0.19 on the next card.
 */
export function hitChance(
  outCount: number,
  boardLength: number,
  cardsToCome: number = 5 - boardLength,
): number {
  const left = 50 - boardLength;
  if (!Number.isInteger(boardLength) || boardLength < 0 || boardLength > 5) {
    throw new RangeError('boardLength must be 0 to 5');
  }
  if (!Number.isInteger(outCount) || outCount < 0 || outCount > left) {
    throw new RangeError('outCount out of range');
  }
  if (!Number.isInteger(cardsToCome) || cardsToCome < 0 || cardsToCome > 5 - boardLength) {
    throw new RangeError('cardsToCome out of range');
  }
  let miss = 1;
  for (let i = 0; i < cardsToCome; i++) miss *= Math.max(0, left - outCount - i) / (left - i);
  return 1 - miss;
}

/**
 * The equity (0..1) a call needs to break even: `toCall / (pot + toCall)`. `pot` is everything
 * already in the middle, including the bet you are facing: calling 40 into 120 needs 0.25.
 * Nothing to call needs 0. For a short all-in call, pass only the part of the pot you can win.
 */
export function potOdds(pot: number, toCall: number): number {
  for (const n of [pot, toCall]) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError('chips must be non-negative integers');
  }
  return toCall === 0 ? 0 : toCall / (pot + toCall);
}

/**
 * Your share of the pot (0..1, split pots counted by share) against `opponents` random hands,
 * estimated over `iterations` random deals of the rest of the board and their cards.
 * Deterministic for a given `randInt`. The error is about 1 / (2 * sqrt(iterations)): roughly
 * ±0.01 at 2,500 and ±0.005 at 10,000 (one standard deviation). Pure and synchronous: to stay
 * within a time budget, call it in batches and average.
 */
export function equityMonteCarlo(
  hole: readonly Card[],
  board: readonly Card[],
  opponents: number,
  iterations: number,
  randInt: RandInt,
): number {
  const { mine, shared } = toIds(hole, board);
  const deck = unseen([...mine, ...shared]);
  const missing = 5 - shared.length;
  if (!Number.isInteger(opponents) || opponents < 1 || missing + 2 * opponents > deck.length) {
    throw new RangeError(`cannot deal ${opponents} opponents`);
  }
  if (!Number.isSafeInteger(iterations) || iterations < 1) {
    throw new RangeError('iterations must be a positive integer');
  }
  const need = missing + 2 * opponents;
  const me = [...mine, ...shared, ...Array<number>(missing).fill(0)];
  const them = me.slice();
  let won = 0;
  for (let n = 0; n < iterations; n++) {
    // Partial Fisher-Yates: only the cards this deal uses are shuffled to the front.
    for (let i = 0; i < need; i++) {
      const span = deck.length - i;
      const j = randInt(span);
      if (!Number.isInteger(j) || j < 0 || j >= span) {
        throw new RangeError(`randInt(${span}) returned ${String(j)}`);
      }
      const a = deck[i] as number;
      deck[i] = deck[i + j] as number;
      deck[i + j] = a;
    }
    for (let i = 0; i < missing; i++) {
      const card = deck[i] as number;
      me[2 + shared.length + i] = card;
      them[2 + shared.length + i] = card;
    }
    const best = scoreIds(me, 7);
    let tied = 1;
    let lost = false;
    for (let o = 0; o < opponents && !lost; o++) {
      them[0] = deck[missing + 2 * o] as number;
      them[1] = deck[missing + 2 * o + 1] as number;
      const theirs = scoreIds(them, 7);
      if (theirs > best) lost = true;
      else if (theirs === best) tied++;
    }
    if (!lost) won += 1 / tied;
  }
  return won / iterations;
}

/**
 * True when no two unseen cards would beat you on the board as it stands (a tie is allowed).
 * Needs a flop at least; later cards can still change it before the river.
 */
export function isNuts(hole: readonly Card[], board: readonly Card[]): boolean {
  const { mine, shared } = toIds(hole, board, 3);
  const best = score([...mine, ...shared]);
  const rest = unseen([...mine, ...shared]);
  const them = [0, 0, ...shared];
  for (let a = 0; a < rest.length; a++) {
    them[0] = rest[a] as number;
    for (let b = a + 1; b < rest.length; b++) {
      them[1] = rest[b] as number;
      if (score(them) > best) return false;
    }
  }
  return true;
}
