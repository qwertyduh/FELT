/** `/learn` (P62): the lesson list and the lesson being played. Open to guests; no server calls. */
import { useEffect, useState } from 'react';
import { ACTION_ARM_MS } from '../components/ActionBar';
import { LessonPlayer } from '../components/tutorial/LessonPlayer';
import { LESSONS } from '../tutorial/lessons';
import { readProgress } from '../tutorial/progress';

export function Learn() {
  /** The lesson open, and the step it was opened at; null on the list. */
  const [open, setOpen] = useState<{ at: number; from: number } | null>(null);
  const start = (at: number) => setOpen({ at, from: readProgress()[LESSONS[at]!.id]?.step ?? 0 });
  // The list comes up under the finger that left a lesson: a double tap must not open one.
  const [armed, setArmed] = useState(true);
  const toList = () => {
    setArmed(false);
    setOpen(null);
  };
  useEffect(() => {
    if (open || armed) return;
    const id = setTimeout(() => setArmed(true), ACTION_ARM_MS);
    return () => clearTimeout(id);
  }, [open, armed]);

  if (open) {
    const lesson = LESSONS[open.at]!;
    const after = open.at + 1 < LESSONS.length ? () => start(open.at + 1) : null;
    return (
      <LessonPlayer
        key={lesson.id}
        lesson={lesson}
        from={open.from}
        onList={toList}
        onNextLesson={after}
        onSkip={after ?? toList}
      />
    );
  }
  const progress = readProgress();
  return (
    <section className="flex flex-col gap-3">
      <header>
        {/* A full page load: this page never signed in, so the app does that as it would anyway. */}
        <a
          href="/"
          className="inline-flex min-h-11 items-center text-base text-brass"
          onClick={(e) => {
            if (!armed) e.preventDefault();
          }}
        >
          <span aria-hidden="true" className="mr-2">
            ←
          </span>
          Home
        </a>
        <h1 className="font-display text-3xl font-semibold text-cream">Learn the game</h1>
        <p className="text-sm text-cream/75">Short lessons on this device. Skip any of them.</p>
      </header>
      <ol className="flex flex-col gap-2">
        {LESSONS.map((lesson, i) => {
          const saved = progress[lesson.id];
          const note = saved?.step
            ? `Continue at step ${Math.min(saved.step + 1, lesson.steps.length)}`
            : saved?.done
              ? 'Done. Replay'
              : 'Start';
          return (
            <li key={lesson.id}>
              <button
                type="button"
                className="w-full rounded-xl border border-felt-700 px-3 py-2 text-left active:brightness-90"
                aria-disabled={!armed || undefined}
                onClick={() => {
                  if (armed) start(i);
                }}
              >
                <span className="block text-base font-semibold text-cream">
                  {i + 1}. {lesson.title}
                </span>
                <span className="block text-sm text-cream/75">{lesson.summary}</span>
                <span className="block text-sm font-semibold text-brass">{note}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
