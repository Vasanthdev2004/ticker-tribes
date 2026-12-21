# indexer

The Base indexer uses the same Ponder schema, event handlers and public API in both runtimes. It follows:

- **Armies.** `TribeRegistry` events (`TribeAdded`, `TribeUpdated`, `Enlisted`, `Defected`, `Left`, settings).
- **Clock.** A block tick about every 10 minutes (`src/clock.ts`). Jobs run on the first tick at or after their time, by block timestamp, so they do not depend on the block rate (Base blocks are 0.2 s): the daily snapshot after 00:00 UTC, and the Weekend War.

The daily snapshot values a member's raw token balance at that block using the Chainlink price. A member is active if they meet the registry minimum ($1) at a price no older than `maxPriceAge`. The snapshot updates the following fields.

- **Hold streak:** +1 for each consecutive active day; a missed day restarts at 1; inactive resets to 0. Defecting starts a new streak; the longest streak is kept.
- **Recruit credit:** a recruit counts for its referrer once it is active at a snapshot at least 24 hours after first enlisting. Once only.
- **Army totals:** active members and their total value, for the leaderboard.

The **Weekend War** (rules: `docs/WEEKEND_WAR.md`) takes a baseline after Friday 21:00 UTC, scores hourly, and finalises after Monday 00:00 UTC. Score = net active holders × 100 + the stock's weekend price move (30-minute TWAP from its Aerodrome USDC pool, capped at ±20%) ÷ 10 bps.

Both runtimes abort a snapshot on an RPC error to protect streaks. Backfilling past snapshots needs an archive RPC.

## Incremental sync

Use Ponder to bootstrap a fresh database. Railway runs the smaller Node bundle against the resulting PostgreSQL database. See [deployment and rollback](../../docs/DEPLOY.md#3-indexer).

- The first run copies the ten application tables and their matching Base checkpoint in a single repeatable-read transaction. The destination is `<DATABASE_SCHEMA>_batch_v1`. The worker only reads the Ponder schema. Each later boot resumes the destination cursor.
- Every 20 seconds the worker reads the Base **safe** head and requests up to 3,000 blocks of registry logs at a time. Newly mined events can take a few minutes to appear. Only log blocks, clock ticks and boundary blocks need headers. Clock ticks retain their original offset from the registry deployment. Valuations use the tick's exact block number.
- Every batch locks its cursor row, applies logs in chain order before the corresponding tick and commits the cursor in the same transaction. Failed batches retry with backoff up to 60 seconds. A conflicting checkpoint hash stops advancement. Check the RPC against a second provider before taking recovery action.
- The bundle binds Ponder's virtual modules to a small set of database operations in `batch/`. Changes to the schema, event inputs or database methods require the dual-runtime test below. Keep a compatible source schema and version the destination when changing the data model.
- `/ready` returns 200 after initial catch-up. During a later RPC outage the readable API serves the last committed data. Check `/status` against the safe head and `/metrics` for block height, block timestamp, process RSS, sync failures and last successful sync. The batch process does not run Ponder's full metrics exporter.

```bash
cp .env.example .env.local   # set RPC_URL, REGISTRY_ADDRESS, REGISTRY_START_BLOCK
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
| `GET /wars/:id/timeline` | Every scoring of one war, one point per army, for the chart |
| `GET /soldiers?limit=100` | Enlisted soldiers across armies, most recruits then longest streak first |
| `GET /wars/:id` | One war (id = unix time of its Friday 21:00 UTC start) with ranked armies |

Dollar values are in 1e-6 USD (USDC units) as decimal strings.

The stock tokens' transfers are not indexed (NVDAc alone moves about 240,000 times a day). Balances are read with `balanceOf` for enlisted wallets only, at each snapshot.

## End-to-end run

For a side-by-side run with PostgreSQL, point `TEST_DATABASE_URL` at a fresh disposable database on `127.0.0.1` named `tribes_e2e_<run>`. Run `pnpm --filter indexer build:batch` and then `pnpm --filter indexer e2e`. The script checks both APIs, compares every application table in both directions and runs the recovery test against the populated fixture. Without this variable it runs Ponder alone with local PGlite.

`scripts/e2e-anvil.sh` starts anvil with Base's chain id on Thursday 2026-11-26. It puts mock stock tokens, price feeds and TWAP pools at the real NVDAc / TSLAc addresses, deploys `TribeRegistry`, and plays out enlisting, a recruit that holds, a recruit that sells, a defection and a departure. Then it runs the indexer and steps the clock through Friday's snapshot, the War #1 baseline, a weekend join, a sale and a +5% NVDA move, and the Saturday to Monday snapshots and final score. It checks the API (`scripts/e2e-check.mjs`, 22 checks). No real funds or networks are involved. It uses anvil's public test mnemonic.

The tooling (tsconfig, Ponder env types, vitest config) comes from the indexer in our earlier `giwa-launchpad` project (commit `47c6cf4`).
