import { useEffect } from 'react';
import { Link } from 'react-router';
import { restartAuth } from '../lib/auth';
import { useAuthStore } from '../lib/authStore';
import { loadMe, useMeStore } from '../lib/meStore';

export function AuthStatus() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.userId);
  const error = useAuthStore((s) => s.error);
  const meStatus = useMeStore((s) => s.status);
  const meOwner = useMeStore((s) => s.forUserId);
  const me = useMeStore((s) => s.me);
  const meError = useMeStore((s) => s.error);

  useEffect(() => {
    if (status === 'signedIn' && userId) void loadMe(userId); // no-op when already cached
  }, [status, userId]);

  if (status === 'loading') {
    return (
      <p data-testid="auth-status" className="text-center text-sm text-cream/75">
        Signing in…
      </p>
    );
  }
  if (status === 'error') {
    return (
      <div data-testid="auth-status" className="flex items-center justify-center gap-3 text-sm">
        <span className="text-chip-red">{error ?? 'Sign-in failed'}</span>
        <button
          type="button"
          className="min-h-11 rounded-xl border border-brass px-3 text-brass"
          onClick={() => void restartAuth()}
        >
          Retry
        </button>
      </div>
    );
  }
  const mine = meOwner === userId;
  const username = mine ? me?.username : undefined;
  return (
    <p data-testid="auth-status" className="text-center text-sm text-cream/75">
      {username ? (
        <>
          Playing as{' '}
          <span data-testid="auth-me" className="font-semibold text-cream">
            @{username}
          </span>
        </>
      ) : mine && me ? (
        <Link to="/onboarding" className="inline-flex min-h-11 items-center text-brass underline">
          <span data-testid="auth-me">Pick a username</span>
        </Link>
      ) : (
        <span data-testid="auth-me">
          {mine && meStatus === 'error' ? `Couldn't load profile (${meError})` : 'Loading profile…'}
        </span>
      )}
    </p>
  );
}
