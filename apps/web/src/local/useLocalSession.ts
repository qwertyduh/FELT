import { useStore } from 'zustand';
import { resultHeld } from '../lib/cards';
import type { LocalRunner, LocalSession } from './runner';

/**
 * The session as a screen may show it: while an all-in result is still being turned over
 * (`useShownRoom`), who went bust and whether it is over are not given away.
 */
export function useLocalSession(runner: LocalRunner): LocalSession {
  const session = useStore(runner.session);
  const held = useStore(runner.store, (s) => {
    const hand = s.room?.hand ?? null;
    return resultHeld(hand) && hand!.handId !== s.releasedHandId;
  });
  if (!held) return session;
  return { ...session, phase: 'hand_over', over: null, bustedIds: [] };
}
