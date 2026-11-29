/**
 * Keyboard and screen reader manners for a sheet, dialog or panel (P67): focus moves into it when
 * it opens, Escape puts it away (the one opened last, if there are several), and focus goes back to
 * what had it. `trap` also keeps Tab inside: for the modal ones, which cover everything else.
 */
import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]';

/** Open ones, oldest first. */
const stack: symbol[] = [];

export function useSheetFocus(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  {
    open = true,
    trap = false,
    initial,
    within,
  }: {
    open?: boolean;
    trap?: boolean;
    /** Focused instead of the sheet itself. */
    initial?: RefObject<HTMLElement | null>;
    /** The part of `ref` that is the sheet, when `ref` stays after it closes. */
    within?: string;
  } = {},
): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const before = document.activeElement;
    const sheet = (within ? root.querySelector<HTMLElement>(within) : null) ?? root;
    const target = initial?.current ?? sheet;
    for (const el of [root, target]) {
      if (!el.matches(FOCUSABLE) && !el.hasAttribute('tabindex')) el.tabIndex = -1;
    }
    target.focus({ preventScroll: true });
    const id = Symbol();
    stack.push(id);
    const key = (e: KeyboardEvent) => {
      if (stack.at(-1) !== id) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      } else if (e.key === 'Tab' && trap) {
        const stops = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? at - 1 : at + 1;
        if (at >= 0 && next >= 0 && next < stops.length) return;
        e.preventDefault();
        stops.at(e.shiftKey ? -1 : 0)?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      stack.splice(stack.indexOf(id), 1);
      // Only if focus was ours to give back: never taken from wherever the user has since gone.
      const now = document.activeElement;
      if (now && now !== document.body && !root.contains(now)) return;
      const back =
        before instanceof HTMLElement && before.isConnected && before !== document.body
          ? before
          : root.isConnected
            ? root
            : null;
      back?.focus({ preventScroll: true });
    };
  }, [ref, open, trap, initial, within]);
}
