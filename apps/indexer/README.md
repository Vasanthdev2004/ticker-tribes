# indexer

Ponder indexer for Ticker Tribes on Base. It follows two things:

- **Stocks.** Every `Transfer` of the ten Coinbase tokenized stocks (B20 precompiles), raw balances per account and holder totals per stock.
- **Armies.** `TribeRegistry` events (`TribeAdded`, `TribeUpdated`, `Enlisted`, `Defected`, `Left`, settings).
- **Clock.** A block tick about every 10 minutes (`src/clock.ts`). Jobs run on the first tick at or after their time, by block timestamp, so they do not depend on the block rate (Base blocks are 0.2 s): the daily snapshot after 00:00 UTC, and the Weekend War.

The daily snapshot prices every army's stock at that block (B20 UI multiplier Ã— Chainlink price), marks each member active if they hold at least the registry minimum ($1) at a price no older than the registry's `maxPriceAge`, and then:

- **Hold streak:** +1 for each consecutive active day; a missed day restarts at 1; inactive resets to 0. Defecting starts a new streak; the longest streak is kept.
- **Recruit credit:** a recruit counts for its referrer once it is active at a snapshot at least 24 hours after first enlisting. Once only.
- **Army totals:** active members and their total value, for the leaderboard.

The **Weekend War** (rules: `docs/WEEKEND_WAR.md`) takes a baseline after Friday 21:00 UTC, scores hourly, and finalises after Monday 00:00 UTC. Score = net active holders × 100 + the stock's weekend price move (30-minute TWAP from its Aerodrome USDC pool, capped at ±20%) ÷ 10 bps.

RPC errors in the snapshot are not swallowed: Ponder retries and then stops, so a flaky RPC cannot wipe streaks. Backfilling past snapshots needs an archive RPC.

```bash
cp .env.example .env.local   # set RPC_URL, START_BLOCK, REGISTRY_ADDRESS, REGISTRY_START_BLOCK
pnpm dev                     # indexes and serves on http://localhost:42069
pnpm test                    # unit tests for the streak and recruit rules
pnpm e2e                     # local end-to-end run on anvil (needs foundry on PATH)
```

## API

| Route | Returns |
| --- | --- |
| `GET /armies` | Every army: enlisted members, active members and active value at the latest snapshot |
| `GET /armies/:id` | One army |
| `GET /armies/:id/members?sort=streak\|value\|recent&limit=50` | Members of one army |
| `GET /armies/:id/generals` | Top recruiters of one army |
| `GET /members/:address` | Army, streaks, recruits, soldier number and 60 days of snapshot history |
| `GET /members/:address/recruits` | Who a wallet recruited, and whether each counted |
| `GET /activity?army=1&limit=50` | Enlistments, defections and departures, newest first (each has a tx hash for Basescan) |
| `GET /stats` | Totals for the stats page |
| `GET /wars` | Weekend Wars, newest first |
| `GET /wars/current` | The running (or last) war with ranked armies, the next start time and the rules |
| `GET /wars/:id` | One war (id = unix time of its Friday 21:00 UTC start) with ranked armies |
| `GET /tokens` | Holder and transfer totals per stock |
| `GET /accounts/:address` | Raw balances of one account |
| `GET /tokens/:address/holders?limit=50` | Largest raw holders of one stock |

Dollar values are in 1e-6 USD (USDC units) as decimal strings. Balances are raw; see `packages/shared` for the conversion.

## End-to-end run

`scripts/e2e-anvil.sh` starts anvil with Base's chain id on Thursday 2026-11-26. It puts mock stock tokens, price feeds and TWAP pools at the real NVDAc / TSLAc addresses, deploys `TribeRegistry`, and plays out enlisting, a recruit that holds, a recruit that sells, a defection and a departure. Then it runs the indexer and steps the clock through Friday's snapshot, the War #1 baseline, a weekend join, a sale and a +5% NVDA move, and the Saturday to Monday snapshots and final score. It checks the API (`scripts/e2e-check.mjs`, 19 checks). No real funds or networks are involved. It uses anvil's public test mnemonic.

The tooling (tsconfig, Ponder env types, vitest config) and the holder-delta pattern come from the indexer in our earlier `giwa-launchpad` project (commit `47c6cf4`).
