/**
 * Practice hands (P61): the multiplayer table, result banner, hand ranks and action bar reading the
 * local runner's store, plus hints, pause, the Next hand button and a new session. Nothing here
 * touches the network. As in a room, what is shown is the room as the table may show it
 * (`useShownRoom`), while the action bar acts on the real one.
 */
import { useSheetFocus } from '../../lib/useSheetFocus';
import { Announcer } from '../Announcer';
import { useEffect, useRef, useState } from 'react';
import type { PublicRoomState } from '@felt/protocol';
import { useStore } from 'zustand';
import { OUTLINE, SOLID } from '../../lib/actionUi';
import { readHints, saveHints } from '../../lib/practice';
import { TableStoreContext } from '../../lib/realtime/tableStore';
import { usePressGuard } from '../../lib/usePressGuard';
import { useShownRoom } from '../../lib/useShownRoom';
import { useStillCards } from '../../lib/useStillCards';
import { useTurnSignal } from '../../lib/useTurnSignal';
import { useWakeLock } from '../../lib/useWakeLock';
import {
  createLocalRunner,
  useLocalSession,
  type LocalConfig,
  type LocalRunner,
} from '../../local';
import { ACTION_ARM_MS, ActionBar } from '../ActionBar';
import { TableHandRanks } from '../hand-ranks/TableHandRanks';
import { ResultBanner } from '../ResultBanner';
import { Table, TableSummary } from '../Table';
import { Advice, HintStrip, type HintState } from './HintPanel';

/** Next hand appears where Call or Check just was: a second tap must not skip the result. */
export const PRACTICE_NEXT_ARM_MS = 800;
/** Longer for the end of a session: its tap throws the table away. */
export const PRACTICE_OVER_ARM_MS = 1_500;

const TOOL =
  'min-h-11 min-w-11 shrink-0 rounded-xl border border-felt-700 px-2 text-sm font-semibold text-brass active:brightness-90 disabled:text-cream/30 aria-pressed:border-brass aria-pressed:bg-felt-700 aria-pressed:text-cream';

/**
 * Next hand, Resume or New session, laid in the action bar's own place, where it has no buttons
 * then. The right-hand column stays free for the bar's Show.
 */
function SlotButton({
  id,
  label,
  detail,
  armMs,
  onTap,
}: {
  id: string;
  label: string;
  detail?: string;
  armMs: number;
  onTap: () => void;
}) {
  const { list, held, isStill } = useStillCards<HTMLDivElement>(true, armMs);
  const guard = usePressGuard();
  return (
    <div ref={list} className="pointer-events-none absolute inset-x-0 bottom-0 grid grid-cols-3">
      <button
        type="button"
        data-card={id}
        className={`${SOLID} pointer-events-auto col-span-2 mr-1`}
        disabled={held.has(id)}
        onPointerDown={() => guard.press(isStill(id) ? id : null)}
        onClick={(e) => {
          if (guard.took(id, e) && isStill(id)) onTap();
        }}
      >
        <span>{label}</span>
        {detail && <span className="text-sm">{detail}</span>}
      </button>
    </div>
  );
}

/** The player's turn the hint is for, and the hint once it has been worked out. */
function useHint(runner: LocalRunner, turnKey: string | null, wanted: boolean): HintState {
  const [got, setGot] = useState<{ key: string; hint: HintState } | null>(null);
  const done = useRef<string | null>(null);
  useEffect(() => {
    // Once per turn: working it out again (after a pause) would nudge the estimate.
    if (turnKey === null || !wanted || done.current === turnKey) return;
    let stale = false;
    const take = (hint: HintState) => {
      if (stale) return;
      if (hint) done.current = turnKey;
      setGot({ key: turnKey, hint });
    };
    // Nothing is awaited: after `dispose` this may never settle.
    runner.hint().then(take, () => take(null));
    return () => {
      stale = true;
    };
  }, [runner, turnKey, wanted]);
  return got && got.key === turnKey ? got.hint : undefined;
}

/** Asked before throwing a session away. */
function NewSheet({
  onFresh,
  onSetup,
  onClose,
}: {
  onFresh: () => void;
  onSetup: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  useSheetFocus(dialog, onClose, { trap: true });
  return (
    <div data-cover className="fixed inset-0 z-30 flex flex-col justify-end bg-black/60">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="New session"
        className="mx-auto flex w-full max-w-[480px] flex-col gap-2 rounded-t-2xl border-t-2 border-brass-dim bg-felt-950 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <p className="text-center text-base text-cream">This session&apos;s chips will be lost.</p>
        <button type="button" className={SOLID} onClick={onFresh}>
          New session, fresh stacks
        </button>
        <button type="button" className={OUTLINE} onClick={onSetup}>
          Change opponents
        </button>
        <button type="button" className={OUTLINE} onClick={onClose}>
          Keep playing
        </button>
      </div>
    </div>
  );
}

function Game({
  runner,
  live,
  onSetup,
}: {
  runner: LocalRunner;
  live: PublicRoomState;
  onSetup: () => void;
}) {
  const { userId } = runner;
  const { room: shown, held } = useShownRoom(live);
  const session = useLocalSession(runner);
  useTurnSignal(live, userId);
  // Until the session is over: there is nothing left to watch then.
  useWakeLock(session.over === null);
  const [hints, setHints] = useState(readHints);
  /** The turn "What should I do?" was asked on. */
  const [asked, setAsked] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const me = live.seats.find((s) => s?.userId === userId) ?? null;
  const { hand } = live;
  const playing = session.phase === 'playing';
  const turnKey =
    playing && !live.paused && hand && me?.handStatus === 'active' && hand.currentActor === me.seat
      ? `${hand.handId}:${hand.turnSeq}`
      : null;
  const advising = turnKey !== null && asked === turnKey;
  const hint = useHint(runner, turnKey, hints || advising);
  // Forgotten once the turn has moved on or the game was paused.
  if (asked !== null && !advising) setAsked(null);

  const toggleHints = () => {
    saveHints(!hints);
    setHints(!hints);
  };

  let slot = null;
  if (session.paused) {
    slot = (
      <SlotButton
        key="resume"
        id="resume"
        label="Resume"
        armMs={ACTION_ARM_MS}
        onTap={() => runner.resume()}
      />
    );
  } else if (session.over) {
    slot = (
      <SlotButton
        key="over"
        id="over"
        label="New session"
        detail={session.over === 'won' ? 'You beat every bot!' : "You're out of chips"}
        armMs={PRACTICE_OVER_ARM_MS}
        onTap={() => runner.newSession()}
      />
    );
  } else if (session.phase === 'hand_over' && !held && hand) {
    slot = (
      <SlotButton
        key={hand.handId}
        id={`next:${hand.handId}`}
        label="Next hand"
        armMs={PRACTICE_NEXT_ARM_MS}
        onTap={() => runner.nextHand()}
      />
    );
  }

  return (
    <section className="flex flex-1 flex-col">
      <h1 className="sr-only">Practice game</h1>
      <Announcer room={shown} userId={userId} held={held} />
      <header className="flex items-center gap-1">
        {/* A full page load: practice never signed in, so the app does that as it would anyway. */}
        <a href="/" className="mr-auto inline-flex min-h-11 items-center text-sm text-brass">
          <span aria-hidden="true" className="mr-1">
            ←
          </span>
          Leave
        </a>
        <button type="button" className={TOOL} aria-pressed={hints} onClick={toggleHints}>
          Hints
        </button>
        <button
          type="button"
          className={TOOL}
          disabled={session.paused || session.over !== null}
          onClick={() => runner.pause()}
        >
          Pause
        </button>
        <button type="button" className={TOOL} onClick={() => setLeaving(true)}>
          New
        </button>
        <TableHandRanks room={shown} userId={userId} />
      </header>
      {/* Hidden, not removed, while the explanation has its place. */}
      <div className={`flex-1 flex-col gap-1 pt-2 ${advising ? 'hidden' : 'flex'}`}>
        <ResultBanner room={shown} userId={userId} held={held} />
        <Table
          room={shown}
          userId={userId}
          selected={null}
          onPick={null}
          held={held}
          brokeWord="Out"
        />
      </div>
      {advising ? (
        <Advice hint={hint} board={shown.hand!.board} onClose={() => setAsked(null)} />
      ) : (
        playing && (
          <HintStrip
            on={hints}
            turn={turnKey !== null}
            folded={me?.handStatus === 'folded'}
            paused={session.paused}
            hint={hint}
            boardCards={shown.hand?.board.length ?? 0}
            onAsk={() => setAsked(turnKey)}
          />
        )
      )}
      <div className="pt-1">
        <TableSummary room={shown} userId={userId} />
      </div>
      <div className="relative">
        <ActionBar room={live} userId={userId} me={me} ready client={runner.client} />
        {slot}
      </div>
      {leaving && (
        <NewSheet
          onFresh={() => {
            setLeaving(false);
            runner.newSession();
          }}
          onSetup={onSetup}
          onClose={() => setLeaving(false)}
        />
      )}
    </section>
  );
}

function Live({ runner, onSetup }: { runner: LocalRunner; onSetup: () => void }) {
  const room = useStore(runner.store, (s) => s.room);
  return room && <Game runner={runner} live={room} onSetup={onSetup} />;
}

export function PracticeTable({ config, onSetup }: { config: LocalConfig; onSetup: () => void }) {
  const [runner, setRunner] = useState<LocalRunner | null>(null);
  // Made and disposed by the same effect, so a repeated mount never leaves one running.
  useEffect(() => {
    const made = createLocalRunner(config);
    made.start();
    // The runner is an outside system this effect owns: it can only be handed over from here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRunner(made);
    return () => made.dispose();
  }, [config]);
  if (!runner) return null;
  return (
    <TableStoreContext value={runner.store}>
      <Live runner={runner} onSetup={onSetup} />
    </TableStoreContext>
  );
}
