/**
 * What a screen reader is told at a table (P67): whose turn it is, and how a hand came out. One
 * live region, there from the first render and never replaced, so each thing is said once. It is
 * given the room as the table shows it, so a held all-in result is not in it.
 */
import type { PublicRoomState } from '@felt/protocol';
import { useTableStore } from '../lib/realtime/tableStore';
import { potLines } from '../lib/result';
import { chips } from '../lib/seating';
import { playerName } from '../lib/hybrid';
import { streetName, turnLine } from '../lib/table';

const NEXT: Readonly<Record<number, string>> = { 0: 'flop', 3: 'turn', 4: 'river' };

function words(
  room: PublicRoomState,
  userId: string,
  held: boolean,
  ready: boolean,
  names: Readonly<Record<string, string>>,
): string {
  if (room.status === 'lobby' || room.status === 'ended') return '';
  if (!ready) return 'Waiting for the connection';
  const { hand } = room;
  const outcome = room.settings.mode === 'online' ? hand?.outcome : undefined;
  if (hand && outcome) {
    if (held) return `All-in. Dealing the ${NEXT[hand.board.length] ?? 'result'}.`;
    const nameOf = (id: string) =>
      room.seats.find((s) => s?.userId === id)?.username ?? names[id] ?? 'A player who left';
    return potLines(outcome, userId, nameOf)
      .map((l) => [l.pot ? `${l.pot}: ${l.headline}` : l.headline, ...l.detail].join('. '))
      .join('. ');
  }
  // Hybrid: the winners the host picked.
  if (hand && hand.street !== 'ended' && hand.pendingAwards.length > 0) {
    if (hand.pendingAwards.some((a) => a.disputed)) return 'Award disputed. No chips have moved.';
    const winners = [...new Set(hand.pendingAwards.flatMap((a) => a.winners))];
    return `Proposed winners: ${winners
      .map((id) => (id === userId ? 'you' : playerName(room, id)))
      .join(', ')}`;
  }
  const line = turnLine(room, userId);
  if (line !== 'Your turn' || !hand) return line;
  // The street, so that a turn on the next one is said again.
  const me = room.seats.find((s) => s?.userId === userId);
  const call = hand.options?.call;
  return `Your turn, ${streetName(hand.street)}${
    me && call ? `, ${chips(Math.min(call, me.stack))} to call` : ''
  }`;
}

export function Announcer({
  room,
  userId,
  held = false,
  ready = true,
}: {
  room: PublicRoomState;
  userId: string;
  held?: boolean;
  ready?: boolean;
}) {
  const names = useTableStore((s) => s.names);
  return (
    <p role="status" data-testid="announcer" className="sr-only">
      {words(room, userId, held, ready, names)}
    </p>
  );
}
