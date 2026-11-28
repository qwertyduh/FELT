import { lazy } from 'react';
import { Route, Routes } from 'react-router';
import { LazyPage } from './components/LazyPage';
import { RouteGuard } from './components/RouteGuard';
import { CreateRoom } from './routes/CreateRoom';
import { Home } from './routes/Home';
import { NotFound } from './routes/NotFound';
import { Onboarding } from './routes/Onboarding';
import { Recap } from './routes/Recap';
import { Room } from './routes/Room';

// Loaded only when opened, so that players at a table do not wait for the bots and lessons.
const Practice = lazy(() => import('./routes/Practice').then((m) => ({ default: m.Practice })));
const Learn = lazy(() => import('./routes/Learn').then((m) => ({ default: m.Learn })));

export function App() {
  return (
    <div className="flex min-h-dvh justify-center">
      <main
        className="flex min-h-dvh w-full max-w-[480px] flex-col p-4"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
          paddingRight: 'max(1rem, env(safe-area-inset-right))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        }}
      >
        <RouteGuard>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/new" element={<CreateRoom />} />
            <Route path="/r/:code" element={<Room />} />
            <Route
              path="/practice"
              element={
                <LazyPage key="practice">
                  <Practice />
                </LazyPage>
              }
            />
            <Route
              path="/learn"
              element={
                <LazyPage key="learn">
                  <Learn />
                </LazyPage>
              }
            />
            <Route path="/recap/:slug" element={<Recap />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </RouteGuard>
      </main>
    </div>
  );
}
