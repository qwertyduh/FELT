/**
 * One playing card, face up or down (P49). Four colours, one per suit, and always the suit's shape
 * too, so colour is never the only cue. The shapes are drawn (not font characters, which some
 * phones turn into emoji). The card takes its width from `className`; everything on it scales.
 */
import type { CardString } from '@felt/protocol';
import { cardName, rankOf, suitOf } from '../../lib/cards';
import { COLOUR, SHAPE } from './suits';

const BASE = '@container relative block aspect-[5/7] shrink-0';

export function PlayingCard({ card, className = '' }: { card: CardString; className?: string }) {
  const suit = suitOf(card);
  return (
    <span
      role="img"
      aria-label={cardName(card)}
      data-card-face={card}
      className={`${BASE} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex flex-col items-center justify-center gap-[4cqw] rounded-[12cqw] bg-card shadow-sm shadow-black/50 ${COLOUR[suit]}`}
      >
        <span className="text-[62cqw] leading-[0.9] font-bold tracking-tighter tabular-nums">
          {rankOf(card)}
        </span>
        <svg viewBox="0 0 24 24" data-suit={suit} className="w-[58cqw] fill-current">
          <path d={SHAPE[suit]} />
        </svg>
      </span>
    </span>
  );
}

/** Decorative: whoever holds it is named by what is around it. */
export function CardBack({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" data-card-back className={`${BASE} ${className}`}>
      <span className="absolute inset-0 rounded-[12cqw] border-[8cqw] border-card bg-[repeating-linear-gradient(45deg,var(--color-chip-back)_0_2px,var(--color-brass-dim)_2px_4px)] shadow-sm shadow-black/50" />
    </span>
  );
}
