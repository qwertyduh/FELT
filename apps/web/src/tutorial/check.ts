/**
 * Plays a lesson from start to finish, doing what each step asks, and says what is wrong with it.
 * For tests of lesson content (P63, P64).
 */
import type { LocalRunner } from '../local/runner';
import { createTutorial } from './engine';
import { YOU, type Lesson, type Target } from './types';

export function checkLesson(lesson: Lesson): string | null {
  if (!lesson.steps.length) return 'no steps';
  let players: readonly string[] = [];
  for (const [i, step] of lesson.steps.entries()) {
    if (step.deal) players = [YOU, ...step.deal.players.map((p) => p.id)];
    for (const target of [step.highlight ?? []].flat() as Target[]) {
      if (typeof target === 'object' && !players.includes(target.seat)) {
        return `step ${i + 1}: nobody called ${target.seat} to point at`;
      }
    }
    const strangers = Object.keys(step.deal?.moves ?? {}).filter(
      (id) => id === YOU || !players.includes(id),
    );
    if (strangers.length) return `step ${i + 1}: moves for ${strangers.join(', ')}`;
  }
  const jobs: (() => void)[] = [];
  const tutorial = createTutorial(lesson, {
    schedule: (fn) => {
      jobs.push(fn);
      return () => {
        const at = jobs.indexOf(fn);
        if (at >= 0) jobs.splice(at, 1);
      };
    },
  });
  const unplayed = (runner: LocalRunner, step: number) => {
    const ids = runner.unplayed();
    return ids.length ? `step ${step}: moves never played: ${ids.join(', ')}` : null;
  };
  try {
    for (;;) {
      while (jobs.length) jobs.shift()!();
      const { index, status, problem, runner } = tutorial.state.getState();
      if (status === 'broken') return `step ${index + 1}: ${problem}`;
      if (status === 'done') return unplayed(runner!, index + 1);
      const step = lesson.steps[index]!;
      if (step.type === 'act') {
        const { expect } = step;
        const max = runner!.store.getState().room!.hand?.options?.raise?.max;
        // The size sheet sends the top of its range as all-in, which would not match.
        if ('amount' in expect && max !== undefined && expect.amount >= max) {
          return `step ${index + 1}: ${expect.type} ${expect.amount} is the whole stack: use all_in`;
        }
        tutorial.act(expect);
      } else if (step.type === 'open_ranks') tutorial.ranksClosed();
      else tutorial.next();
      const after = tutorial.state.getState();
      if (after.index === index && after.status === 'running') {
        return `step ${index + 1}: could not get past it (${after.hint ?? 'no reason given'})`;
      }
      // A new table: the one before it must have used up its script.
      const left = after.runner !== runner ? unplayed(runner!, index + 1) : null;
      if (left) return left;
    }
  } finally {
    tutorial.dispose();
  }
}
