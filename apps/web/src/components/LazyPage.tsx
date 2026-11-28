/**
 * A page loaded on demand. If its file cannot be fetched (offline before it was stored, or removed
 * by a newer release) the user is told and offered a reload; nothing reloads by itself.
 */
import { Component, Suspense, type ReactNode } from 'react';
import { OUTLINE, SOLID } from '../lib/actionUi';
import { reloadWithLatest } from '../lib/pwa';

class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex flex-1 flex-col justify-center gap-3 text-center">
        <h1 className="font-display text-2xl font-semibold text-cream">
          Couldn&apos;t load this page
        </h1>
        <p className="text-base text-cream/75">
          FELT may have been updated, or you may be offline.
        </p>
        <button type="button" className={SOLID} onClick={() => void reloadWithLatest()}>
          Reload
        </button>
        {/* A full load: it also leaves this failure behind. */}
        <a href="/" className={`${OUTLINE} flex items-center justify-center`}>
          Go home
        </a>
      </div>
    );
  }
}

export function LazyPage({ children }: { children: ReactNode }) {
  return (
    <LoadBoundary>
      <Suspense
        fallback={
          <p role="status" className="m-auto text-cream/70">
            Loading…
          </p>
        }
      >
        {children}
      </Suspense>
    </LoadBoundary>
  );
}
