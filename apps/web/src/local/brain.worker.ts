import { secureRandInt } from './rng';
import { runTask, type TaskReply, type TaskRequest } from './tasks';

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<TaskRequest>) => void) | null;
  postMessage(reply: TaskReply): void;
};

scope.onmessage = ({ data: { id, task } }) => {
  try {
    scope.postMessage({ id, ok: true, value: runTask(task, secureRandInt) });
  } catch {
    scope.postMessage({ id, ok: false });
  }
};
