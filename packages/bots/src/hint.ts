/**
 * Practice hints (P59): the numbers and a template explanation for the player on turn. It reads a
 * `BotView` and your own two cards, nothing else. Pure; `randInt` drives the equity estimate.
 *
 * The advice follows these rules, so it never argues with its own numbers:
 * - nothing to call: check, bet or raise, never fold;
 * - a call is only suggested when equity is at least the price;
 * - a raise is only suggested when `view.options` allows one;
 * - equity is against random hands, so a fold despite a good enough number says why.
 */
import {
  HandCategory,
  cardRank,
  cardSuit,
  equityMonteCarlo,
  handName,
  hitChance,
  rankValue,
} from '@felt/engine';
import type { Card, HandCategoryValue, PlayerAction, RandInt } from '@felt/engine';
import { postflopFeatures, tableFeatures } from './features';
import type { Features, PostflopFeatures } from './features';
import { preflopScore } from './preflop';
import type { BotView } from './view';

export interface OutGroup {
  /** The hand these cards would make. */
  category: HandCategoryValue;
  cards: Card[];
}

export interface Hint {
  /** Your hand now, e.g. "Pair of Kings". */
  handRank: string;
  /** Cards that would improve you if dealt next, strongest result first. Flop and turn only. */
  outs: OutGroup[];
  /** Equity a call needs to break even (0 when checking is free). */
  potOdds: number;
  /** Estimated share of the pot (0..1) against random hands. */
  equity: number;
  /** The advised action; always one of the choices in `view.options`. */
  suggestion: PlayerAction['type'];
  explanation: string;
}

interface Advice {
  suggestion: PlayerAction['type'];
  why: string;
}

const MAKES = [
  'a high card',
  'a pair',
  'two pair',
  'three of a kind',
  'a straight',
  'a flush',
  'a full house',
  'four of a kind',
  'a straight flush',
  'a royal flush',
] as const;

const DRAWS: ReadonlySet<number> = new Set([
  HandCategory.Straight,
  HandCategory.Flush,
  HandCategory.StraightFlush,
  HandCategory.RoyalFlush,
]);

const SYMBOL = { c: '\u2663', d: '\u2666', h: '\u2665', s: '\u2660' } as const;
const show = (card: Card): string =>
  `${cardRank(card) === 'T' ? '10' : cardRank(card)}${SYMBOL[cardSuit(card)]}`;

/** The hand in beginner's words: "no pair yet, Ace high" rather than "High card, Ace". */
function inWords(category: number, name: string, more: boolean): string {
  if (category !== HandCategory.HighCard) return name;
  return `no pair${more ? ' yet' : ''}, ${name.replace('High card, ', '')} high`;
}

// Equity is rounded down and the price up, so "35% beats 25%" is never an artefact of rounding.
const down = (x: number): number => Math.floor(x * 100 + 1e-9);
const up = (x: number): number => Math.ceil(x * 100 - 1e-9);
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The advice to put chips in as a bet or raise; the caller has checked that it is allowed. */
function aggressive(view: BotView, reason: string): Advice {
  const raise = view.options?.raise;
  if (!raise) throw new RangeError('raising is not open');
  if (raise.min === raise.max) return { suggestion: 'all_in', why: `${reason}, so go all in.` };
  return { suggestion: raise.type, why: `${reason}, so ${raise.type}.` };
}

/** A raise that is at least as big as the call; anything smaller is really just a call. */
function canRaise(view: BotView, f: Features): boolean {
  const raise = view.options?.raise;
  return !!raise && raise.max - view.currentBet >= f.toCall;
}

/** "Calling costs 40 ... you need 25%." */
function priceLine(f: Features, splitOnly: boolean): string {
  if (f.toCall === 0) return 'Checking is free.';
  const need = splitOnly
    ? ''
    : `, so a call needs to win at least ${up(f.potOdds)}% of the time to break even`;
  return f.toCall >= f.me.stack
    ? `Calling puts you all in for ${f.toCall}, and the part of the pot you can win is ${f.pot}${need}.`
    : `Calling costs ${f.toCall} and the pot is ${f.pot}${need}.`;
}

const clears = (equity: number, f: Features): boolean => down(equity) >= up(f.potOdds);

/** The plain price decision: call. Only used once `clears` is true. */
function call(equity: number, f: Features): Advice {
  const close = down(equity) - up(f.potOdds) < 3;
  const tail = close ? ' It is very close, so folding is fine too.' : '';
  return {
    suggestion: 'call',
    why: `Your ${down(equity)}% is at least the ${up(f.potOdds)}% you need, so call.${tail}`,
  };
}

const tooExpensive = (equity: number, f: Features): Advice => ({
  suggestion: 'fold',
  why: `Your ${down(equity)}% is less than the ${up(f.potOdds)}% you need, so fold.`,
});

const cautious = (equity: number, f: Features, but: string): Advice => ({
  suggestion: 'fold',
  why: `On paper your ${down(equity)}% covers the ${up(f.potOdds)}% you need, but ${but}, so folding is safer.`,
});

// ---------- Before the flop ----------

function startingLabel(score: number): string {
  if (score >= 12) return 'a premium';
  if (score >= 9) return 'a strong';
  if (score >= 7) return 'a decent';
  if (score >= 5) return 'a speculative';
  return 'a weak';
}

function preflopImprove(hole: readonly [Card, Card]): string {
  const [a, b] = hole.map((c) => rankValue(cardRank(c))) as [number, number];
  if (a === b) return 'Another card of your rank on the board would give you three of a kind.';
  const ways = ['pair one of your cards'];
  if (cardSuit(hole[0]) === cardSuit(hole[1])) ways.push('make a flush');
  // Both cards fit in one straight when at most four ranks apart; an Ace also plays low.
  const low = (v: number) => (v === 14 ? 1 : v);
  const gap = Math.min(Math.abs(a - b), Math.abs(low(a) - low(b)));
  if (gap <= 4) ways.push('make a straight using both');
  const last = ways.pop() as string;
  const list = ways.length ? `${ways.join(', ')} or ${last}` : last;
  return `With five board cards to come you could ${list}.`;
}

function preflopAdvice(view: BotView, f: Features, score: number, equity: number): Advice {
  const bb = view.bigBlind;
  const raised = view.currentBet > bb;
  const costBb = f.toCall / bb;
  const label = startingLabel(score);

  if (canRaise(view, f)) {
    const openAt = f.opponents === 1 ? 5 : f.position >= 0.7 ? 6 : 8;
    const wants = raised
      ? score >= 14 || (score >= 12 && costBb <= 10)
      : score >= (f.toCall === 0 ? 9 : openAt);
    const under = f.toCall > 0 && !clears(equity, f);
    // Someone already all in cannot be made to fold, so then the price has to be right.
    const allIn = view.players.some((p) => p.status === 'all_in');
    if (wants && !(under && allIn)) {
      const reason =
        score >= 9
          ? 'This is a strong hand to raise with'
          : f.opponents === 1
            ? 'Against just one player this hand is worth a raise'
            : f.position >= 0.7
              ? 'Acting late, this hand is worth a raise'
              : 'This hand is worth a raise';
      const share = 1 / (f.opponents + 1);
      const ahead =
        down(equity) > up(share) ? ` and it wins more than an equal share (${up(share)}%)` : '';
      const advice = aggressive(view, `${reason}${ahead}`);
      // A raise can be right although a call is not, because it can make others fold.
      const price = `Your ${down(equity)}% is under that price if everyone stays in, but a raise often makes players fold`;
      return under ? { ...advice, why: `${price}. ${advice.why}` } : advice;
    }
  }
  if (f.toCall === 0) {
    return {
      suggestion: 'check',
      why: view.options?.raise
        ? 'This hand is not worth raising, so check.'
        : 'Raising is not open to you, so check.',
    };
  }
  if (!clears(equity, f)) return tooExpensive(equity, f);
  // A raiser holds better than random: weaker hands need a smaller raise.
  const limit = score >= 12 ? Infinity : score >= 10 ? 25 : score >= 9 ? 10 : score >= 7 ? 5 : 0;
  if (raised && f.potOdds > 0.17 && costBb > limit) {
    return cautious(
      equity,
      f,
      `a raiser usually holds better than a random hand and this is too much to pay with ${label} starting hand`,
    );
  }
  return call(equity, f);
}

// ---------- Flop, turn and river ----------

/** The category the board makes by itself from matching ranks (what everybody has). */
function boardPairs(board: readonly Card[]): number {
  const counts = new Map<string, number>();
  for (const c of board) counts.set(cardRank(c), (counts.get(cardRank(c)) ?? 0) + 1);
  const [first = 0, second = 0] = [...counts.values()].sort((a, b) => b - a);
  if (first === 4) return HandCategory.FourOfAKind;
  if (first === 3) return second >= 2 ? HandCategory.FullHouse : HandCategory.ThreeOfAKind;
  if (first === 2) return second === 2 ? HandCategory.TwoPair : HandCategory.Pair;
  return HandCategory.HighCard;
}

/** True when the matching cards that name the hand are all on the board. */
function fromBoard(hand: PostflopFeatures['hand'], board: readonly Card[]): boolean {
  const on = (i: number) => board.filter((c) => rankValue(cardRank(c)) === hand.tiebreak[i]).length;
  switch (hand.category) {
    case HandCategory.Pair:
      return on(0) >= 2;
    case HandCategory.TwoPair:
      return on(0) >= 2 && on(1) >= 2;
    case HandCategory.ThreeOfAKind:
      return on(0) >= 3;
    case HandCategory.FullHouse:
      return on(0) >= 3 && on(1) >= 2;
    case HandCategory.FourOfAKind:
      return on(0) >= 4;
    default:
      return false;
  }
}

function groupOuts(f: PostflopFeatures): OutGroup[] {
  const groups = new Map<HandCategoryValue, Card[]>();
  for (const o of f.outs) groups.set(o.category, [...(groups.get(o.category) ?? []), o.card]);
  return [...groups].sort(([a], [b]) => b - a).map(([category, cards]) => ({ category, cards }));
}

function improveLine(view: BotView, groups: readonly OutGroup[]): string {
  const n = view.board.length;
  if (n === 5) return 'All the cards are out, so your hand is final.';
  const total = groups.reduce((sum, g) => sum + g.cards.length, 0);
  // `outs` leaves out upgrades that come from the board, so such cards may still exist.
  if (total === 0) {
    return 'You have no outs: if a next card does move your hand up, it is only because of a pair or pattern on the board that other players share.';
  }
  const parts = groups.map((g) => `${g.cards.length} for ${MAKES[g.category]}`).join(', ');
  const next = Math.round(hitChance(total, n, 1) * 100);
  const odds =
    n === 3
      ? `about ${next}% on the next card, ${Math.round(hitChance(total, n) * 100)}% by the river`
      : `about ${next}% on the last card`;
  const outs = total === 1 ? '1 card (an "out") improves' : `${total} cards ("outs") improve`;
  return `${outs} your hand: ${parts}; the chance of getting one is ${odds}.`;
}

function postflopAdvice(view: BotView, f: PostflopFeatures): Advice {
  const { hand, equity } = f;
  const n = view.board.length;
  const shared = boardPairs(view.board);
  // My cards add something the board does not give everybody.
  const own = f.usesHole && !fromBoard(hand, view.board);
  const bigHand = own && hand.category >= Math.max(HandCategory.TwoPair, shared + 2);

  if (f.toCall === 0) {
    if (!view.options?.raise) {
      return { suggestion: 'check', why: 'There is nobody left to bet against, so check.' };
    }
    const unbeatable = n === 5 && f.nuts && f.usesHole;
    const value = own && hand.category >= HandCategory.Pair && f.strength >= 0.7;
    if (unbeatable) return aggressive(view, 'No hand can beat yours');
    if (value || (f.nuts && f.usesHole)) {
      if (equity >= 0.5) {
        return aggressive(view, 'Your hand is likely the best and worse hands can pay you');
      }
      // With several opponents a bet can pay while winning less than half the time, but only
      // when the number shown really is above an equal share.
      const share = up(1 / (f.opponents + 1));
      if (down(equity) > share) {
        return aggressive(
          view,
          `You win more than an equal share (${share}%) and worse hands can pay you`,
        );
      }
    }
    const why = !f.usesHole
      ? 'Your own cards add nothing to the board, so check.'
      : n === 5
        ? 'Your hand is not strong enough to bet for value, so check.'
        : 'This hand is not strong enough to bet, so check.';
    return { suggestion: 'check', why };
  }

  // On the river the nuts cannot lose, whatever the price.
  if (n === 5 && f.nuts) {
    if (f.usesHole && canRaise(view, f)) return aggressive(view, 'No hand can beat yours');
    const why = f.usesHole
      ? 'No hand can beat yours, so you win or split: do not fold, call.'
      : 'Folding would give up your share, so call.';
    return { suggestion: 'call', why };
  }
  if (!clears(equity, f)) return tooExpensive(equity, f);
  if (canRaise(view, f) && bigHand && f.strength >= 0.75) {
    return aggressive(view, 'Your hand is strong and worth more chips');
  }

  // Cheap enough, or a hand that holds up against a real bet: call. The same discount as `tag`.
  const pressure = Math.min(1, f.toCall / Math.max(1, f.pot - f.toCall));
  const unpaired = hand.category === HandCategory.HighCard ? 0.6 : 1;
  const adjusted = equity * f.strength ** (2 * pressure) * unpaired;
  if (f.potOdds <= 0.1 || f.nuts || bigHand || adjusted >= f.potOdds) return call(equity, f);

  // A straight or flush draw is judged by what actually arrives.
  const draws = f.outs.filter((o) => DRAWS.has(o.category)).length;
  if (n < 5 && hand.category < HandCategory.Straight && draws >= 4) {
    // No more betting when I or every opponent is all in: then both cards come for this price.
    const noMore =
      f.toCall >= f.me.stack ||
      view.players.every((p) => p.seat === f.me.seat || p.status !== 'active');
    const cards = noMore ? 5 - n : 1;
    const hit = hitChance(draws, n, cards);
    if (hit + 0.08 >= f.potOdds) return call(equity, f);
    // With a pair or better already, the draw is not the whole story.
    if (hand.category === HandCategory.HighCard) {
      const when = cards === 2 ? 'by the river' : 'on the next card';
      const again = !noMore && n === 3 ? ' and you may have to pay again after it' : '';
      return cautious(
        equity,
        f,
        `a straight or flush arrives only about ${Math.round(hit * 100)}% of the time ${when}${again}`,
      );
    }
  }
  return cautious(equity, f, 'someone who bets usually holds better than a random hand');
}

/**
 * The hint for the player on turn in `view`, who holds `hole`: call it only on your own turn.
 * Throws RangeError when nobody is on turn. `iterations` trades speed for accuracy (the default
 * is within a point or so).
 */
export function hint(
  view: BotView,
  hole: readonly [Card, Card],
  randInt: RandInt,
  iterations = 4000,
): Hint {
  let handRank: string;
  let have: string;
  let improve: string;
  let advice: Advice;
  let groups: OutGroup[] = [];
  // River only: my best five are the board's. If it is also unbeatable, all anyone can do is split.
  let boardOnly = false;
  let splitOnly = false;
  let f: Features;
  let equity: number;

  if (view.board.length < 3) {
    f = tableFeatures(view);
    equity = equityMonteCarlo(hole, view.board, f.opponents, iterations, randInt);
    const [high, low] = hole.map((c) => rankValue(cardRank(c))).sort((a, b) => b - a) as [
      number,
      number,
    ];
    const category = high === low ? HandCategory.Pair : HandCategory.HighCard;
    handRank = handName({ category, tiebreak: [high] });
    const score = preflopScore(hole);
    const suited = cardSuit(hole[0]) === cardSuit(hole[1]) ? ', suited (same suit)' : '';
    const words = inWords(category, handRank, true);
    have = `You have ${hole.map(show).join(' ')}${suited}: ${words}. This is ${startingLabel(score)} starting hand.`;
    improve = preflopImprove(hole);
    advice = preflopAdvice(view, f, score, equity);
  } else {
    const post = postflopFeatures(view, hole, randInt, iterations);
    f = post;
    equity = post.equity;
    handRank = handName(post.hand);
    boardOnly = !post.usesHole;
    splitOnly = boardOnly && post.nuts;
    const note = boardOnly
      ? ' (the board alone is this good, so everyone has at least this)'
      : fromBoard(post.hand, view.board)
        ? ' (the matching cards are on the board, so everyone has them)'
        : '';
    have = `You have: ${inWords(post.hand.category, handRank, view.board.length < 5)}${note}.`;
    groups = groupOuts(post);
    improve = improveLine(view, groups);
    advice = postflopAdvice(view, post);
  }

  const against = plural(f.opponents, 'random hand');
  const caveat = '(an estimate: players who bet often hold better than random)';
  const chances = splitOnly
    ? `Nobody can beat the board, so you cannot win the pot alone, only split it: against ${against} your share is about ${down(equity)}%.`
    : boardOnly
      ? `Against ${against} your average share of the pot, counting splits, is about ${down(equity)}% ${caveat}.`
      : `Against ${against} you would win about ${down(equity)}% of the time ${caveat}.`;
  return {
    handRank,
    outs: groups,
    potOdds: f.potOdds,
    equity,
    suggestion: advice.suggestion,
    explanation: [have, improve, chances, priceLine(f, splitOnly), advice.why].join(' '),
  };
}
