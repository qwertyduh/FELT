/**
 * Where the player got to in each lesson, kept on this device. Storage may be missing, blocked or
 * hold anything at all: then lessons simply start over (and are remembered for this visit).
 */
export const PROGRESS_KEY = 'felt-tutorial';
/** Raise when the saved shape changes; an other version is ignored. */
export const PROGRESS_VERSION = 1;

export interface LessonProgress {
  /** The step to resume at (0 = the start). */
  step: number;
  /** Finished at least once. */
  done: boolean;
}
export type Progress = Readonly<Record<string, LessonProgress>>;

/** Written this visit: stands even when the device keeps nothing. */
let visit: Progress = {};

function stored(): Progress {
  try {
    const data = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as {
      v?: unknown;
      lessons?: unknown;
    } | null;
    if (data?.v !== PROGRESS_VERSION || typeof data.lessons !== 'object' || !data.lessons) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(data.lessons as Record<string, Partial<LessonProgress> | null>).flatMap(
        ([id, p]) =>
          p && Number.isInteger(p.step) && p.step! >= 0 && typeof p.done === 'boolean'
            ? [[id, { step: p.step!, done: p.done }]]
            : [],
      ),
    );
  } catch {
    return {};
  }
}

export const readProgress = (): Progress => ({ ...stored(), ...visit });

/** A lesson once done stays done; replaying it only moves the resume step. */
export function saveStep(id: string, step: number, done: boolean): void {
  const all = readProgress();
  const next = { step: done ? 0 : step, done: done || (all[id]?.done ?? false) };
  visit = { ...visit, [id]: next };
  try {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({ v: PROGRESS_VERSION, lessons: { ...all, [id]: next } }),
    );
  } catch {
    // Kept for this visit only.
  }
}
