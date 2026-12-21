# Ticker Tribes

**Pick your stock. Join its army. Prove it onchain.**

Ticker Tribes turns Coinbase tokenized stocks on Base into sports teams. You join NVDA Army, TSLA Army or another army by holding at least $1 of that stock in your own wallet. Armies compete on live leaderboards, recruit friends, and battle every weekend, when Wall Street is closed but onchain stocks keep trading.

Built for Base **Stocks Maxxing Season**, track **Meme and Community Economies**. The full plan is in [docs/PLAN.md](docs/PLAN.md).

> Coinbase tokenized stocks are not available to US persons. Nothing here is investment advice.

## Status

Live on Base mainnet since Nov 24, 2026 (updated Dec 12, 2026).

- App: https://ticker-tribes.vercel.app · technical proof page: https://ticker-tribes.vercel.app/proof
- [Explore stocks](https://ticker-tribes.vercel.app/stocks) searches the [Coinbase catalog](https://docs.base.org/sdks/tokenized-stocks/api-reference/list-tokenized-stocks) by name, symbol or contract address. The server checks for new listings on demand every 15 minutes. The catalog includes zero-supply listings. Only open, registered armies appear in the join picker.
- Visitors can [vote for an upcoming army](https://ticker-tribes.vercel.app/stocks?view=upcoming) without a wallet. Each browser can change or withdraw one choice. See the [voting setup and limitations](docs/STOCK_VOTES.md). Anthropic, Circle and Intel have reviewed pool and price feed settings. The owner opens each through the [existing registry](docs/ARMY_REGISTRATION.md).
- `TribeRegistry`: [`0x3d692261f454e68ed9cff83e0066b7da48a9aabd`](https://basescan.org/address/0x3d692261f454e68ed9cff83e0066b7da48a9aabd), deployed at block 61617353 with ten armies ([deployments.base.json](deployments.base.json))
- Indexer and scoring API: https://indexer-production-96a5f2b0.up.railway.app (`/armies`, `/wars`, `/wars/current`, `/stats`)
- Weekend Wars scored so far: 2026-11-27 and 2026-12-04 ([rules](docs/WEEKEND_WAR.md))
- Joining: a wallet that already holds $1 or more of a stock enlists with one transaction. A visitor without it can buy $2 or more on the join page (exact USDC approval, swap through the stock's Aerodrome pool into their own wallet, then enlist). Buying needs a build with `NEXT_PUBLIC_ENABLE_BUY=1` and is not shown to requests from the United States; without the setting the app is holder-only.
- [Buy and enlist](apps/web/components/enlist/EnlistFlow.tsx) uses the [Base Builder Code](apps/web/lib/builder-code.ts) `bc_n8hyrqx0`. Single transactions include the ERC-8021 suffix. For batched calls, the app asks the wallet to include it if supported. The three December 11 team test transactions used the earlier code `tickertribes`.
- A Weekend War matchup link (`/war/match?a=NVDA&b=TSLA`) puts two armies side by side for sharing.
- [Race the Weekend 3D](https://ticker-tribes.vercel.app/race) turns [52 hourly scores from the Dec 4–6 war](https://indexer-production-96a5f2b0.up.railway.app/wars/1796418000/timeline) into NVDA, TSLA and SNDK tracks. We built the racer as a standalone game this season and integrated it here. [Find a public race](https://ticker-tribes.vercel.app/race?match=1) on a random track, invite friends to a private room or try ranked solo. After ten seconds alone in the public queue, you race three labelled CPU rivals. The [global leaderboard](https://ticker-tribes.vercel.app/race?board=1) shows each player's best verified time per track. CPU times, practice times and ghosts stay local. No wallet is needed and races never affect army scores. [Setup and timing](docs/RACING.md)
- [Pass the Wheel](docs/RACING.md#pass-the-wheel) lets a verified NVDAc holder start a Palm Coast relay. A guest opens their link and finishes with the same speed, lane and boost, without connecting a wallet. The fastest pair appears on the NVDA Army page. The relay uses the existing Postgres database with [one additional table](apps/web/lib/db/relay.sql).
- [Stockholder Cups](docs/CUPS.md) let two communities compete around one Base stock, with signed check-ins and a replayable result.
- [Drops](docs/DROPS.md): a host commits a release that opens only when holders of two different stocks each reach a target, counted at one fixed Base block (Aave V4 collateral can count). Holders sign one message; the proof is public, and the host's own page ([`examples/drop-host`](examples/drop-host)) re-checks it before serving anything. Live: https://ticker-tribes.vercel.app/drops

## Layout

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js mini app and API (Farcaster / Base app sign-in, armies, cards, leaderboards) |
| `apps/indexer` | Registry and clock handlers on Base, with Ponder for initial history and [incremental sync](apps/indexer/README.md) for production |
| `packages/shared` | Token list, chain constants and maths shared by the app and the indexer |
| `contracts` | Foundry workspace (`TribeRegistry`, badges) |
| `docs` | Plan and notes |

## What is reused

Built during Stocks Maxxing Season (Nov 5 to Dec 12, 2026), on top of earlier work by the same team. Each import is its own commit that names the source repository and commit:

- `apps/web` and `contracts` start from [WhoCasted](https://github.com/Vasanthdev2004/whocasted) (`36fcd33`): sign-in, Farcaster data, database, streaks, referrals, share cards, badges.
- `apps/indexer` follows the structure of the indexer in our earlier launchpad project (`giwa-launchpad`, `47c6cf4`).
- `apps/web/public/assets` is a subset of the open-source [taste-skill](https://github.com/Leonxlnx/taste-skill) design kit 2.5.1 (MIT, licence in that folder): the CSS and scripts for layout, type, motion and UI fragments. The pages, copy and data are ours.

Everything after those import commits was written during the season.
