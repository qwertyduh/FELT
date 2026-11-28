/**
 * Practice hints (P61). `HintStrip` sits in the page between the felt and the player's cards;
 * `Advice` takes the felt's place (with its own copy of the board). Neither lies over anything,
 * so the board, the player's cards and the action bar are never covered.
 */
import type { Hint } from '@felt/bots';
import type { CardString } from '@felt/protocol';
import { hintFigures, textSuits } from '../../lib/practice';
import { Board } from '../cards/Board';
import { ScrollMore } from '../ScrollMore';

/** `undefined`: still being worked out. `null`: it could not be. */
export type HintState = Hint | null | undefined;

const waiting = (hint: null | undefined) =>
  hint === null ? 'No hint this time.' : 'Working it out…';

function Figures({ hint, boardCards }: { hint: Hint; boardCards: number }) {
  const figures = hintFigures(hint, boardCards);
  return (
    <dl className="flex justify-between gap-2">
      {(
        [
          ['Outs', figures.outs],
          ['Pot odds', figures.potOdds],
          ['Equity', figures.equity],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="flex flex-col whitespace-nowrap">
          <dt className="text-[11px] leading-3 text-cream/75">{label}</dt>
          <dd className="text-sm leading-4 font-semibold text-cream tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function HintStrip({
  on,
  turn,
  folded,
  paused,
  hint,
  boardCards,
  onAsk,
}: {
  /** The hints toggle. */
  on: boolean;
  /** The player's own turn. */
  turn: boolean;
  folded: boolean;
  paused: boolean;
  hint: HintState;
  boardCards: number;
  onAsk: () => void;
}) {
  return (
    <div className="flex h-13 shrink-0 items-center gap-2 pt-1">
      <div data-testid="hints" className="min-w-0 flex-1 text-center">
        {!on ? null : !turn ? (
          <p className="text-sm leading-tight text-cream/60">
            {paused
              ? 'Paused.'
              : folded
                ? 'You folded. The bots play on.'
                : 'Hints show on your turn.'}
          </p>
        ) : !hint ? (
          <p className="text-sm text-cream/75">{waiting(hint)}</p>
        ) : (
          <>
            <p className="truncate text-xs leading-4 font-semibold text-brass">{hint.handRank}</p>
            <Figures hint={hint} boardCards={boardCards} />
          </>
        )}
      </div>
      <button
        type="button"
        className="min-h-11 w-28 shrink-0 rounded-xl border border-brass px-1 text-sm leading-tight font-semibold text-brass active:brightness-90 disabled:border-felt-700 disabled:text-cream/30"
        disabled={!turn}
        onClick={onAsk}
      >
        What should I do?
      </button>
    </div>
  );
}

const ADVISE = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' } as const;

export function Advice({
  hint,
  board,
  onClose,
}: {
  hint: HintState;
  board: readonly CardString[];
  onClose: () => void;
}) {
  return (
    <div
      data-testid="advice"
      className="flex min-h-64 flex-1 basis-0 flex-col items-center gap-2 pt-1"
    >
      {/* Smaller on a short screen: the explanation needs the room. */}
      <div className="flex w-full shrink-0 justify-center [@media(max-height:600px)]:px-14">
        <Board cards={board} />
      </div>
      <ScrollMore
        role="status"
        className="w-full flex-1 overflow-hidden rounded-xl border-2 border-brass bg-felt-950 [&>[role=status]]:px-3 [&>[role=status]]:py-1"
      >
        {hint ? (
          <>
            <p className="font-display text-xl font-semibold text-brass">
              {hint.suggestion === 'all_in' ? 'Go all in' : ADVISE[hint.suggestion]}
            </p>
            <div className="py-1">
              <Figures hint={hint} boardCards={board.length} />
            </div>
            <p data-testid="explanation" className="text-sm leading-snug text-cream">
              {textSuits(hint.explanation)}
            </p>
          </>
        ) : (
          <p className="text-base text-cream/75">{waiting(hint)}</p>
        )}
      </ScrollMore>
      <button
        type="button"
        className="min-h-11 w-full shrink-0 rounded-xl border border-brass text-base font-semibold text-brass active:brightness-90"
        onClick={onClose}
      >
        Back to the table
      </button>
    </div>
  );
}
