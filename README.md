<p align="center">
  <img src="docs/assets/banner.svg" alt="FELT: poker night, minus the chip counting" width="100%">
</p>

<p align="center">
  <b>No-Limit Texas Hold'em with friends, from your phones.</b><br>
  Open a private room, send the link, let your friends in. No download and no account: just pick a name.
</p>

<p align="center">
  <a href="https://felt-rosy-sigma.vercel.app"><b>♠ Play FELT</b></a>
  &nbsp;&nbsp;
  <a href="https://felt-rosy-sigma.vercel.app/practice">♥ Practice against bots</a>
  &nbsp;&nbsp;
  <a href="https://felt-rosy-sigma.vercel.app/learn">♣ Learn the game</a>
</p>

<table align="center">
  <tr>
    <td align="center"><img src="docs/assets/home.png" alt="Home screen with Create room, Join a room, Practice and Learn" width="250"></td>
    <td align="center"><img src="docs/assets/table.png" alt="A hand on the flop with outs, pot odds and equity hints" width="250"></td>
    <td align="center"><img src="docs/assets/showdown.png" alt="Showdown: both hands face up and the winner announced" width="250"></td>
  </tr>
  <tr>
    <td align="center">Start or join in a tap</td>
    <td align="center">Practice with live hints</td>
    <td align="center">At showdown, every hand still in opens</td>
  </tr>
</table>

## Three ways to play

| | Who deals | What FELT does |
|---|---|---|
| **Online** | FELT | Shuffles, deals, runs the betting and pays the pots. Play from anywhere. |
| **Hybrid** | You, with real cards | Tracks every bet, pot and side pot. No physical chips needed. |
| **Practice** | FELT, on your phone | Seven short lessons, then bots with outs, pot odds and equity. Works offline once loaded. |

## At the table

- **The host is in charge.** They approve every player and top-up, set the buy-in and blinds, and can pause, remove a player or end the night.
- **Side pots are handled.** All-ins, split pots and odd chips are worked out for you.
- **Your cards stay yours.** The server shuffles with a secure random generator and sends hole cards only to their owner.
- **Reconnects.** Lock your phone or lose signal briefly and you come back to your seat. The game and its turn timer carry on meanwhile.
- **Settle up at the end.** A recap shows who won what and who pays whom, with a link the host can share (it lasts 7 days).
- **Made for phones.** Installable, one-handed controls, screen stays awake and optional turn sound and vibration, where the phone supports them.

Chips are play chips. FELT takes no payments and moves no money.

## How it fits together

```mermaid
flowchart LR
  phone["Phone<br/>React PWA"] <-- "WebSocket" --> server["Game server<br/>Fastify + Socket.io"]
  server --> redis[("Redis<br/>live rooms")]
  server --> db[("Supabase<br/>sign-in, usernames, recaps")]
  engine["Poker engine<br/>pure TypeScript"] -.-> server
  engine -. "practice mode" .-> phone
```

The server is the only authority in multiplayer: phones send what a player wants to do, and the server decides what happens. Practice mode runs the same engine in the browser.

```
apps/web            React + Vite + Tailwind PWA
apps/server         Fastify + Socket.io game server
packages/engine     Pure poker rules: betting, side pots, showdown, odds
packages/bots       Bot strategies and hint explanations
packages/protocol   Zod schemas shared by web and server
supabase            Database migrations
docs                Product, architecture, plan and deploy notes
```

## Run it locally

You need Node 22.12+, Docker and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm ci

# Once: a local signing key for Supabase sign-in
echo '[]' > supabase/signing_keys.json
supabase gen signing-key --algorithm ES256 --append

supabase start
npm run env:local -w apps/web
npm run env:local -w apps/server

docker compose up -d redis
PORT=3001 npm run dev
```

Then open http://localhost:5173.

| Command | Does |
|---|---|
| `npm run typecheck` | Type-checks every workspace |
| `npm run lint` | Lints the repo |
| `npm run format:check` | Checks formatting |
| `npm run sandbox:up` | Runs the server from its Docker image against local Supabase |

Test files are kept out of this repository, so CI checks types, lint, formatting and builds.

## Hosting

The web app is on Vercel, the game server and Redis on Render's free tier, and sign-in and data on Supabase. The free server sleeps when idle, so the first visit after a quiet spell takes longer, and a restart there can end games in progress. Setup and release steps are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentation

- [Product requirements](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Build plan](docs/PLAN.md)
- [Deploy](docs/DEPLOY.md)

## License

No license has been chosen yet.
