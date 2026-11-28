import { cardRank, cardSuit, rankValue } from '@felt/engine';
import type { Card } from '@felt/engine';

/**
 * Starting-hand strength by Bill Chen's formula: -1 (72o) to 20 (AA). Roughly: 12 and up is
 * premium (JJ+, AKs), 9 strong (TT, AKo), 7 medium (88, KJs), 5 speculative.
 */
export function preflopScore(hole: readonly [Card, Card]): number {
  const [a, b] = hole.map((c) => rankValue(cardRank(c))) as [number, number];
  const high = Math.max(a, b);
  const low = Math.min(a, b);
  const base = high === 14 ? 10 : high === 13 ? 8 : high === 12 ? 7 : high === 11 ? 6 : high / 2;
  if (high === low) return Math.ceil(Math.max(base * 2, 5));
  const gap = high - low - 1;
  let score = base - (gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5);
  if (cardSuit(hole[0]) === cardSuit(hole[1])) score += 2;
  if (gap <= 1 && high < 12) score += 1;
  return Math.ceil(score);
}
