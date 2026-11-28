// Release the pushed commit: server (Render, through its deploy hook) first, then the web app
// (Vercel), only once the new server is live. Database migrations are NOT applied here.
// The hook is a secret kept outside the repo and is never printed.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { io } from 'socket.io-client';

/* global console, fetch, AbortSignal, setTimeout */

const SERVER = 'https://felt-server-08v6.onrender.com';
const WEB = 'https://felt-rosy-sigma.vercel.app';
const BRANCH = 'rebuild'; // what render.yaml deploys
const WAIT_MS = 20 * 60_000;

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
function fail(message) {
  console.error(message);
  process.exit(1);
}

if (run('git', ['status', '--porcelain'])) fail('Commit or discard local changes first.');
if (run('git', ['branch', '--show-current']) !== BRANCH) fail(`Release from ${BRANCH}.`);
run('git', ['fetch', '-q', 'origin', BRANCH]);
const commit = run('git', ['rev-parse', 'HEAD']);
if (commit !== run('git', ['rev-parse', `origin/${BRANCH}`]))
  fail('Push first: Render builds GitHub.');

let hook;
try {
  hook = readFileSync(join(homedir(), '.felt-render-hook'), 'utf8').trim();
} catch {
  fail('No deploy hook: save it to ~/.felt-render-hook (see docs/DEPLOY.md).');
}
if (!hook.startsWith('https://api.render.com/deploy/')) fail('That is not a Render deploy hook.');

const versions = readFileSync(join(root, 'packages/protocol/src/version.ts'), 'utf8');
const list = /WIRE_FINGERPRINTS = \[([\s\S]*?)\]/.exec(versions);
const wanted = list?.[1].match(/'[^']+'/g)?.length;
if (!wanted) fail('Could not read the protocol version.');

/** Seconds the serving instance has been up, or null if it did not answer. */
async function uptime() {
  try {
    const res = await fetch(`${SERVER}/health`, { signal: AbortSignal.timeout(90_000) });
    return res.ok ? (await res.json()).uptime : null;
  } catch {
    return null;
  }
}

/** The server states its version when refusing a wrong one, before looking at any sign-in. */
const serverProtocol = () =>
  new Promise((done) => {
    const socket = io(SERVER, {
      auth: { token: 'release-probe', protocol: 0 },
      reconnection: false,
      transports: ['websocket'],
      timeout: 30_000,
    });
    const end = (value) => (socket.close(), done(value));
    socket.on('connect_error', (e) => end(e.data?.protocol ?? null));
    socket.on('connect', () => end(null));
  });

// Wake it first, so a restart seen later is the new deploy and not the old one waking up.
const before = await uptime();
if (before === null) fail('The server is not answering; check Render before releasing.');
const seenAt = Date.now();

console.log(`Releasing ${commit.slice(0, 7)} (protocol ${wanted}). Starting the server deploy…`);
const started = await fetch(hook, { method: 'POST' }).catch(() => null);
if (!started?.ok) fail(`Render refused the deploy hook (${started?.status ?? 'no answer'}).`);

for (;;) {
  await sleep(20_000);
  const now = await uptime();
  const restarted = now !== null && now < before + (Date.now() - seenAt) / 1000 - 15;
  if (restarted && (await serverProtocol()) === wanted) break;
  if (Date.now() - seenAt > WAIT_MS)
    fail('The new server did not go live in 20 minutes. Web left as it was; check Render Events.');
}
console.log('Server is live. Deploying the web app…');

// A clean export of the commit: no local env files or tests are uploaded.
const dir = mkdtempSync(join(tmpdir(), 'felt-release-'));
try {
  const tar = join(dir, 'head.tar');
  const out = join(dir, 'web');
  mkdirSync(join(out, '.vercel'), { recursive: true });
  run('git', ['archive', '--output', tar, commit]);
  run('tar', ['-xf', tar, '-C', out]);
  cpSync(join(root, '.vercel/project.json'), join(out, '.vercel/project.json'));
  execFileSync('vercel', ['deploy', '--prod', '--yes'], { cwd: out, stdio: 'ignore' });
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const page = await (await fetch(WEB)).text();
const bundle = /\/assets\/[^"]+\.js/.exec(page)?.[0];
if (!bundle || !(await (await fetch(WEB + bundle)).text()).includes(SERVER))
  fail('The web app deployed but does not point at the server; check Vercel.');
const ready = await fetch(`${SERVER}/ready`);
if (!ready.ok) fail(`Server readiness check failed (${ready.status}).`);
console.log(`Released ${commit.slice(0, 7)}: ${WEB}`);
