/**
 * Plays a lesson from start to finish, doing what each step asks, and says what is wrong with it.
 * For tests of lesson content (P63, P64).
 */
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
  try {
    for (;;) {
      while (jobs.length) jobs.shift()!();
      const { index, status, problem } = tutorial.state.getState();
      if (status === 'broken') return `step ${index + 1}: ${problem}`;
      if (status === 'done') return null;
      const step = lesson.steps[index]!;
      if (step.type === 'act') tutorial.act(step.expect);
      else if (step.type === 'open_ranks') tutorial.ranksOpened();
      else tutorial.next();
      const after = tutorial.state.getState();
      if (after.index === index && after.status === 'running') {
        return `step ${index + 1}: could not get past it (${after.hint ?? 'no reason given'})`;
      }
    }
  } finally {
    tutorial.dispose();
  }
}
