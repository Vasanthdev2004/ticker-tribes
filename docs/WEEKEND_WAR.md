# Weekend War rules

Published before War #1 (Fri Nov 27, 2026). These rules do not change during a war. Any change is announced before the next war starts and recorded in this file's git history.

## When

Every weekend, from **Friday 21:00 UTC** (NYSE close) to **Monday 00:00 UTC** (end of Sunday). Wall Street is closed; onchain stocks keep trading.

| War | Starts | Ends |
| --- | --- | --- |
| #1 | Fri Nov 27, 21:00 UTC (Sat 02:30 IST) | Mon Nov 30, 00:00 UTC (05:30 IST) |
| #2 | Fri Dec 4, 21:00 UTC (Sat 02:30 IST) | Mon Dec 7, 00:00 UTC (05:30 IST) |

## Score

```
army score = (active holders gained - active holders lost) x 100
           + weekend price move in basis points, capped at +-20%, / 10
```

- **One holder = 100 points. A 1% price move = 10 points.** People count most: a 10% price move is worth one holder.
- **Active holder:** a wallet enlisted in the army that holds at least $1 of its stock (raw token balance × Chainlink price of one token, at a price no older than 4 days). The same rule as the army pages.
- **Gained / lost:** we compare who is an active holder of each army at the war start with who is one now. A new buyer is gained. A seller who drops below $1 is lost. A defector is lost by the old army and gained by the new one.
- **Price move:** Chainlink stock feeds do not move on weekends, so the move comes from each stock's deepest Aerodrome USDC pool (`packages/shared/src/pools.ts`). It is the 30-minute time-weighted average price at the start against the same average now. One trade at the boundary cannot swing it. If a pool cannot be read, that army's price term is 0.
- **Ranking:** score, then holders gained, then the lower army id.

## How it is computed

The indexer (`apps/indexer/src/clock.ts`) works from onchain data only:

1. **Baseline** at the first clock tick after Friday 21:00 UTC (ticks are about 10 minutes apart). It records every active holder and each army's 30-minute average pool price.
2. **Live score** every hour during the war.
3. **Final score** at the first tick after Monday 00:00 UTC. The army ranked 1 wins.

The exact times used are stored with each war (`baselineAt`, `scoredAt`). Every enlistment, sale and defection behind a score is an onchain event you can check on Basescan. Results: `GET /wars/:id` on the indexer API, and the war page in the app.

## Fair play

- No scripted wallets, self-recruiting or wash trading by the team or anyone else. Sybil activity is excluded from the results, and the war report lists any exclusions.
- Sponsored drops are reported separately from organic activity.
