import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { startAuth } from './lib/auth';
import { listenForInstall } from './lib/install';
import { registerServiceWorker } from './lib/pwa';
import { isPublicPath } from './lib/recap';
import { startTelemetry } from './lib/telemetry';
import { listenForSoundUnlock } from './lib/turnAlert';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// First, so that errors during start-up are reported. Off unless the build was given a DSN.
const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
const rootOptions = dsn ? startTelemetry(dsn) : {};

// Single-flight; runs once outside React so StrictMode can't double it. Public pages (a shared
// recap, practice) are used signed out: opening one must not create an anonymous user.
if (!isPublicPath(window.location.pathname)) void startAuth();

listenForInstall();
listenForSoundUnlock();
registerServiceWorker();

createRoot(root, rootOptions).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
