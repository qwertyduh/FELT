/**
 * Where bots think and equity is counted: a Web Worker when there is one, else the page itself.
 * A worker that cannot start, errors or goes quiet is dropped for good and its work is done here.
 */
import type { RandInt } from '@felt/engine';
import { secureRandInt } from './rng';
import { runTask, type Task, type TaskReply, type TaskRequest, type TaskResult } from './tasks';

export const WORKER_TIMEOUT_MS = 5_000;

export interface Brain {
  run<T extends Task>(task: T): Promise<TaskResult<T>>;
  dispose(): void;
}

export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate'> & {
  onmessage: ((event: MessageEvent<TaskReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
};

export function inlineBrain(randInt: RandInt = secureRandInt): Brain {
  return {
    run: <T extends Task>(task: T) =>
      new Promise<TaskResult<T>>((resolve) => resolve(runTask(task, randInt) as TaskResult<T>)),
    dispose() {},
  };
}

/** Null where workers are unavailable (this is also how the tests run). */
function spawnWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./brain.worker.ts', import.meta.url), {
    type: 'module',
  }) as WorkerLike;
}

export function createBrain({
  spawn = spawnWorker,
  randInt = secureRandInt,
  timeoutMs = WORKER_TIMEOUT_MS,
}: {
  spawn?: () => WorkerLike | null;
  /** For work done on the page; the worker uses its own secure source. */
  randInt?: RandInt;
  timeoutMs?: number;
} = {}): Brain {
  const inline = inlineBrain(randInt);
  let worker: WorkerLike | null = null;
  try {
    worker = spawn();
  } catch {
    // Blocked by the browser or its policy: think on the page.
  }
  /** Settles one waiting task: with the worker's answer, or by doing it here. */
  const waiting = new Map<number, (reply: TaskReply | null) => void>();
  let ids = 0;

  function stop() {
    worker?.terminate();
    worker = null;
  }
  function giveUp() {
    stop();
    for (const settle of [...waiting.values()]) settle(null);
  }
  if (worker) {
    worker.onmessage = ({ data }) => waiting.get(data.id)?.(data);
    worker.onerror = giveUp;
    worker.onmessageerror = giveUp;
  }

  return {
    run<T extends Task>(task: T) {
      if (!worker) return inline.run(task);
      const id = ++ids;
      return new Promise<TaskResult<T>>((resolve, reject) => {
        const timer = setTimeout(giveUp, timeoutMs);
        waiting.set(id, (reply) => {
          clearTimeout(timer);
          waiting.delete(id);
          if (reply?.ok) resolve(reply.value as TaskResult<T>);
          else inline.run(task).then(resolve, reject);
        });
        try {
          worker!.postMessage({ id, task } satisfies TaskRequest);
        } catch {
          giveUp();
        }
      });
    },
    dispose() {
      stop();
      // Whoever is still waiting is gone too.
      waiting.clear();
    },
  };
}
