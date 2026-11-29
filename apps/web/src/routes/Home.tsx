import { Link } from 'react-router';
import { AuthStatus } from '../components/AuthStatus';
import { HeroArt } from '../components/HeroArt';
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
      <header className="pt-3 text-center">
        <Wordmark name={appName} />
        <p className="mx-auto mt-7 max-w-[16ch] font-display text-[2rem] leading-[1.15] font-semibold text-cream">
          Poker night, minus the chip counting.
        </p>
        <p className="mx-auto mt-3 max-w-[30ch] text-sm text-cream/70">
          Private tables with friends. The host lets everyone in.
        </p>
      </header>

      <div className="mt-6">
        <Link
          to="/new"
          className="flex min-h-14 items-center justify-center rounded-2xl bg-linear-to-b from-brass-lit to-brass px-4 text-lg font-semibold text-felt-950 shadow-lg shadow-black/50 active:brightness-90"
        >
          Create room
        </Link>
        <JoinRoom />
      </div>

      {/* Full width of the screen; on a wide one its edges fade into the room. */}
      <HeroArt className="-mx-4 mt-3 min-[481px]:[mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]" />

      <h2 className="relative -mt-4 mb-2 text-sm text-cream/75">On your own, even offline</h2>
      <nav aria-label="Play on your own" className="relative grid grid-cols-2 gap-3">
        {ALONE.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex min-h-20 flex-col justify-center rounded-2xl border border-felt-700/70 bg-felt-950/70 px-3 py-3 active:brightness-125"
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
