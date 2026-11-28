import { useEffect, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { restartAuth } from '../lib/auth';
import { useAuthStore } from '../lib/authStore';
import { loadMe, useMeStore } from '../lib/meStore';
import { isPublicPath } from '../lib/recap';
import { returnToFrom } from '../lib/returnTo';

const offlineLink = 'inline-flex min-h-11 items-center text-base text-brass underline';

function Splash({ children, busy = false }: { children: ReactNode; busy?: boolean }) {
  return (
    <div
      role="status"
      aria-busy={busy}
      data-testid="route-guard-splash"
      className="flex flex-1 flex-col items-center justify-center gap-4 text-center"
    >
      <p className="font-display text-4xl tracking-[0.3em] text-brass">FELT</p>
      {children}
      {/* No way in without a connection, but these two work on the device alone. */}
      {(!busy || !navigator.onLine) && (
        <nav aria-label="Play on this device" className="flex gap-4">
          <Link to="/practice" className={offlineLink}>
            Practice
          </Link>
          <Link to="/learn" className={offlineLink}>
            Learn the game
          </Link>
        </nav>
      )}
    </div>
  );
}

const retryButton =
  'min-h-12 rounded-xl border border-brass px-5 text-base font-semibold text-brass active:brightness-90';

/**
 * Sends every signed-in user without a username to /onboarding (and users who have one away
 * from it, back to the page they first asked for). Waits for sign-in and /me; a failed /me shows Retry instead of redirecting.
 */
export function RouteGuard({ children }: { children: ReactNode }) {
  const { pathname, search, hash, state } = useLocation();
  const authStatus = useAuthStore((s) => s.status);
  const authError = useAuthStore((s) => s.error);
  const userId = useAuthStore((s) => s.userId);
  const me = useMeStore();

  const stale = me.forUserId !== userId || me.status === 'idle';
  useEffect(() => {
    if (authStatus === 'signedIn' && userId && stale) void loadMe(userId);
  }, [authStatus, userId, stale]);

  // Opened with no connection: try again by itself once there is one.
  const failed = authStatus === 'error' ? 'auth' : me.status === 'error' ? 'me' : null;
  useEffect(() => {
    if (!failed) return;
    const retry = () => {
      if (failed === 'auth') void restartAuth();
      else if (userId) void loadMe(userId, { force: true });
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed, userId]);

  // A shared recap and practice are for anyone: no sign-in, no username.
  if (isPublicPath(pathname)) return <>{children}</>;

  if (authStatus === 'error') {
    return (
      <Splash>
        <p className="text-chip-red">{authError ?? 'Sign-in failed'}</p>
        <button type="button" className={retryButton} onClick={() => void restartAuth()}>
          Retry
        </button>
      </Splash>
    );
  }
  if (authStatus !== 'signedIn' || !userId || stale || me.status === 'loading') {
    return (
      <Splash busy>
        <p className="text-cream/70">Setting up your seat…</p>
      </Splash>
    );
  }
  if (me.status === 'error' || !me.me) {
    return (
      <Splash>
        <p className="text-chip-red">Couldn&apos;t load your profile.</p>
        <button
          type="button"
          className={retryButton}
          onClick={() => void loadMe(userId, { force: true })}
        >
          Retry
        </button>
      </Splash>
    );
  }

  const onOnboarding = pathname === '/onboarding';
  if (!me.me.username && !onOnboarding) {
    return <Navigate to="/onboarding" replace state={{ returnTo: pathname + search + hash }} />;
  }
  // Also fires right after a claim, so it must agree with Onboarding about where to go.
  if (me.me.username && onOnboarding) return <Navigate to={returnToFrom(state)} replace />;
  return <>{children}</>;
}
