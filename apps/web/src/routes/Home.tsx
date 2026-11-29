import { Link } from 'react-router';
import { AuthStatus } from '../components/AuthStatus';
import { InstallPrompt } from '../components/InstallPrompt';
import { JoinRoom } from '../components/JoinRoom';
import { Wordmark } from '../components/Wordmark';
import { useAppStore } from '../store/app';

const ALONE = [
  { to: '/practice', title: 'Practice', text: 'Play against bots' },
  { to: '/learn', title: 'Learn the game', text: 'Seven short lessons' },
];

export function Home() {
  const appName = useAppStore((s) => s.appName);
  return (
    <section className="flex flex-1 flex-col">
      <header className="pt-8 text-center">
        <Wordmark name={appName} />
        <p className="mx-auto mt-8 max-w-[18ch] font-display text-2xl leading-snug text-cream">
          Poker night, minus the chip counting.
        </p>
      </header>

      <div className="mt-8">
        <Link
          to="/new"
          className="flex min-h-14 items-center justify-center rounded-2xl bg-brass px-4 text-lg font-semibold text-felt-950 active:brightness-90"
        >
          Create room
        </Link>
        <JoinRoom />
      </div>

      <h2 className="mt-8 mb-2 text-sm text-cream/75">On your own, even offline</h2>
      <nav aria-label="Play on your own" className="grid grid-cols-2 gap-3">
        {ALONE.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex min-h-20 flex-col justify-center rounded-2xl bg-felt-950/60 px-3 py-3 active:brightness-125"
          >
            <span className="font-display text-lg leading-tight font-semibold text-brass">
              {item.title}
            </span>
            <span className="mt-1 text-sm leading-snug text-cream/75">{item.text}</span>
          </Link>
        ))}
      </nav>

      <InstallPrompt />

      <footer className="mt-auto pt-8">
        <AuthStatus />
      </footer>
    </section>
  );
}
