/** The name, dealt: one card per letter, one suit per card, fanned like a hand being held up. */
import { COLOUR, SHAPE } from './cards/suits';

const CARDS = [
  { letter: 'F', suit: 's', place: '-rotate-12 translate-y-3' },
  { letter: 'E', suit: 'h', place: '-rotate-4' },
  { letter: 'L', suit: 'd', place: 'rotate-4' },
  { letter: 'T', suit: 'c', place: 'rotate-12 translate-y-3' },
] as const;

export function Wordmark({ name }: { name: string }) {
  return (
    <h1 aria-label={name} className="flex justify-center">
      {CARDS.map((c, i) => (
        <span key={c.letter} aria-hidden="true" className={`-mx-0.5 ${c.place}`}>
          {/* The deal animates this inner box, so it does not undo the fan above. */}
          <span
            className={`flex aspect-[5/7] w-18 flex-col items-center justify-center gap-1 rounded-xl bg-card shadow-lg shadow-black/50 ${COLOUR[c.suit]}`}
            style={{
              animation: `felt-rise 320ms cubic-bezier(0.2, 0.7, 0.2, 1) ${i * 90}ms both`,
            }}
          >
            <span className="font-display text-5xl leading-none font-bold">{c.letter}</span>
            <svg viewBox="0 0 24 24" className="w-6 fill-current">
              <path d={SHAPE[c.suit]} />
            </svg>
          </span>
        </span>
      ))}
    </h1>
  );
}
