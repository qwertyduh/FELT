import { Link } from 'react-router';
import { CardBack } from '../components/cards/PlayingCard';
import { SOLID } from '../lib/actionUi';

export function NotFound() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <CardBack className="w-20 rotate-6" />
      <h1 className="font-display text-3xl font-semibold text-cream">Page not found</h1>
      <p className="max-w-[28ch] text-cream/75">
        Nothing is dealt at this address. If a friend sent you an invite, ask for the link again.
      </p>
      <Link to="/" className={`${SOLID} flex items-center justify-center px-8`}>
        Go home
      </Link>
    </section>
  );
}
