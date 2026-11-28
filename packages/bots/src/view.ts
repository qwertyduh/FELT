/**
 * What a bot (or the hints, P59) may see: exactly what a player at the table sees. There is no
 * field for the deck or anybody's cards, and a `HandState` is not assignable to `BotView`; your
 * own two cards are passed separately.
 */
import { legalActions } from '@felt/engine';
import type { Card, HandState, LegalActions, PlayerStatus, Street } from '@felt/engine';

export interface BotPlayer {
  playerId: string;
  seat: number;
  /** Chips behind. */
  stack: number;
  /** Chips in on this street. */
  bet: number;
  /** Chips in over the whole hand. */
  committed: number;
  status: PlayerStatus;
  hole?: never;
}

export interface BotView {
  street: Street;
  board: readonly Card[];
  /** Everyone dealt in, folded players included, in seat order. */
  players: readonly BotPlayer[];
  button: number;
  bigBlind: number;
  currentBet: number;
  /** The choices of the player on turn (`legalActions` in the engine), or null. */
  options: LegalActions | null;
  deck?: never;
}

/** Copies the public fields out of a hand, one by one, so nothing hidden comes along. */
export function toBotView(state: HandState): BotView {
  return {
    street: state.street,
    board: [...state.board],
    players: state.players.map((p) => ({
      playerId: p.playerId,
      seat: p.seat,
      stack: p.stack,
      bet: p.bet,
      committed: p.committed,
      status: p.status,
    })),
    button: state.button,
    bigBlind: state.bigBlind,
    currentBet: state.currentBet,
    options: legalActions(state),
  };
}
