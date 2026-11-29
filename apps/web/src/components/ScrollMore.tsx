/**
 * A box that scrolls and says so: while there is text below, a "More below" button sits under it
 * (not over the text) and scrolls on.
 */
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

export function ScrollMore({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = () => {
    const el = box.current;
    if (el) setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 2);
  };
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    // Also reports once as it starts.
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    watch.observe(content.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div
        {...rest}
        ref={box}
        // Reachable by keyboard.
        tabIndex={0}
        onScroll={measure}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div ref={content}>{children}</div>
      </div>
      {more && (
        <button
          type="button"
          // 24px tall; the tap area reaches 20px up, over the text, to make 44.
          className="relative h-6 shrink-0 before:absolute before:inset-x-0 before:-top-5 before:bottom-0 border-t border-felt-700 text-xs font-semibold text-brass"
          onClick={() => box.current?.scrollBy({ top: box.current.clientHeight * 0.8 })}
        >
          More below ↓
        </button>
      )}
    </div>
  );
}
