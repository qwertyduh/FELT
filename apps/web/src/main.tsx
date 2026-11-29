import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { startAuth } from './lib/auth';
import { listenForInstall } from './lib/install';
import { registerServiceWorker } from './lib/pwa';
import { isPublicPath } from './lib/recap';
import { listenForSoundUnlock } from './lib/turnAlert';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Single-flight; runs once outside React so StrictMode can't double it. Public pages (a shared
// recap, practice) are used signed out: opening one must not create an anonymous user.
if (!isPublicPath(window.location.pathname)) void startAuth();

listenForInstall();
listenForSoundUnlock();
registerServiceWorker();

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
