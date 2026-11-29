/**
 * Host controls (P44, PRD 5.2): pause or resume, change the blinds, the automatic blind increase
 * or how long a dropped player's seat is held (P45), mute or unmute a player's chat (P55), remove a
 * player, hand over the room, end the game. A button in the page header (so nothing on the table moves for it) opens a
 * sheet over the bottom of the screen (`data-cover`: nothing under it takes a tap). Removing,
 * handing over and ending each take a second, named step, which says what will really happen: a
 * player still in the hand, or a game with a hand being played, goes only when that hand is over.
 *
 * The people listed are the server's `host:members`: everyone admitted, seated or not.
 *
 * As elsewhere, a button takes no taps until it has been still for `HOST_ARM_MS` and a tap must
 * begin on it. A person is chosen by user id, never by position. The sheet closes by itself when
 * the host's own turn or an award arrives, so it is never in the way of the action bar.
 */
import { useSheetFocus } from '../lib/useSheetFocus';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  BLIND_MULTIPLIERS,
  DEFAULT_SEAT_HOLD_MINUTES,
  FORCED_TURN_SECONDS,
  MAX_BLIND_INCREASE_MINUTES,
  MAX_CHIPS,
  type BlindIncreasePatch,
  type ClientEventName,
  type PublicRoomState,
} from '@felt/protocol';
import { OUTLINE, SOLID, type Tap } from '../lib/actionUi';
import { parseWholeNumber } from '../lib/createRoom';
import { hostFailure, kickFate } from '../lib/hostControls';
import { useRoomStore } from '../lib/realtime/roomStore';
import type { AckResult, SocketClient } from '../lib/realtime/socketClient';
import { usePressGuard } from '../lib/usePressGuard';
import { useResultHeld } from '../lib/useShownRoom';
import { useStillCards } from '../lib/useStillCards';

export const HOST_ARM_MS = 400;
const SEAT_HOLD_CHOICES = [1, 3, 5, 10] as const;

const ROW = 'min-h-12 w-full shrink-0';
const FIELD =
  'min-h-12 w-full min-w-0 rounded-xl border border-felt-700 bg-felt-900 px-3 text-center text-lg text-cream tabular-nums';
const DANGER =
  'flex min-h-12 min-w-0 items-center justify-center rounded-xl border border-chip-red px-2 text-base font-semibold text-chip-red active:brightness-90 disabled:opacity-40';

type View =
  | { name: 'menu' }
  | { name: 'blinds' }
  | { name: 'increase' }
  | { name: 'hold' }
  | { name: 'mutes' }
  | { name: 'kick' | 'transfer'; userId: string }
  | {
      name: 'end';
    };

type Client = Pick<SocketClient, 'emitWithAck'>;

function Blinds({
  room,
  busy,
  onBack,
  onSave,
}: {
  room: PublicRoomState;
  busy: boolean;
  onBack: () => void;
  onSave: (smallBlind: number, bigBlind: number) => void;
}) {
  const now = room.nextBlinds ?? room.settings;
  const [small, setSmall] = useState(() => String(now.smallBlind));
  const [big, setBig] = useState(() => String(now.bigBlind));
  const sb = parseWholeNumber(small);
  const bb = parseWholeNumber(big);
  const valid = sb >= 1 && bb >= sb && bb <= MAX_CHIPS;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !busy) onSave(sb, bb);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <p className="text-center text-sm text-cream/75">Used from the next hand.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-center text-sm text-brass">
          Small blind
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className={FIELD}
            value={small}
            onChange={(e) => setSmall(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-center text-sm text-brass">
          Big blind
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className={FIELD}
            value={big}
            onChange={(e) => setBig(e.target.value)}
          />
        </label>
      </div>
      <p className="min-h-5 text-center text-sm text-chip-red">
        {valid ? '' : 'Whole numbers; the big blind is at least the small one.'}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={OUTLINE} onClick={onBack}>
          Back
        </button>
        <button type="submit" className={`${SOLID} col-span-2`} disabled={!valid || busy}>
          Save blinds
        </button>
      </div>
    </form>
  );
}

/** The automatic schedule: off, or every N minutes times 1.5 or 2. */
function BlindIncrease({
  room,
  busy,
  onBack,
  onSave,
}: {
  room: PublicRoomState;
  busy: boolean;
  onBack: () => void;
  onSave: (patch: BlindIncreasePatch) => void;
}) {
  const { blindIncreaseMinutes, blindIncreaseMultiplier } = room.settings;
  const [on, setOn] = useState(blindIncreaseMinutes !== null);
  const [text, setText] = useState(() => String(blindIncreaseMinutes ?? ''));
  const [multiplier, setMultiplier] = useState(blindIncreaseMultiplier);
  const minutes = parseWholeNumber(text);
  const valid = !on || (minutes >= 1 && minutes <= MAX_BLIND_INCREASE_MINUTES);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !busy) onSave({ minutes: on ? minutes : null, multiplier });
  };
  const choice = (label: string, pressed: boolean, pick: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={pressed}
      className={pressed ? SOLID : OUTLINE}
      onClick={pick}
    >
      {label}
    </button>
  );
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Blind increase"
      className="flex min-h-0 flex-col gap-2 overflow-y-auto"
    >
      <p className="text-center text-sm text-cream/75">
        Blinds go up on a timer, from the next hand dealt.
      </p>
      <div className="grid shrink-0 grid-cols-2 gap-2">
        {choice('Off', !on, () => setOn(false))}
        {choice('On', on, () => setOn(true))}
      </div>
      {on && (
        <>
          <label className="flex flex-col gap-1 text-center text-sm text-brass">
            Every how many minutes?
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className={FIELD}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <div
            role="group"
            aria-label="Blinds go up by"
            className="grid shrink-0 grid-cols-2 gap-2"
          >
            {BLIND_MULTIPLIERS.map((m) =>
              choice(`${m}x`, m === multiplier, () => setMultiplier(m)),
            )}
          </div>
        </>
      )}
      <p className="min-h-5 shrink-0 text-center text-sm text-chip-red">
        {valid || text === '' ? '' : `Enter 1 to ${MAX_BLIND_INCREASE_MINUTES} minutes.`}
      </p>
      <div className="grid shrink-0 grid-cols-3 gap-2">
        <button type="button" className={OUTLINE} onClick={onBack}>
          Back
        </button>
        <button type="submit" className={`${SOLID} col-span-2`} disabled={!valid || busy}>
          Save schedule
        </button>
      </div>
    </form>
  );
}

function Confirm({
  title,
  detail,
  yes,
  id,
  tap,
  busy,
  onBack,
  onYes,
}: {
  title: string;
  detail: string;
  yes: string;
  id: string;
  tap: Tap;
  busy: boolean;
  onBack: () => void;
  onYes: () => void;
}) {
  const props = tap(id, onYes);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center text-lg font-semibold wrap-anywhere text-cream">{title}</p>
      <p className="text-center text-sm wrap-anywhere text-cream/75">{detail}</p>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={OUTLINE} onClick={onBack}>
          Back
        </button>
        <button
          key={id}
          type="button"
          className={`${SOLID} col-span-2 wrap-anywhere`}
          {...props}
          disabled={props.disabled || busy}
        >
          {yes}
        </button>
      </div>
    </div>
  );
}

function Sheet({
  room,
  userId,
  ready,
  client,
  onClose,
}: {
  room: PublicRoomState;
  userId: string;
  ready: boolean;
  client: Client;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>({ name: 'menu' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { list, held, isStill } = useStillCards<HTMLDivElement>(true, HOST_ARM_MS);
  const guard = usePressGuard();
  const tap: Tap = (id, run) => ({
    'data-card': id,
    disabled: !ready || held.has(id),
    onPointerDown: () => guard.press(isStill(id) ? id : null),
    onClick: (e) => {
      if (guard.took(id, e) && isStill(id)) run();
    },
  });

  const members = useRoomStore((s) => s.members);
  const resultPending = useResultHeld(room);
  const others = members
    .filter((m) => m.userId !== userId)
    .map((m) => {
      const seat = room.seats.find((s) => s?.userId === m.userId);
      return {
        userId: m.userId,
        username: m.username ?? `Player ${m.userId.slice(0, 4)}`,
        removing: m.removing === true,
        note: m.removing
          ? 'removed after this hand'
          : m.leaving
            ? 'leaving'
            : !m.seated
              ? 'not seated'
              : seat && !seat.connected
                ? 'away'
                : null,
        /** The host can only hand over to a seat that is staying. */
        canHost: m.seated && !m.leaving && !m.removing,
        connected: seat?.connected ?? false,
      };
    });
  const target =
    view.name === 'kick' || view.name === 'transfer'
      ? (others.find((s) => s.userId === view.userId) ?? null)
      : null;
  // From the real state: during an all-in run-out the hand is already over.
  const hand = room.hand !== null && room.hand.street !== 'ended';
  /**
   * An all-in run-out still on the table: the server ends the game only after it, as for a hand in
   * play (it also looks at the clock, but once that time has passed a new state follows at once).
   * The words must not tell by any result.
   */
  const outcome = room.hand?.outcome;
  const runout =
    resultPending ||
    (outcome !== undefined && outcome.runoutFrom !== null && outcome.nextHandAt !== null);
  const later = hand || runout;
  const ending = room.ending === true;
  // The chosen player has gone (or can no longer be removed or host): nothing left to confirm.
  if (
    (view.name === 'kick' && (!target || target.removing)) ||
    (view.name === 'transfer' && !target?.canHost)
  ) {
    setView({ name: 'menu' });
  }
  if (view.name === 'end' && ending && later) setView({ name: 'menu' });

  const open = (next: View) => {
    setError(null);
    setView(next);
  };
  const back = () => open({ name: 'menu' });
  // A muted player who has since become host may lift their own mute.
  const myself = room.seats.find((s) => s?.userId === userId && s.muted);
  const mutable = [
    ...(myself ? [{ userId, username: 'You', muted: true }] : []),
    ...members
      .filter((m) => m.userId !== userId)
      .map((m) => ({
        userId: m.userId,
        username: m.username ?? `Player ${m.userId.slice(0, 4)}`,
        muted: m.muted === true,
      })),
  ];

  /** Unlike `send`, stays here: the list says what it did. */
  async function mute(target: string, muted: boolean) {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await client.emitWithAck('host:mute', { userId: target, muted });
    setBusy(false);
    if (!res.ok) setError(hostFailure(res.error, 'host:mute'));
  }

  async function send(event: ClientEventName, emit: () => Promise<AckResult>) {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await emit();
    setBusy(false);
    if (res.ok) return onClose();
    setError(hostFailure(res.error, event));
  }

  // Escape goes back a step, then closes.
  useSheetFocus(list, view.name === 'menu' ? onClose : back);
  // The button that changed the view has gone: keep the focus in the sheet.
  useEffect(() => {
    if (document.activeElement === document.body) list.current?.focus({ preventScroll: true });
  }, [view.name, list]);

  const fate = view.name === 'kick' && target ? kickFate(room, target.userId, resultPending) : '';
  const started = room.status === 'playing' || room.status === 'paused';
  const paused = room.status === 'paused';
  const holdMinutes = room.seatHoldMinutes ?? DEFAULT_SEAT_HOLD_MINUTES;

  return createPortal(
    <div
      ref={list}
      data-cover
      data-testid="host-menu"
      role="dialog"
      aria-label="Host controls"
      className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-h-[85dvh] w-full max-w-[480px] flex-col gap-2 rounded-t-2xl border-t-2 border-brass-dim bg-felt-950 p-4"
    >
      {error && (
        <p role="alert" className="text-center text-sm wrap-anywhere text-chip-red">
          {error}
        </p>
      )}
      {view.name === 'menu' && (
        <>
          <h2 className="text-center text-lg font-semibold text-cream">Host controls</h2>
          <div className="grid grid-cols-2 gap-2">
            {started && !ending && (
              <button
                key={paused ? 'resume' : 'pause'}
                type="button"
                className={SOLID}
                {...tap(paused ? 'resume' : 'pause', () => {
                  const event = paused ? 'host:resume' : 'host:pause';
                  void send(event, () => client.emitWithAck(event, undefined));
                })}
              >
                {paused ? 'Resume game' : 'Pause game'}
              </button>
            )}
            {!ending && (
              <>
                <button type="button" className={OUTLINE} onClick={() => open({ name: 'blinds' })}>
                  Change blinds
                </button>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => open({ name: 'increase' })}
                >
                  Blind timer:{' '}
                  {room.settings.blindIncreaseMinutes === null
                    ? 'off'
                    : `${room.settings.blindIncreaseMinutes}\u00a0min`}
                </button>
              </>
            )}
            <button
              type="button"
              className={`${OUTLINE} ${started && !ending ? '' : 'col-span-2'}`}
              onClick={() => open({ name: 'hold' })}
            >
              Seat hold: {holdMinutes} min
            </button>
          </div>
          {others.length > 0 && (
            <ul aria-label="Players" className="flex min-h-24 flex-col gap-2 overflow-y-auto">
              {others.map((s) => (
                <li key={s.userId} className="flex shrink-0 items-center gap-2">
                  <span className="min-w-0 flex-1 text-base leading-tight text-cream">
                    <span className="block truncate">{s.username}</span>
                    {s.note && <span className="block text-sm text-cream/60">{s.note}</span>}
                  </span>
                  {s.canHost && (
                    <button
                      type="button"
                      aria-label={`Make host: ${s.username}`}
                      className={`${OUTLINE} shrink-0 px-2 text-sm`}
                      {...(() => {
                        const props = tap(`transfer:${s.userId}`, () =>
                          open({ name: 'transfer', userId: s.userId }),
                        );
                        return { ...props, disabled: props.disabled || !s.connected };
                      })()}
                    >
                      Make host
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${s.username}`}
                    className={`${DANGER} shrink-0 text-sm`}
                    {...(() => {
                      const props = tap(`kick:${s.userId}`, () =>
                        open({ name: 'kick', userId: s.userId }),
                      );
                      return { ...props, disabled: props.disabled || s.removing };
                    })()}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ending && later ? (
            <p role="status" className="shrink-0 py-2 text-center text-base text-cream">
              Game ends after this hand
            </p>
          ) : (
            <button
              type="button"
              className={`${DANGER} ${ROW}`}
              {...tap('end', () => open({ name: 'end' }))}
            >
              End game
            </button>
          )}
          {/* Side by side: the menu has no height to spare on a short screen. */}
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <button type="button" className={OUTLINE} onClick={() => open({ name: 'mutes' })}>
              Chat mutes
            </button>
            <button type="button" className={OUTLINE} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      )}
      {view.name === 'blinds' && (
        <Blinds
          // Filled in again if the blinds move while it is open: never save a level gone by.
          key={`${(room.nextBlinds ?? room.settings).smallBlind}/${(room.nextBlinds ?? room.settings).bigBlind}`}
          room={room}
          busy={busy || !ready}
          onBack={back}
          onSave={(smallBlind, bigBlind) =>
            void send('host:settings', () =>
              client.emitWithAck('host:settings', { smallBlind, bigBlind }),
            )
          }
        />
      )}
      {view.name === 'increase' && (
        <BlindIncrease
          room={room}
          busy={busy || !ready}
          onBack={back}
          onSave={(patch) =>
            void send('host:blind_increase', () => client.emitWithAck('host:blind_increase', patch))
          }
        />
      )}
      {view.name === 'hold' && (
        <div className="flex flex-col gap-2">
          <p className="text-center text-sm text-cream/75">
            How long a player who drops keeps their seat.
          </p>
          <div className="grid grid-cols-4 gap-2">
            {SEAT_HOLD_CHOICES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={minutes === holdMinutes}
                className={minutes === holdMinutes ? SOLID : OUTLINE}
                {...tap(
                  `hold:${minutes}`,
                  () =>
                    void send('host:seat_hold', () =>
                      client.emitWithAck('host:seat_hold', { minutes }),
                    ),
                )}
              >
                {minutes} min
              </button>
            ))}
          </div>
          <button type="button" className={OUTLINE} onClick={back}>
            Back
          </button>
        </div>
      )}
      {view.name === 'mutes' && (
        <div className="flex min-h-0 flex-col gap-2">
          <p className="text-center text-sm text-cream/75">
            A muted player can&apos;t chat or react. Everything else stays.
          </p>
          {mutable.length === 0 ? (
            <p className="py-2 text-center text-base text-cream">Nobody else is here yet.</p>
          ) : (
            <ul aria-label="Chat mutes" className="flex min-h-12 flex-col gap-2 overflow-y-auto">
              {mutable.map((m) => (
                <li key={m.userId} className="flex shrink-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-base text-cream">
                    {m.username}
                    {m.muted && <span className="text-sm text-chip-red"> · muted</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={
                      m.userId === userId
                        ? 'Unmute yourself'
                        : `${m.muted ? 'Unmute' : 'Mute'} ${m.username}`
                    }
                    className={`${OUTLINE} w-24 shrink-0`}
                    // A new id once it flips: a second tap cannot flip it straight back.
                    {...tap(`mute:${m.userId}:${m.muted}`, () => void mute(m.userId, !m.muted))}
                  >
                    {m.muted ? 'Unmute' : 'Mute'}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={`${OUTLINE} ${ROW}`} onClick={back}>
            Back
          </button>
        </div>
      )}
      {view.name === 'kick' && target && (
        <Confirm
          title={`Remove ${target.username}?`}
          detail={`${fate} They must ask to join again.`}
          yes={`Remove ${target.username}`}
          // Held again if what it would do changes.
          id={`yes-kick:${target.userId}:${fate}`}
          tap={tap}
          busy={busy}
          onBack={back}
          onYes={() =>
            void send('host:kick', () => client.emitWithAck('host:kick', { userId: target.userId }))
          }
        />
      )}
      {view.name === 'transfer' && target && (
        <Confirm
          title={`Make ${target.username} the host?`}
          detail="They take over the room at once and you lose the host controls."
          yes={`Make ${target.username} host`}
          id={`yes-transfer:${target.userId}`}
          tap={tap}
          busy={busy}
          onBack={back}
          onYes={() =>
            void send('host:transfer', () =>
              client.emitWithAck('host:transfer', { userId: target.userId }),
            )
          }
        />
      )}
      {view.name === 'end' && (
        <Confirm
          title={later ? 'End the game after this hand?' : 'End the game for everyone?'}
          detail={`This can't be undone.${
            hand
              ? ` The hand in play is finished first and nobody is refunded. No new hand is dealt.${
                  room.paused ? ' The game resumes so it can be finished.' : ''
                }${
                  room.settings.turnTimerSeconds === null
                    ? ` The turn timer is off, so every turn now gets ${FORCED_TURN_SECONDS} seconds, then checks or folds.`
                    : ''
                }`
              : runout
                ? ` The hand on the table is finished first. No new hand is dealt.${
                    room.paused ? ' The game resumes so it can be finished.' : ''
                  }`
                : ''
          }`}
          yes={later ? 'End after this hand' : 'End game now'}
          // Held again if what it would do changes.
          id={`yes-end:${later ? 'after' : 'now'}`}
          tap={tap}
          busy={busy}
          onBack={back}
          onYes={() => void send('host:end', () => client.emitWithAck('host:end', undefined))}
        />
      )}
    </div>,
    document.body,
  );
}

export function HostMenu({
  room,
  userId,
  ready,
  client,
}: {
  room: PublicRoomState | null;
  userId: string;
  /** True only after the `room:enter` ack: nothing may be sent before. */
  ready: boolean;
  client: Client;
}) {
  const [open, setOpen] = useState(false);
  const hosting = room !== null && room.hostId === userId && room.status !== 'ended';
  const hand = room?.hand && room.hand.street !== 'ended' ? room.hand : null;
  const myTurn =
    room?.status === 'playing' &&
    hand !== null &&
    hand.currentActor !== null &&
    room.seats[hand.currentActor]?.userId === userId;
  const urgent = myTurn || (room?.status === 'playing' && (hand?.pendingAwards.length ?? 0) > 0);
  // Only as it arrives: the host may still open the menu during their turn.
  const [wasUrgent, setWasUrgent] = useState(urgent);
  if (urgent !== wasUrgent) {
    setWasUrgent(urgent);
    if (urgent) setOpen(false);
  }
  if (open && !hosting) setOpen(false);
  if (!hosting) return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-testid="host-button"
        disabled={!ready}
        onClick={() => setOpen(true)}
        className="min-h-11 shrink-0 rounded-xl border border-brass px-3 text-base font-semibold text-brass active:brightness-90 disabled:border-felt-700 disabled:text-cream/30"
      >
        Host
      </button>
      {open && (
        <Sheet
          room={room}
          userId={userId}
          ready={ready}
          client={client}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
