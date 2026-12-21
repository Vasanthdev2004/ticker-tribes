# AGENTS.md

Instructions for coding agents (Codex, Claude Code, others) and humans working on Ticker Tribes. `CLAUDE.md` imports this file, so there is one source of truth.

## What this is

Ticker Tribes, our entry for Base "Stocks Maxxing Season" (Meme and Community Economies track). Deadline **Dec 5, 2026, 23:59 UTC**.
Tokenized stocks on Base become sports teams: you join a stock's army by holding at least $1 of it, keep a daily hold streak, recruit friends, and fight in the Weekend War. Full plan: `docs/PLAN.md`.

## Layout

| Path | What |
| --- | --- |
| `contracts/` | Foundry. `TribeRegistry.sol` (armies, enlist/defect/leave, $1 check on chain). Imported badge contract. |
| `apps/indexer/` | Ponder 0.17. Registry events, a clock for the daily snapshot (balanceOf for enlisted wallets, streaks, recruit credit) and the Weekend War, Hono API. Stock transfers are not indexed. |
| `apps/web/` | Next.js 14 app (imported from our WhoCasted project, renamed). SIWE, Farcaster, Drizzle/Postgres. |
| `packages/shared/` | Token addresses and feeds, raw/UI/dollar maths, ABIs. Use it; never hard-code addresses elsewhere. |
| `apps/bot/` | Telegram bot (grammY). Reads the indexer API; daily war reports, war posts, groups adopt armies. |
| `tools/kill-checks/` | Read-only checks against Base mainnet. |
| `tools/deploy/` | Deploys TribeRegistry: dry run on a real node, then send. Steps in `docs/DEPLOY.md`. |
| `docs/` | Plan and kill-check results. |

## Commands

Node 24, pnpm 12 (workspace). Foundry for `contracts/` (on Windows it lives in `~/.foundry/bin`; add it to PATH).

```bash
pnpm install
pnpm typecheck                       # all packages
pnpm test                            # all packages
pnpm --filter indexer e2e            # anvil end-to-end run of registry + indexer (needs foundry)
pnpm --filter web dev
cd contracts && forge build && forge test
pnpm --filter @ticker-tribes/shared gen:abi   # after changing TribeRegistry.sol
pnpm --filter kill-checks enlist              # simulate buy-and-enlist for all ten armies on real Base (read-only)
```

Before you say something works, run the typecheck and tests for what you touched, and say which ones you ran.

## Facts that are easy to get wrong

- The ten stocks (NVDA, META, AAPL, GOOGL, AMZN, MSFT, MSTR, SNDK, SPCX, TSLA) are **B20 precompiles** at `0xb200…` addresses, 8 decimals. Addresses and Chainlink feeds are in `packages/shared/src/tokens.ts`.
- **Raw balances never change for splits or dividends.** A UI multiplier (WAD, 1e18) does, and it only changes the shares a wallet displays. **Dollar value = raw × Chainlink price, with no multiplier**: the feed prices one raw token (SNDK after its 8-for-1 split: feed $663, one wallet share $83). Use `packages/shared/src/amounts.ts`.
- Chainlink stock feeds have 8 decimals and do not move on weekends or holidays, so "fresh" means up to 4 days old.
- Buying: USDC to a stock goes through the Aerodrome router `SWAP_ROUTER` in `packages/shared/src/pools.ts` (`exactInputSingle` with the pool's tick spacing). `pnpm --filter kill-checks buy` simulates it for all ten.
- Foundry's local EVM cannot run B20 precompiles. Fork tests skip; use the `RegistryProbe` `eth_call` check (`contracts/README.md`) or the anvil e2e with mocks.
- **Base blocks are 0.2 seconds** (measured 2026-11-23). Never count blocks to mean time; use block timestamps (see `apps/indexer/src/clock.ts`).
- Weekend prices come from Aerodrome USDC pools (`packages/shared/src/pools.ts`), because Chainlink stock feeds freeze on weekends.
- `mainnet.base.org` refuses `eth_getLogs`. Use `https://base-rpc.publicnode.com` for development.

## Rules (from the competition, not optional)

- **Honest history.** No backdated, padded or fake commits. One commit per real change, message says what it does. Imported code is labelled with its source repo and commit.
- **No fake traction.** No scripted wallets, self-recruiting or bot activity anywhere, including tests against mainnet.
- **No secrets in git.** `.env*` files stay local (`.env.example` only). Private keys only through environment variables.
- **Agents never move real funds.** No swaps, buys, transfers or mainnet deploys from an agent. The team does those by hand.
- Keep the reuse disclosure in `README.md` accurate when you import code.

## Links the web app must serve

The bot and share texts link to these, so `apps/web` needs them:

- `/army/<TICKER>`: army page, e.g. `/army/NVDA` (built)
- `?ref=<wallet>` on any page: recruit attribution, stored in `localStorage` as `tickertribes:ref` (the site pages do it inline; React pages use `components/ReferralCapture.tsx`)
- `/soldier/<wallet>`: a wallet's page with its Shareholder Card and share buttons; `/card/<wallet>` is the card as a PNG, drawn from the indexer only (nothing on it can be set from the URL)
- `/account?army=<TICKER>`: where every "Join <TICKER> Army" button goes. The buy-and-enlist flow belongs here.

## How the web app is split

- **Site pages** (`/`, `/army/[ticker]`, `/war` (the War Room, refreshed from `/war/live` every 30 s), `/ranks`, `/soldier/[address]`, `/stats`) are server-rendered HTML route handlers (`app/**/route.ts`, templates in `lib/site/`). They use the design kit in `public/assets` (its scripts own the DOM, so these pages are not React) and read the indexer through `lib/site/data.ts`. Measured zero counts are shown as zero. Missing snapshots show a pending state and indexer failures show an unavailable state. Never hard-code sample numbers.
- **Wallet pages** (`app/(account)/`: `/account`) are React with wagmi and Tailwind.
- **Themes.** Dark is the default; the nav button sets `html[data-theme="light"]` and stores it under `tickertribes:theme` (`lib/site/theme.ts`). Site pages: light tokens in `lib/site/shell.ts` and the end of `public/site.css`. Wallet pages: Tailwind neutrals (`white`, `black`, `gray-*`, `base-dark`) are variables in `app/(account)/globals.css` that flip with the theme, so `text-white` means "the text colour"; use `text-on-accent` for text on Base blue. A Tailwind config change needs a dev server restart.
- `pnpm --filter web dev:fixture` serves a test-data indexer on port 42069 for working on the pages. Test data only.
- The build needs no secrets. `SESSION_SECRET`, `DATABASE_URL` and `NEYNAR_API_KEY` are read on first use, by the imported sign-in, badge and notification routes only.

## Working together (several agents at once)

- Do not push to `main` directly. Branch as `codex/<topic>` or `claude/<topic>`, open a PR, and make sure typecheck and tests pass.
- Claim an area in the table below before starting, in the same PR or a tiny one, so two agents never edit the same files.
- Small PRs. Rebase on `main` before opening.
- If you change a shared contract (ABI, API route shape, DB schema, `packages/shared`), say so at the top of the PR. Other areas depend on it.

| Area | Owner | Status |
| --- | --- | --- |
| `apps/web/` rank insignia and homepage rank ladder | codex | implemented |
| `apps/web/` army picker, join progress, mobile scores and soldier recruit action | codex | implemented |
| `contracts/` TribeRegistry | claude | done; deploy with `tools/deploy` (a team member holds the key) |
| `apps/indexer/` | claude | done (armies, snapshot, API, e2e) |
| `apps/web/` site pages: home, `/army/[ticker]`, `/war` War Room, `/ranks`, `/stats` (`lib/site/`, `public/site.css`) | claude | done |
| `apps/web/` buy-and-enlist flow at `/account?army=TICKER` (`components/enlist/EnlistFlow.tsx`, calls from `packages/shared/src/enlist.ts`) | claude | built; simulated on real Base, not yet run with a real wallet |
| `apps/web/` Shareholder Card: image `/card/<wallet>`, page `/soldier/<wallet>` (`lib/site/card.ts`) | claude | done |
| Weekend War scoring (`apps/indexer/src/clock.ts`, `docs/WEEKEND_WAR.md`) | claude | done, e2e passing |
| Telegram bot (`apps/bot/`) | claude | done, needs a BotFather token |
| `apps/web/` Cups pages, wallet check-ins and result proof | codex | implemented |
| `apps/web/` Race the Weekend 3D and site links | codex | implemented |
| `apps/web/` live races and global time leaderboard | codex | implemented |
| `apps/web/` public race matchmaking | codex | implemented |
| `apps/web/` public queue computer opponents | codex | implemented |
| `apps/web/` Race the Weekend interface and garage | codex | implemented |
| `apps/web/` motorsport landing page and local NVDAc Pass the Wheel pilot | codex | local pilot |
| `apps/web/` shared navigation and cross-page design review | codex | implemented locally |
| Stock directory, new army registrations, registry-aware pages and upcoming votes | codex | implemented |
| Blender race assets, rendering and track telemetry in `apps/web/public/race/` | codex | implemented locally |
| Race opponent behaviour in `apps/web/public/race/` and CPU tests | codex | implemented locally |
| Race difficulty selection and production game release | codex | implemented |
| Verified grid race times, difficulty boards and finish screens | codex | implemented |
| Durable relay storage and shareable race leaderboard URLs | codex | implemented |
| Local stock ballot replacement during simultaneous Windows reads | codex | implemented |
| Ticker Tribes Builder Code and ERC-8021 attribution in the web app | codex | implemented |
| Railway resource usage, indexer sync and Drop host deployment | codex | implemented and tested |
