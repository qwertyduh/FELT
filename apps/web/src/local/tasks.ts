/** The heavy work, the same on the page and in the worker. */
import { decide, hint, type BotStyle, type BotView, type Hint } from '@felt/bots';
import { equityMonteCarlo, type Card, type PlayerAction, type RandInt } from '@felt/engine';

export type Task =
  | { kind: 'decide'; view: BotView; hole: readonly [Card, Card]; style: BotStyle }
  | { kind: 'hint'; view: BotView; hole: readonly [Card, Card] }
  | {
      kind: 'equity';
      hole: readonly [Card, Card];
      board: readonly Card[];
      opponents: number;
      iterations: number;
    };

type Value = PlayerAction | Hint | number;

export type TaskResult<T extends Task> = T extends { kind: 'decide' }
  ? PlayerAction
  : T extends { kind: 'hint' }
    ? Hint
    : number;

export interface TaskRequest {
  id: number;
  task: Task;
}
export type TaskReply = { id: number; ok: true; value: Value } | { id: number; ok: false };

export function runTask(task: Task, randInt: RandInt): Value {
  switch (task.kind) {
    case 'decide':
      return decide(task.view, task.hole, task.style, randInt);
    case 'hint':
      return hint(task.view, task.hole, randInt);
    case 'equity':
      return equityMonteCarlo(task.hole, task.board, task.opponents, task.iterations, randInt);
  }
}
