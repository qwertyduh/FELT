/** Practice setup and wording (P61). Nothing here leaves the device. */
import type { BotStyle, Hint } from '@felt/bots';
import { MAX_BOTS, type LocalConfig } from '../local';

export type StyleMix = 'mixed' | BotStyle;

export interface PracticeSetup {
  bots: number;
  mix: StyleMix;
}

export const DEFAULT_SETUP: PracticeSetup = { bots: 3, mix: 'mixed' };
export const BOT_COUNTS = Array.from({ length: MAX_BOTS }, (_, i) => i + 1);
export const STYLE_MIXES: readonly { value: StyleMix; title: string; text: string }[] = [
  { value: 'mixed', title: 'Mixed', text: 'Some of each style.' },
  { value: 'tag', title: 'Tight-aggressive', text: 'Plays few hands, bets them hard.' },
  { value: 'lp', title: 'Loose-passive', text: 'Plays many hands, mostly calls.' },
];

/** The next hand waits for the player's tap: nothing is dealt by itself. */
export function practiceConfig({ bots, mix }: PracticeSetup): LocalConfig {
  return {
    bots: Array.from({ length: bots }, (_, i) => ({
      style: mix === 'mixed' ? (i % 2 === 0 ? 'tag' : 'lp') : mix,
    })),
    autoDeal: false,
  };
}

const HINTS_KEY = 'felt-practice-hints';

/** On unless the player turned them off here before. Storage may be blocked. */
export function readHints(): boolean {
  try {
    return localStorage.getItem(HINTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveHints(on: boolean): void {
  try {
    localStorage.setItem(HINTS_KEY, on ? 'on' : 'off');
  } catch {
    // Kept for this visit only.
  }
}

/**
 * The numbers as shown, rounded the way the explanation rounds them: equity down, the price up.
 * Outs only mean something with one or two cards still to come.
 */
export function hintFigures(hint: Hint, boardCards: number) {
  const outs = hint.outs.reduce((sum, group) => sum + group.cards.length, 0);
  return {
    outs: boardCards === 3 || boardCards === 4 ? String(outs) : '–',
    potOdds: hint.potOdds > 0 ? `${Math.ceil(hint.potOdds * 100 - 1e-9)}%` : 'Free',
    equity: `${Math.floor(hint.equity * 100 + 1e-9)}%`,
  };
}

/** Suit signs as text, not emoji. */
export const textSuits = (text: string): string => text.replace(/[♠♥♦♣]/g, '$&︎');
