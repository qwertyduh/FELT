/**
 * Allocation-free hand scorer for the odds code (P57), where `bestOf7` is far too slow.
 * Internal: not exported from the package. A card is `suit * 13 + rank` (the order of
 * `createDeck`), and the score packs category and tiebreak exactly as `hand.ts` does, so a
 * bigger number is a better hand. Takes any 1 to 7 distinct cards.
 */
import { HandCategory } from './hand';

const BASE = 15;
export const CATEGORY_UNIT = BASE ** 5;

const POP = new Uint8Array(8192);
/** Rank value (5..14) of the best straight in a 13-bit rank mask, or 0. */
const STRAIGHT = new Uint8Array(8192);
for (let m = 1; m < 8192; m++) {
  POP[m] = (POP[m >> 1] as number) + (m & 1);
  const withLowAce = (m << 1) | (m >> 12);
  for (let low = 9; low >= 0; low--) {
    if (((withLowAce >> low) & 31) === 31) {
      STRAIGHT[m] = low + 5;
      break;
    }
  }
}

const topBit = (m: number): number => 31 - Math.clz32(m);
const without = (m: number, bit: number): number => (bit < 0 ? m : m & ~(1 << bit));

/** The `n` highest ranks of `mask` as base-15 digits, high first, 0 where it runs out. */
function digits(mask: number, n: number): number {
  let m = mask;
  let out = 0;
  for (let i = 0; i < n; i++) {
    const bit = topBit(m);
    out = out * BASE + (bit < 0 ? 0 : bit + 2);
    m = without(m, bit);
  }
  return out;
}

const pack = (category: number, tiebreak: number, used: number): number =>
  category * CATEGORY_UNIT + tiebreak * BASE ** (5 - used);

export function scoreIds(ids: ArrayLike<number>, count: number): number {
  let m1 = 0;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  let c = 0;
  let d = 0;
  let h = 0;
  let s = 0;
  for (let i = 0; i < count; i++) {
    const id = ids[i] as number;
    const bit = 1 << (id % 13);
    if (id < 13) c |= bit;
    else if (id < 26) d |= bit;
    else if (id < 39) h |= bit;
    else s |= bit;
    m4 |= m3 & bit;
    m3 |= m2 & bit;
    m2 |= m1 & bit;
    m1 |= bit;
  }
  // With 7 cards a flush rules out quads and a full house, so it can be settled first.
  const flush =
    (POP[c] as number) >= 5
      ? c
      : (POP[d] as number) >= 5
        ? d
        : (POP[h] as number) >= 5
          ? h
          : (POP[s] as number) >= 5
            ? s
            : 0;
  if (flush) {
    const high = STRAIGHT[flush] as number;
    if (high) {
      return pack(high === 14 ? HandCategory.RoyalFlush : HandCategory.StraightFlush, high, 1);
    }
    return pack(HandCategory.Flush, digits(flush, 5), 5);
  }
  if (m4) {
    const q = topBit(m4);
    return pack(HandCategory.FourOfAKind, (q + 2) * BASE + digits(without(m1, q), 1), 2);
  }
  const t = topBit(m3);
  if (t >= 0) {
    const pairs = without(m2, t);
    if (pairs) return pack(HandCategory.FullHouse, (t + 2) * BASE + digits(pairs, 1), 2);
  }
  const high = STRAIGHT[m1] as number;
  if (high) return pack(HandCategory.Straight, high, 1);
  if (t >= 0) {
    return pack(HandCategory.ThreeOfAKind, (t + 2) * BASE ** 2 + digits(without(m1, t), 2), 3);
  }
  const p = topBit(m2);
  if (p >= 0) {
    const q = topBit(without(m2, p));
    if (q >= 0) {
      const kicker = digits(without(without(m1, p), q), 1);
      return pack(HandCategory.TwoPair, ((p + 2) * BASE + q + 2) * BASE + kicker, 3);
    }
    return pack(HandCategory.Pair, (p + 2) * BASE ** 3 + digits(without(m1, p), 3), 4);
  }
  return pack(HandCategory.HighCard, digits(m1, 5), 5);
}
