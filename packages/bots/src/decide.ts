/**
 * Bot decisions (P58). Pure and deterministic for a given `randInt`. Every action is built from
 * `view.options`, so it is always one the engine accepts.
 */
import { HandCategory, hitChance } from '@felt/engine';
import type { Card, LegalActions, PlayerAction, RandInt } from '@felt/engine';
import { postflopFeatures, tableFeatures } from './features';
import type { Features, PostflopFeatures } from './features';
import { preflopScore } from './preflop';
import type { BotView } from './view';

/** `tag`: tight-aggressive. `lp`: loose-passive. */
export type BotStyle = 'tag' | 'lp';

/** What the bot wants; turned into a legal action by `toAction`. `to` is a street total. */
type Intent = { type: 'fold' } | { type: 'passive' } | { type: 'raise'; to: number };

const FOLD: Intent = { type: 'fold' };
/** Check when free, else call. */
const PASSIVE: Intent = { type: 'passive' };
const raiseTo = (to: number): Intent => ({ type: 'raise', to });
const ALL_IN = raiseTo(Number.MAX_SAFE_INTEGER);

type Chance = (probability: number) => boolean;
const chanceFrom =
  (randInt: RandInt): Chance =>
  (p) =>
    randInt(1000) < p * 1000;

function toAction(intent: Intent, options: LegalActions, playerId: string): PlayerAction {
  const passive: PlayerAction = { type: options.check ? 'check' : 'call', playerId };
  // Never fold for free.
  if (intent.type === 'fold') return options.check ? passive : { type: 'fold', playerId };
  const { raise } = options;
  if (intent.type === 'passive' || !raise) return passive;
  let to = Math.min(raise.max, Math.max(raise.min, Math.round(intent.to)));
  // Leaving a sliver behind is pointless: put it all in.
  if (to >= raise.max * 0.75) to = raise.max;
  return to === raise.max
    ? { type: 'all_in', playerId }
    : { type: raise.type, playerId, amount: to };
}

/**
 * Whether I can raise by at least as much as the call costs. Anything less (or no raise at all)
 * is really a call, so it must pass the same test as one.
 */
function hasRoomToRaise(view: BotView, f: Features): boolean {
  const raise = view.options?.raise;
  return !!raise && raise.max - view.currentBet >= f.toCall;
}

function preflop(
  view: BotView,
  f: Features,
  score: number,
  style: BotStyle,
  chance: Chance,
): Intent {
  const bb = view.bigBlind;
  const stackBb = (f.me.stack + f.me.bet) / bb;
  const late = f.position >= 0.7;
  const headsUp = f.opponents === 1;
  const raisedTo = view.currentBet > bb ? view.currentBet : 0;
  const costBb = f.toCall / bb;
  const premium = score >= 12;
  // A bluff must be a real raise: where it is not possible, the price decides instead.
  const canBluff = hasRoomToRaise(view, f);

  // Short stack: all in or nothing.
  if (stackBb <= 10) {
    const need = (style === 'tag' ? 8 : 7) - (late || headsUp ? 2 : 0) + (raisedTo ? 1 : 0);
    if (score >= need) return style === 'lp' && !premium && f.toCall > 0 ? PASSIVE : ALL_IN;
    // Too weak to commit, but still take a tiny price.
    return f.potOdds <= 0.1 || (f.potOdds <= 0.2 && score >= 3) ? PASSIVE : FOLD;
  }

  // A raise "to": three times the bet, plus one blind per caller already in an unraised pot.
  const callers = view.players.filter((p) => p.bet === view.currentBet).length - 1;
  const open = raisedTo ? raisedTo * 3 : bb * (3 + Math.max(0, callers));

  if (premium) {
    if (chance(style === 'tag' ? 0.9 : 0.35)) return raiseTo(open);
    return PASSIVE;
  }
  // A tiny price (small blind completing, a short all-in): see it with anything playable.
  const cheap = f.toCall > 0 && f.potOdds <= 0.17;
  // Next to nothing to call into a big pot: any two cards.
  if (f.toCall > 0 && f.potOdds <= 0.1) return PASSIVE;

  if (style === 'tag') {
    if (!raisedTo) {
      const need = headsUp ? 5 : late ? 6 : 8;
      if (score >= need) return raiseTo(open);
      // Steal now and then from late position.
      if (canBluff && late && chance(0.12)) return raiseTo(open);
      return cheap && score >= 4 ? PASSIVE : FOLD;
    }
    if (canBluff && chance(0.03) && costBb <= 5) return raiseTo(open);
    if (score >= 10) return costBb <= 25 ? PASSIVE : FOLD;
    if (score >= 9) return costBb <= 10 ? PASSIVE : FOLD;
    if (score >= 7) return costBb <= (late ? 5 : 3) ? PASSIVE : FOLD;
    return cheap && score >= 5 ? PASSIVE : FOLD;
  }

  // Loose-passive: limps and calls with a lot, rarely raises.
  if (score >= 9 && chance(raisedTo ? 0.05 : 0.2)) return raiseTo(open);
  if (!raisedTo) return score >= 3 || cheap || chance(0.35) ? PASSIVE : FOLD;
  if (score >= 9) return PASSIVE;
  if (score >= 6) return costBb <= 12 ? PASSIVE : FOLD;
  if (score >= 3) return costBb <= 5 ? PASSIVE : FOLD;
  return cheap || (costBb <= 3 && chance(0.25)) ? PASSIVE : FOLD;
}

function postflop(
  view: BotView,
  f: PostflopFeatures,
  style: BotStyle,
  chance: Chance,
  randInt: RandInt,
): Intent {
  const tag = style === 'tag';
  const { bucket, pot, toCall } = f;
  // Pot-sized fraction on top of the call, varied a little so sizes do not give the hand away.
  const sized = (fraction: number): Intent =>
    raiseTo(view.currentBet + (pot + toCall) * (fraction + (randInt(21) - 10) / 100));
  // Raising a hand that is not a monster, only where it is more than a call in disguise.
  const raises = (p: number) => hasRoomToRaise(view, f) && chance(p);
  // Bluffs are rarer into a crowd and more common in position; an all-in player cannot be bluffed.
  const bluff = view.players.some((p) => p.status === 'all_in')
    ? 0
    : ((tag ? 0.16 : 0.05) * (0.5 + f.position)) / Math.max(1, f.opponents);
  // The board's own hand (we can only split it) is never worth betting for value.
  const value = f.usesHole;

  if (toCall === 0) {
    if (bucket === 'monster' && value) return chance(tag ? 0.85 : 0.55) ? sized(0.7) : PASSIVE;
    if (bucket === 'strong' && value) return chance(tag ? 0.75 : 0.3) ? sized(0.6) : PASSIVE;
    if (bucket === 'draw') return chance(tag ? 0.5 : 0.1) ? sized(0.55) : PASSIVE;
    if (bucket === 'medium' && value) return chance(tag ? 0.25 : 0.08) ? sized(0.4) : PASSIVE;
    return chance(bluff) ? sized(0.55) : PASSIVE;
  }

  if (f.nuts) return value && chance(tag ? 0.9 : 0.5) ? sized(0.9) : PASSIVE;
  if (bucket === 'monster') return value && chance(tag ? 0.7 : 0.2) ? sized(0.8) : PASSIVE;

  // Equity was measured against random hands; somebody betting usually has better than that.
  const pressure = Math.min(1, toCall / Math.max(1, pot - toCall));
  // Unpaired hands flatter themselves the most.
  const unpaired = f.hand.category === HandCategory.HighCard ? (tag ? 0.6 : 0.85) : 1;
  // The bigger the bet, the more a middling hand is discounted (much more by `tag`).
  const adjusted = f.equity * f.strength ** ((tag ? 2 : 0.5) * pressure) * unpaired;
  const slack = tag ? 0 : 0.08;

  if (bucket === 'strong') {
    if (value && raises(tag ? 0.25 : 0.05)) return sized(0.7);
    return adjusted + slack + 0.1 >= f.potOdds ? PASSIVE : FOLD;
  }
  if (bucket === 'draw') {
    if (raises(tag ? 0.2 : 0.03)) return sized(0.7);
    // The next card only, with a little extra for what a hit can still win; all of them when
    // calling puts me all in.
    const cards = toCall >= f.me.stack ? 5 - view.board.length : Math.min(1, 5 - view.board.length);
    const next = hitChance(f.drawOuts, view.board.length, cards);
    return Math.max(next + 0.08, adjusted) + slack >= f.potOdds ? PASSIVE : FOLD;
  }
  if (tag && raises(bluff / 4)) return sized(0.8);
  return adjusted + slack >= f.potOdds ? PASSIVE : FOLD;
}

/**
 * The action of the player on turn in `view`, who holds `hole`. Throws RangeError when nobody is
 * on turn. `randInt` is the only source of variety.
 */
export function decide(
  view: BotView,
  hole: readonly [Card, Card],
  style: BotStyle,
  randInt: RandInt,
): PlayerAction {
  const chance = chanceFrom(randInt);
  const { options } = view;
  const table = tableFeatures(view);
  const intent =
    view.board.length < 3
      ? preflop(view, table, preflopScore(hole), style, chance)
      : postflop(view, postflopFeatures(view, hole, randInt), style, chance, randInt);
  return toAction(intent, options as LegalActions, table.me.playerId);
}
