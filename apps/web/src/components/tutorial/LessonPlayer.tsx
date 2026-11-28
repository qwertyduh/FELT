/**
 * One lesson on the practice table (P62). The coach sits above the felt in the page's own flow, so
 * it never covers what it points at, the player's cards or the action bar (nor does the bet-size
 * sheet reach it). Nothing here touches the network.
 */
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { textSuits } from '../../lib/practice';
import { TableStoreContext } from '../../lib/realtime/tableStore';
import { useShownRoom } from '../../lib/useShownRoom';
import { createTutorial, type Tutorial, type TutorialState } from '../../tutorial/engine';
import { highlightSelector } from '../../tutorial/highlight';
import { saveStep } from '../../tutorial/progress';
import { YOU, type Lesson } from '../../tutorial/types';
import type { LocalRunner } from '../../local';
import { ActionBar } from '../ActionBar';
import { TableHandRanks } from '../hand-ranks/TableHandRanks';
import { ResultBanner } from '../ResultBanner';
import { ScrollMore } from '../ScrollMore';
import { Table, TableSummary } from '../Table';

const SMALL =
  'min-h-11 shrink-0 rounded-xl border border-felt-700 px-2 text-sm font-semibold text-brass active:brightness-90 disabled:text-cream/30';
const MAIN =
  'min-h-11 min-w-0 flex-1 rounded-xl bg-brass px-2 text-base font-semibold text-felt-950 active:brightness-90 disabled:opacity-40';

interface Leave {
  onList: () => void;
  onSkip: () => void;
  /** Null after the last lesson. */
  onNextLesson: (() => void) | null;
}

function Coach({
  lesson,
  tutorial,
  state,
  held,
  onSkip,
  onList,
  onNextLesson,
}: Leave & { lesson: Lesson; tutorial: Tutorial; state: TutorialState; held: boolean }) {
  const { index, status, settled, hint } = state;
  const step = lesson.steps[index]!;
  // While a run-out is dealt the words wait too: they may tell how it ends.
  const text = held
    ? 'Watch the cards…'
    : status === 'broken'
      ? 'Sorry, this lesson hit a problem. Replay it or skip it.'
      : step.text;
  return (
    <div
      data-testid="coach"
      className="shrink-0 rounded-xl border-2 border-brass bg-felt-950 px-2 pt-1 pb-1"
    >
      <ScrollMore
        key={`${index}:${hint ?? ''}`}
        aria-live="polite"
        data-testid="coach-text"
        className="h-14 text-sm leading-[1.15rem] text-cream [@media(min-height:700px)]:h-24 [@media(min-height:700px)]:text-base [@media(min-height:700px)]:leading-6"
      >
        {hint && !held && (
          <p role="alert" data-testid="coach-hint" className="font-semibold text-chip-red">
            {textSuits(hint)}
          </p>
        )}
        <p>
          {status === 'done' && !held && <strong className="text-brass">Lesson complete. </strong>}
          {textSuits(text)}
        </p>
      </ScrollMore>
      <div className="flex items-center gap-1">
        <span data-testid="step-count" className="shrink-0 text-xs text-cream/75 tabular-nums">
          {index + 1}/{lesson.steps.length}
        </span>
        <button
          type="button"
          className={SMALL}
          disabled={index === 0}
          onClick={() => tutorial.back()}
        >
          Back
        </button>
        <button type="button" className={SMALL} onClick={() => tutorial.replay()}>
          Replay
        </button>
        {status === 'done' ? (
          <button type="button" className={MAIN} disabled={held} onClick={onNextLesson ?? onList}>
            {onNextLesson ? 'Next lesson' : 'Finish'}
          </button>
        ) : (
          <>
            <button type="button" className={SMALL} onClick={onSkip}>
              Skip
            </button>
            {status === 'running' && (step.type === 'read' || step.type === 'watch') ? (
              <button
                type="button"
                className={MAIN}
                disabled={held || (step.type === 'watch' && !settled)}
                onClick={() => tutorial.next()}
              >
                Next
              </button>
            ) : (
              <span className="min-w-0 flex-1 text-center text-sm leading-tight font-semibold text-brass">
                {status === 'broken' ? '' : step.type === 'act' ? 'Your move' : 'Tap Ranks'}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Play({
  lesson,
  tutorial,
  state,
  runner,
  ...leave
}: Leave & { lesson: Lesson; tutorial: Tutorial; state: TutorialState; runner: LocalRunner }) {
  const live = useStore(runner.store, (s) => s.room)!;
  const { room: shown, held } = useShownRoom(live);
  const pointed =
    state.status === 'running' && !held
      ? highlightSelector(lesson.steps[state.index]!.highlight, shown)
      : '';
  // A short screen scrolls the felt: bring what is pointed at into sight.
  useEffect(() => {
    if (!pointed) return;
    document
      .querySelector(`[data-lesson] [data-testid="felt-area"] :is(${pointed})`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [pointed]);
  return (
    <>
      {pointed && (
        <style>{`${pointed}{outline:3px solid var(--color-chip-green);outline-offset:1px}`}</style>
      )}
      <header className="flex items-center gap-2">
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center text-sm text-brass"
          onClick={leave.onList}
        >
          <span aria-hidden="true" className="mr-1">
            ←
          </span>
          Lessons
        </button>
        <h1 className="min-w-0 flex-1 truncate text-center font-display text-base font-semibold text-cream">
          {lesson.title}
        </h1>
        <TableHandRanks room={shown} userId={YOU} onOpen={() => tutorial.ranksOpened()} />
      </header>
      <Coach {...leave} lesson={lesson} tutorial={tutorial} state={state} held={held} />
      <ResultBanner room={shown} userId={YOU} held={held} />
      <div
        data-testid="felt-area"
        className="flex min-h-40 flex-1 basis-0 flex-col overflow-y-auto pt-2 [@media(max-height:600px)]:pt-0"
      >
        <Table
          room={shown}
          userId={YOU}
          selected={null}
          onPick={null}
          held={held}
          brokeWord="Out"
        />
      </div>
      <div className="pt-1">
        <TableSummary room={shown} userId={YOU} />
      </div>
      <ActionBar
        room={live}
        userId={YOU}
        me={live.seats[0] ?? null}
        ready
        client={tutorial.client}
        refusal="Not that one. See the tip."
      />
    </>
  );
}

function Running({ lesson, tutorial, ...leave }: Leave & { lesson: Lesson; tutorial: Tutorial }) {
  const state = useStore(tutorial.state);
  const { runner, build } = state;
  // A script so broken that there is no table.
  if (!runner?.store.getState().room) {
    return (
      <div className="flex flex-col gap-3 text-center text-cream">
        <p>Sorry, this lesson could not be set up.</p>
        <button type="button" className={SMALL} onClick={leave.onList}>
          All lessons
        </button>
      </div>
    );
  }
  return (
    <TableStoreContext key={build} value={runner.store}>
      <Play {...leave} lesson={lesson} tutorial={tutorial} state={state} runner={runner} />
    </TableStoreContext>
  );
}

export function LessonPlayer({ lesson, from, ...leave }: Leave & { lesson: Lesson; from: number }) {
  const [tutorial, setTutorial] = useState<Tutorial | null>(null);
  // Made and disposed by the same effect, as the practice table is.
  useEffect(() => {
    const made = createTutorial(lesson, {
      from,
      onProgress: (step, done) => saveStep(lesson.id, step, done),
    });
    // The tutorial is an outside system this effect owns: it can only be handed over from here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTutorial(made);
    return () => made.dispose();
  }, [lesson, from]);
  return (
    // A short screen gives up some of the page's padding so the whole felt fits.
    <section data-lesson className="flex flex-1 flex-col [@media(max-height:600px)]:-my-2">
      {tutorial && <Running {...leave} lesson={lesson} tutorial={tutorial} />}
    </section>
  );
}
