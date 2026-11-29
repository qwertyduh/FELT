#!/usr/bin/env node
// Load test (P69): many online rooms playing hands over real sockets, against the LOCAL Docker
// sandbox only. It refuses any other target.
//
//   supabase start && npm run sandbox:up
//   node scripts/load-test.mjs                              # 50 rooms x 6 players
//   node scripts/load-test.mjs --cpus 0.1 --memory 512m --rooms 1,2,5,10
//   npm run sandbox:down
//
// Test users come from the LOCAL admin API and their tokens are signed with the local signing key
// (supabase/signing_keys.json), so no sign-in rate limit is touched and no config changes. They are
// deleted afterwards. Between room counts the sandbox's Redis is emptied and its server restarted.
//
//   --rooms 50 | 1,2,5     room counts, run one after the other
//   --players 6            per room (2-9)
//   --seconds 120          measured time per room count
//   --warmup 15            seconds of play left out of the latencies first
//   --think 500-1500       ms a player waits before acting
//   --cpus 0.1 --memory 512m   limit the server container while hands are played
//   --url http://127.0.0.1:3001   local addresses only
//
// Latency is `game:act` sent to its ack ("ack"), and to the last player at the table receiving the
// new state ("table"). Exit code 1 if any room count has errors or an ack p95 of 150ms or more.
import { Buffer } from 'node:buffer';
import { execFile, spawnSync } from 'node:child_process';
import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import process from 'node:process';
import { clearInterval, setInterval, setTimeout } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, URL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { io } from 'socket.io-client';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const SERVER = 'felt-sandbox-server-1';
const REDIS = 'felt-sandbox-redis-1';
const P95_LIMIT_MS = 150;
const ACK_TIMEOUT_MS = 20_000;
/** A running room that tells its host nothing for this long is stuck. */
const STALL_MS = 25_000;
const BUY_IN = 1_000_000;
const EMAIL_PREFIX = 'loadtest-';

function fail(message) {
  process.stderr.write(`load-test: ${message}\n`);
  process.exit(2);
}
const say = (message) => process.stdout.write(`${message}\n`);

const { values: args } = parseArgs({
  options: {
    rooms: { type: 'string', default: '50' },
    players: { type: 'string', default: '6' },
    seconds: { type: 'string', default: '120' },
    warmup: { type: 'string', default: '15' },
    think: { type: 'string', default: '500-1500' },
    cpus: { type: 'string' },
    memory: { type: 'string' },
    url: { type: 'string', default: 'http://127.0.0.1:3001' },
  },
});
const ROOM_COUNTS = args.rooms.split(',').map(Number);
const PLAYERS = Number(args.players);
const SECONDS = Number(args.seconds);
const WARMUP = Number(args.warmup);
const [THINK_MIN, THINK_MAX = THINK_MIN] = args.think.split('-').map(Number);
const limited = args.cpus !== undefined || args.memory !== undefined;

// ---------- Guards: local only ----------
function localUrl(value, what) {
  if (!URL.canParse(value) || !LOCAL_HOSTS.has(new URL(value).hostname)) {
    fail(`refusing to run: ${what} is not a local address. This test never targets a deployment.`);
  }
  return value.replace(/\/+$/, '');
}
const SERVER_URL = localUrl(args.url, '--url');
if (!ROOM_COUNTS.every((n) => Number.isInteger(n) && n > 0)) fail('--rooms: positive integers');
if (!(Number.isInteger(PLAYERS) && PLAYERS >= 2 && PLAYERS <= 9)) fail('--players: 2 to 9');
if (![SECONDS, WARMUP, THINK_MIN, THINK_MAX].every((n) => Number.isFinite(n) && n >= 0)) {
  fail('--seconds, --warmup and --think: numbers');
}

const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8' });

/** A local port could still be a tunnel: it must be the one the sandbox container publishes. */
function assertSandbox() {
  const port = new URL(SERVER_URL).port || '80';
  const ps = docker(
    'ps',
    '--format',
    '{{.Names}}',
    '-f',
    'label=com.docker.compose.project=felt-sandbox',
    '-f',
    `publish=${port}`,
  );
  if (ps.status !== 0 || ps.stdout.trim() !== SERVER) {
    fail(`the sandbox is not serving port ${port}. Run \`npm run sandbox:up\` first.`);
  }
}

function localSupabase() {
  const status = spawnSync('supabase', ['status', '-o', 'env'], { cwd: root, encoding: 'utf8' });
  if (status.status !== 0) fail('`supabase status` failed. Is the local stack running?');
  const vars = new Map();
  for (const line of status.stdout.split('\n')) {
    const m = /^([A-Z0-9_]+)="?(.*?)"?$/.exec(line.trim());
    if (m) vars.set(m[1], m[2]);
  }
  const url = localUrl(vars.get('API_URL') ?? '', 'the Supabase URL');
  const key = vars.get('SERVICE_ROLE_KEY') || vars.get('SECRET_KEY');
  if (!key) fail('no service-role key in `supabase status`.');
  return { url, key };
}

assertSandbox();
const supabase = localSupabase();
const admin = createClient(supabase.url, supabase.key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let jwk;
try {
  jwk = JSON.parse(readFileSync(resolve(root, 'supabase/signing_keys.json'), 'utf8'))[0];
} catch {
  fail('supabase/signing_keys.json (the local signing key) is missing.');
}
const signingKey = createPrivateKey({ key: jwk, format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function tokenFor(userId) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: 'ES256', kid: jwk.kid, typ: 'JWT' })}.${b64({
    iss: `${supabase.url}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    sub: userId,
    is_anonymous: true,
    iat: now,
    exp: now + 3500,
  })}`;
  const signature = sign('sha256', Buffer.from(data), {
    key: signingKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${data}.${signature.toString('base64url')}`;
}

// ---------- Users ----------
const created = [];
async function inBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

async function createUsers(count) {
  const tag = randomUUID().slice(0, 6);
  const ids = await inBatches([...Array(count).keys()], 20, async (i) => {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${EMAIL_PREFIX}${tag}-${i}@example.invalid`,
      email_confirm: true,
    });
    if (error) throw new Error(`createUser: ${error.message}`);
    created.push(data.user.id);
    return data.user.id;
  });
  const { error } = await admin
    .from('profiles')
    .insert(ids.map((id, i) => ({ id, username: `lt_${tag}_${i}` })));
  if (error) throw new Error(`profiles: ${error.message}`);
  return ids.map((id) => ({ id, token: tokenFor(id) }));
}

async function deleteUsers() {
  const ids = created.splice(0);
  await inBatches(ids, 20, (id) => admin.auth.admin.deleteUser(id)); // profiles cascade
}

// ---------- Container ----------
function limit(on) {
  if (!limited) return;
  const info = docker('info', '--format', '{{.NCPU}} {{.MemTotal}}').stdout.trim().split(' ');
  // Docker cannot remove a limit from a running container, so "off" is the whole VM.
  const cpus = on ? (args.cpus ?? info[0]) : info[0];
  const memory = on ? (args.memory ?? info[1]) : info[1];
  const r = docker('update', '--cpus', cpus, '--memory', memory, '--memory-swap', memory, SERVER);
  if (r.status !== 0) fail(`docker update failed: ${r.stderr.trim()}`);
}

async function ready() {
  for (let i = 0; i < 120; i++) {
    const ok = await globalThis.fetch(`${SERVER_URL}/ready`).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await sleep(500);
  }
  throw new Error('the server did not become ready');
}

async function freshServer() {
  docker('exec', REDIS, 'redis-cli', 'flushall');
  if (docker('restart', SERVER).status !== 0) throw new Error('docker restart failed');
  await ready();
}

const toMiB = (text) => {
  const m = /([\d.]+)\s*([KMG]i?B|B)/.exec(text);
  if (!m) return 0;
  const unit = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 }[m[2][0]];
  return Number(m[1]) * unit;
};

/** `docker stats` until stopped. CPU is per cent of ONE core. */
function sampleStats() {
  const samples = { [SERVER]: [], [REDIS]: [] };
  let on = true;
  const loop = (async () => {
    while (on) {
      const { stdout } = await run('docker', [
        'stats',
        '--no-stream',
        '--format',
        '{{.Name}};{{.CPUPerc}};{{.MemUsage}}',
        SERVER,
        REDIS,
      ]);
      for (const line of stdout.trim().split('\n')) {
        const [name, cpu, mem] = line.split(';');
        samples[name]?.push({ cpu: parseFloat(cpu), mem: toMiB(mem.split('/')[0]) });
      }
    }
  })().catch(() => {});
  return async () => {
    on = false;
    await loop;
    const summary = (list) => ({
      cpuAvg: Math.round(list.reduce((s, x) => s + x.cpu, 0) / (list.length || 1)),
      cpuMax: Math.round(Math.max(0, ...list.map((x) => x.cpu))),
      memMaxMiB: Math.round(Math.max(0, ...list.map((x) => x.mem))),
    });
    return { server: summary(samples[SERVER]), redis: summary(samples[REDIS]) };
  };
}

/** What the server itself logged: warnings, errors and its own once-a-minute action timings. */
async function serverLog(since) {
  const { stdout, stderr } = await run('docker', ['logs', '--since', since, SERVER], {
    maxBuffer: 256 * 1024 * 1024,
  });
  const problems = {};
  const p95 = [];
  for (const line of `${stdout}\n${stderr}`.split('\n')) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.level >= 40) problems[entry.msg] = (problems[entry.msg] ?? 0) + 1;
    if (entry.metrics?.actionP95Ms !== undefined) p95.push(entry.metrics.actionP95Ms);
  }
  return { problems, actionP95Ms: p95 };
}

// ---------- One room count ----------
async function protocolVersion(token) {
  // The server names its version when refusing another one.
  const socket = io(SERVER_URL, {
    auth: { token, protocol: 0 },
    transports: ['websocket'],
    reconnection: false,
  });
  const version = await new Promise((done, reject) => {
    socket.once('connect_error', (e) =>
      e.data?.protocol ? done(e.data.protocol) : reject(new Error(`connect: ${e.message}`)),
    );
    socket.once('connect', () => reject(new Error('protocol 0 was accepted')));
  });
  socket.close();
  return version;
}

async function scenario(roomCount) {
  await freshServer();
  const users = await createUsers(roomCount * PLAYERS);
  const protocol = await protocolVersion(users[0].token);

  const errors = {};
  const count = (key) => (errors[key] = (errors[key] ?? 0) + 1);
  const ack = [];
  const table = [];
  const hands = new Set();
  let measuring = false;
  let stopping = false;
  let actions = 0;
  const think = () => THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN);

  /** emit with an ack; failures are counted and returned, never thrown. */
  const send = (client, event, payload) =>
    new Promise((done) => {
      const finish = (answer) => {
        if (!answer.ok && !stopping) count(`${event}: ${answer.error.code}`);
        done(answer);
      };
      const callback = (err, answer) =>
        finish(err ? { ok: false, error: { code: 'ack_timeout' } } : answer);
      const emitter = client.socket.timeout(ACK_TIMEOUT_MS);
      if (payload === undefined) emitter.emit(event, callback);
      else emitter.emit(event, payload, callback);
    });

  function connect(user) {
    const socket = io(SERVER_URL, {
      auth: { token: user.token, protocol },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    const client = { user, socket, state: null, acted: '' };
    socket.on('disconnect', (reason) => {
      if (!stopping) count(`disconnect: ${reason}`);
    });
    socket.on('error', (e) => count(`error event: ${e?.code ?? 'unknown'}`));
    return new Promise((done, reject) => {
      socket.once('connect', () => done(client));
      socket.once('connect_error', (e) => reject(new Error(`connect: ${e.message}`)));
    });
  }

  function act(room, client) {
    const hand = client.state.hand;
    const mine = client.state.seats.find((s) => s?.userId === client.user.id);
    if (!hand?.options || !mine || hand.currentActor !== mine.seat) return;
    if (client.state.status !== 'playing' || hand.street === 'ended') return;
    const key = `${hand.handId}|${hand.turnSeq}`;
    if (client.acted === key) return;
    client.acted = key;
    setTimeout(async () => {
      if (stopping) return;
      const { options } = hand;
      const roll = Math.random();
      const base = { handId: hand.handId, turnSeq: hand.turnSeq };
      // Small bets and no all-ins, so nobody busts and the table stays full.
      const canRaise = options.raise && options.raise.min < Math.min(options.raise.max, 2000);
      let move;
      if (canRaise && roll > 0.9) {
        move = { ...base, type: options.raise.type, amount: options.raise.min };
      } else if (options.check) move = { ...base, type: 'check' };
      else if (options.call !== null && roll > 0.15) move = { ...base, type: 'call' };
      else move = { ...base, type: 'fold' };

      const started = performance.now();
      const counted = measuring;
      const waiting = {
        handId: hand.handId,
        turnSeq: hand.turnSeq,
        started,
        counted,
        left: new Set(room.clients),
      };
      room.pending.push(waiting);
      const answer = await send(client, 'game:act', move);
      if (counted && answer.ok) {
        ack.push(performance.now() - started);
        actions += 1;
      }
    }, think());
  }

  function onState(room, client, state) {
    if (client.state && state.version <= client.state.version) return;
    client.state = state;
    if (client === room.clients[0]) room.heard = performance.now();
    const hand = state.hand;
    if (hand) {
      if (measuring) hands.add(hand.handId);
      room.pending = room.pending.filter((p) => {
        if (hand.handId !== p.handId || hand.turnSeq > p.turnSeq) p.left.delete(client);
        if (p.left.size) return true;
        if (p.counted) table.push(performance.now() - p.started);
        return false;
      });
    }
    act(room, client);
  }

  async function setUp(players) {
    const response = await globalThis.fetch(`${SERVER_URL}/rooms`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${players[0].token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        mode: 'online',
        minBuyIn: BUY_IN,
        maxBuyIn: null,
        smallBlind: 5,
        bigBlind: 10,
        maxSeats: Math.max(players.length, 2),
        turnTimerSeconds: 30,
        blindIncreaseMinutes: null,
      }),
    });
    if (response.status !== 201) throw new Error(`POST /rooms: ${response.status}`);
    const { code } = await response.json();
    const room = { code, clients: [], pending: [], heard: performance.now() };
    room.clients = await Promise.all(players.map(connect));
    const [host, ...guests] = room.clients;
    const requests = [];
    host.socket.on('host:join_request', (r) => requests.push(r.requestId));
    for (const c of room.clients) c.socket.on('room:state', (s) => onState(room, c, s));
    const must = async (client, event, payload) => {
      const answer = await send(client, event, payload);
      if (!answer.ok) throw new Error(`${event}: ${answer.error.code}`);
    };
    await must(host, 'room:enter', { code });
    await Promise.all(guests.map((c) => must(c, 'room:request_join', { code })));
    for (let i = 0; requests.length < guests.length; i++) {
      if (i > 200) throw new Error('join requests never reached the host');
      await sleep(50);
    }
    for (const requestId of requests) await must(host, 'host:admit', { requestId, approve: true });
    await Promise.all(guests.map((c) => must(c, 'room:enter', { code })));
    for (const [seat, c] of room.clients.entries()) {
      await must(c, 'room:sit', { seat, buyIn: BUY_IN });
    }
    return room;
  }

  const rooms = [];
  let stopStats;
  let watchdog;
  const lag = monitorEventLoopDelay({ resolution: 10 });
  try {
    const groups = Array.from({ length: roomCount }, (_, i) =>
      users.slice(i * PLAYERS, (i + 1) * PLAYERS),
    );
    rooms.push(...(await inBatches(groups, 5, setUp)));
    say(`  ${rooms.length} rooms of ${PLAYERS} seated; playing...`);

    limit(true);
    const since = new Date().toISOString();
    // Starts spread over one think time, as real tables are not in step.
    await Promise.all(
      rooms.map(async (room, i) => {
        await sleep((i / rooms.length) * THINK_MAX);
        room.heard = performance.now();
        await send(room.clients[0], 'host:start');
      }),
    );
    watchdog = setInterval(() => {
      for (const room of rooms) {
        if (performance.now() - room.heard > STALL_MS) {
          count('stalled room');
          room.heard = performance.now();
        }
      }
    }, 1000);
    await sleep(WARMUP * 1000);
    measuring = true;
    lag.enable();
    stopStats = sampleStats();
    await sleep(SECONDS * 1000);
    measuring = false;
    lag.disable();
    const stats = await stopStats();
    stopStats = undefined;
    const log = await serverLog(since);
    const oom = docker('inspect', '-f', '{{.State.OOMKilled}} {{.RestartCount}}', SERVER).stdout;
    if (oom.startsWith('true')) count('server out of memory');
    return {
      rooms: roomCount,
      players: PLAYERS,
      actions,
      actionsPerSec: Number((actions / SECONDS).toFixed(1)),
      hands: hands.size,
      ack: percentiles(ack),
      table: percentiles(table),
      errors,
      ...stats,
      log,
      loadGeneratorLagP99Ms: Math.round(lag.percentile(99) / 1e6),
    };
  } finally {
    stopping = true;
    clearInterval(watchdog);
    await stopStats?.();
    limit(false);
    for (const room of rooms) for (const c of room.clients) c.socket.close();
    await deleteUsers();
  }
}

function percentiles(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const at = (p) =>
    sorted.length
      ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)])
      : null;
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

// ---------- Run ----------
process.once('SIGINT', () => {
  limit(false);
  void deleteUsers().finally(() => process.exit(130));
});

let failed = false;
try {
  say(
    `Target ${SERVER_URL} (sandbox). Limits while playing: ${
      limited ? `cpus ${args.cpus ?? 'all'}, memory ${args.memory ?? 'all'}` : 'none'
    }. Think ${THINK_MIN}-${THINK_MAX}ms, ${WARMUP}s warm-up + ${SECONDS}s measured.`,
  );
  for (const n of ROOM_COUNTS) {
    say(`\n== ${n} rooms x ${PLAYERS} players`);
    const result = await scenario(n);
    const errorCount = Object.values(result.errors).reduce((a, b) => a + b, 0);
    const pass = errorCount === 0 && result.ack.n > 0 && result.ack.p95 < P95_LIMIT_MS;
    failed ||= !pass;
    say(JSON.stringify(result));
    say(`  ${pass ? 'PASS' : 'FAIL'}: ack p95 ${result.ack.p95}ms, ${errorCount} errors`);
  }
} catch (err) {
  failed = true;
  process.stderr.write(`load-test: ${err instanceof Error ? err.message : err}\n`);
  limit(false);
  await deleteUsers();
}
process.exit(failed ? 1 : 0);
