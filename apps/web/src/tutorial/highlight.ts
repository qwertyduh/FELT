/** Points at parts of the table by styling them where they are: nothing is laid over anything. */
import type { PublicRoomState } from '@felt/protocol';
import { YOU, type Target } from './types';

const BAR = '[data-testid="action-bar"] button';

function selectors(target: Target, room: PublicRoomState): string[] {
  const seat = (n: number | null | undefined) =>
    n === null || n === undefined || n < 0 ? [] : [`[data-testid="seat-${n}"]`];
  if (typeof target === 'object') {
    // Your own seat is `you`; the others carry the ids the lesson gave them.
    return seat(room.seats.findIndex((s) => s?.userId === (target.seat || YOU)));
  }
  switch (target) {
    case 'dealer':
      return ['[data-testid="dealer-button"]'];
    case 'small_blind':
      return seat(room.hand?.smallBlindSeat);
    case 'big_blind':
      return seat(room.hand?.bigBlindSeat);
    case 'board':
      return ['[data-testid="board"]'];
    case 'pot':
      return ['[data-testid="pot"]', '[data-testid="my-pot"]'];
    case 'hole_cards':
      return ['[data-testid="hole-cards"]'];
    case 'stack':
      return ['[data-testid="my-stack"]'];
    case 'to_call':
      return ['[data-testid="my-call"]'];
    case 'result':
      return ['[data-testid="result-banner"]'];
    case 'ranks':
      return ['[data-testid="hand-ranks-button"]'];
    case 'action_bar':
      return ['[data-testid="action-bar"]'];
    // The bar's buttons are told apart by the start of their `data-card` id.
    case 'fold':
      return [`${BAR}[data-card^="Fold:"]`];
    case 'check_call':
      return [`${BAR}[data-card^="Check:"]`, `${BAR}[data-card^="Call"]`];
    case 'bet_raise':
      return ['Bet:', 'Raise:', 'All-in:'].map((id) => `${BAR}[data-card^="${id}"]`);
    case 'size_amount':
      return ['[data-testid="size-amount"]'];
    case 'confirm':
      return [`${BAR}[data-card^="confirm:"]`];
  }
}

export function highlightSelector(
  highlight: Target | readonly Target[] | undefined,
  room: PublicRoomState,
): string {
  return ([highlight ?? []].flat() as Target[])
    .flatMap((target) => selectors(target, room))
    .map((s) => `[data-lesson] ${s}`)
    .join(',');
}
