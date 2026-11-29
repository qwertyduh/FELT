import { Link } from 'react-router';
import { protocolName } from '@felt/protocol';
import { AuthStatus } from '../components/AuthStatus';
import { InstallPrompt } from '../components/InstallPrompt';
import { JoinRoom } from '../components/JoinRoom';
import { useAppStore } from '../store/app';

export function Home() {
  const appName = useAppStore((s) => s.appName);
  return (
    <section>
      <h1 className="text-4xl font-bold tracking-wide">{appName}</h1>
      <p className="mt-2 text-sm opacity-70">Home (protocol: {protocolName})</p>
      <div className="mt-4">
        <AuthStatus />
      </div>
      <Link
        to="/new"
        className="mt-6 flex min-h-14 items-center justify-center rounded-2xl bg-brass px-4 text-lg font-semibold text-felt-950 active:brightness-90"
      >
        Create room
      </Link>
      <JoinRoom />
      <Link
        to="/learn"
        className="mt-4 flex min-h-12 items-center justify-center rounded-2xl border border-brass px-4 text-base font-semibold text-brass active:brightness-90"
      >
        Learn the game
      </Link>
      <nav className="mt-4 flex flex-col underline">
        <Link to="/onboarding" className="inline-flex min-h-11 items-center">
          Onboarding
        </Link>
        <Link to="/practice" className="inline-flex min-h-11 items-center">
          Practice
        </Link>
      </nav>
      <InstallPrompt />
    </section>
  );
}
