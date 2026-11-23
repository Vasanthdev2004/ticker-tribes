# ⚔️ Ticker Tribes (working name)

**Pick your stock. Join its army. Prove it onchain.**

Ticker Tribes turns tokenized stocks on Base into sports teams. NVDA Army vs TSLA Army vs MSTR Army. You join an army by holding at least $1 of that Coinbase tokenized stock (NVDAc, TSLAc and others) in your own wallet. Armies fight on live leaderboards, recruit friends, and battle every weekend, when Wall Street is closed but onchain stocks keep trading.

> Built for Base **Stocks Maxxing Season**. Track: **Meme and Community Economies**.
> Deadline: **Dec 5, 2026, 23:59 UTC** (= Dec 6, 05:29 IST). Our target: submit by Dec 5 evening IST.

*Status: plan. Items marked **VERIFY** are not confirmed yet. Replaces the StockDrop plan (see `STOCKDROP.md`); StockDrop red packets live on as a recruiting feature (section 5.4).*

---

## 1. Why this idea

### What a judge is looking for
1. **Users spending their own money.** Traction from paid-for giveaways looks bought. Strangers buying a stock because of your product does not.
2. **Something only onchain stocks can do.** Many entries (agents, lending, baskets) would work the same with any token.
3. **Numbers anyone can check.** One public page, every number traceable to Basescan.
4. **Culture fit.** The track brief is "organize memes and communities around tokenized equities." This is that, literally.
5. **Daily content.** Build-in-public is easy when the product makes news every day.

### How Ticker Tribes scores

| Scoring (as reported; **VERIFY** weights on the Quest Page) | How Ticker Tribes scores |
|---|---|
| Traction | Every recruit is a real buy of a stock token by a new holder, with their own money. Unique holders per army, straight from the chain. |
| Product | New behaviour: identity and tribes built on stock ownership. Uses B20-only features: 24/7 weekend trading, the UI multiplier, Chainlink feeds. |
| Build in public | The daily war report is the post: "TSLA Army +23 holders, NVDA lost the lead." |

### The field (as of Nov 23)
- Public entries are mostly agents (StockPilot, maxxagent, Leash, base-stocks-agent, Research-to-Treasury), finance tools (bell, Levra, Vespera, Accasa) and dev tools (base-stocks). The only community entry found is Stockpot (savings circle). The Meme track looks thin.
- Closest live product: **Gifted Stock** (giftedstock.com). It does gift boxes, mystery boxes and claim links for Coinbase stocks on Base (about 1,200 wallets on Base). It is a gifting shop, not a community. We do not compete on gifting; we compete on identity and tribes.
- Several entries are testnet or paper portfolios. Testnet entries are allowed and "will not be judged less favorably", so being on mainnet is not enough. Real holders is our edge.

---

## 2. What we know about the tokens (from docs.base.org, Nov 23)

- **Transfers are permissionless.** "Holding and trading on the secondary market is permissionless. KYC only happens during mint and redeem." Onchain policies can block specific addresses (for example sanctioned ones). Policies are allow-all unless set. Whether NVDAc and the others have any policy set: **VERIFY** onchain.
- **Balances are raw and never change on corporate actions.** Splits and dividends update a UI multiplier. Display value = `raw * multiplier / 1e18` (`balanceOfUI`, `toUIAmount`, `fromUIAmount`). We store raw amounts and convert only for display and dollar values.
- **Tokens are native precompiles** at `0xb200...` addresses, with no bytecode. A plain local Foundry fork may not run them. Use the `lopeselio/base-stocks` Foundry fork helper, or test on mainnet with tiny amounts. **VERIFY.**
- **Ten tickers:** NVDA, META, AAPL, GOOGL, AMZN, MSFT, MSTR, SNDK, SPCX, TSLA. Copy addresses only from base.org/stocks, and check them on Basescan.
- **Chainlink feeds** exist per ticker on Base. They are total-return and freeze during corporate actions. The DEX price does not feed the oracle.
- **Trading is 24/7 onchain** (Aerodrome and others). The NYSE is closed on weekends; these tokens are not. This is what makes the Weekend War possible.
- **Non-US only.** Offered under Regulation S. The competition FAQ also says "projects that enable trading for US users are not eligible."

---

## 3. Day-1 kill checks (do these before writing product code)

If check 1, 2 or 3 fails, stop and switch to the fallback in section 13.

| # | Check | How | Pass means |
|---|---|---|---|
| 1 | Can people like us buy small amounts? | From an India-based wallet, swap $1, $5 and $20 of USDC into NVDAc, TSLAc and MSTRc on Aerodrome and through the 0x API. | Swaps succeed. Price impact and fees on a $1 buy are acceptable (record them per ticker). |
| 2 | Are transfers open? | Send $1 of NVDAc to a fresh never-used wallet and to a test contract. Read each token's policy IDs onchain. | Both transfers succeed. No receiver or sender policy blocks normal wallets. |
| 3 | Can we index holders? | Pull `Transfer` logs for the 10 precompile addresses with `eth_getLogs` from a normal RPC, and read `balanceOf` / `uiMultiplier` from a contract call. | Logs and reads work, so the indexer and the registry contract are possible. |
| 4 | Is the angle acceptable to the organizers? | Ask in the Meme track partner groups and tag Base Build: "We're building stock armies: you join by holding $1+ of a tokenized stock, non-US only, no custody. Sponsored weekend drops for the winning army. Any concerns?" | No objection, or clear guidance. Ask in writing whether sponsored drops are fine for traction. |
| 5 | Does one-tap buy-and-join work? | With a Base app / Coinbase smart wallet, send swap + enlist as one batched call (`wallet_sendCalls`). Check paymaster support (CDP paymaster first). | One confirmation, gas sponsored. If not, fall back to two steps. |

---

## 4. How it works

### Joining an army
1. Open the mini app (Farcaster or Base app) or the web page. Sign in with Farcaster or the Base app.
2. Confirm: "I am not a US person and tokenized stocks are allowed where I live."
3. Pick an army. If you already hold $1+ of that stock, tap **Enlist**. If not, tap **Buy $5 and enlist**: USDC is swapped to the stock, which lands in your own wallet, and you enlist in the same flow.
4. Get your **Shareholder Card**: "NVDA Army · Soldier #142 · Enlisted Nov 27 · 🔥 6-day hold streak." Share it to Farcaster, X or Telegram with your recruit link.

### Staying in the army
- You are **active** while your wallet holds $1 or more of the army's stock at the daily snapshot. Value = raw token balance × Chainlink price. The feed prices one raw token, so the UI multiplier is not applied (corrected 2026-11-23 after a simulated SNDK buy).
- Every daily snapshot you hold adds a day to your **hold streak**. Sell below $1 and you drop to inactive and lose the streak.
- One army per wallet at a time. You can switch, and the switch is public: "@x defected from TSLA to NVDA." Defections are content.

### Recruiting
- Your recruit link credits you when someone enlists through it. Top recruiters become the army's **Generals** (shown on the army page and the card).
- Credit counts only after the recruit has stayed active for 24 hours, so buy-then-sell does not count.

### Weekend War (every weekend)
- Runs from Friday NYSE close (Fri 21:00 UTC) to Sunday 23:59 UTC, when only onchain markets are open.
- **Army score = new active holders over the weekend + (onchain weekend price move of the stock, in %) × a weight.** Holders count most so it stays about people, not price. Published rules: one net holder = 100 points, 1% of weekend price move (30-minute TWAP from the stock's Aerodrome USDC pool, capped at ±20%) = 10 points. See `docs/WEEKEND_WAR.md`.
- The winning army gets a badge on every member's card and, when a partner sponsors it, a drop to its active members.
- Sunday night "war report" post with the results and the onchain links.

### Public pages
- **Army page:** active holders, new today, total held, hold-streak leaders, Generals, recent enlists with Basescan links.
- **Stats page:** totals across armies, unique holders, buys made through the app, the recruit rate, all linked to onchain events.

---

## 5. What we build (v1 scope)

### 5.0 What we reuse (repo: `ticker-tribes`)

Each import is one commit that names its source repo and commit. Everything after those commits is new work this season. The submission form must say the same.

| Part | Source | Reused | Status Nov 23 |
|---|---|---|---|
| `apps/web` | WhoCasted (`36fcd33`) | SIWE sign-in, Farcaster via Neynar, Postgres/Drizzle, users table with streaks and referrals, referral capture, share text and the scorecard image route, notifications cron, leaderboard, badge UI | Imported. Game, pot, x402 payments, Merkle winnings and EAS removed. Renamed to Ticker Tribes. Typecheck and 22 tests pass |
| `contracts` | WhoCasted (`36fcd33`) | Foundry setup, `WhoCastedBadges` (to become army/war badges) | Imported, pot contract removed. Badges still charge a USDC mint fee and are upgradeable: simplify before use. Foundry not installed on this machine yet |
| `apps/indexer` | giwa-launchpad (`47c6cf4`) | Ponder tooling, holder-delta pattern | New Ponder indexer for the 10 stock tokens: transfers, raw balances, holder totals, small API. 5 tests pass |
| `packages/shared` | New | Token list (addresses to verify), raw/UI multiplier maths, dollar value, $1 active rule | 11 tests pass |
| Telegram bot, sybil checks | alchemy-onchain-radar | Telegram alert code, wallet-age and nonce checks, Aerodrome price streams | Not imported yet (Day 3+) |
| Share tools | kitty | WhatsApp/Telegram links, QR, save-as-image card | Not imported yet |
| StockDrop packets (stretch) | kitty, dots-pay | Escrow with permit and fuzz/invariant tests; claim-abuse checks, rate limits | Only if v1 is done by Nov 30 |

Still to build new: `TribeRegistry`, buy-and-enlist (swap routing plus a batched call), army and Weekend War scoring, army tables and the first migration, Shareholder Cards (from the scorecard route), army pages and the stats page.

### 5.1 Contract: `TribeRegistry` (Solidity, Foundry)
- `enlist(ticker, referrer)`: checks the caller's balance of the allowlisted stock is at least $1 (raw × multiplier × Chainlink price). Records the army and emits `Enlisted(user, ticker, referrer, rawBalance)`.
- Switching army emits `Defected(user, fromTicker, toTicker)`.
- Allowlist of the 10 official token addresses plus their Chainlink feeds. The owner can only edit the allowlist and the minimum dollar value. No funds are ever held. No upgrade.
- Tests: the dollar-value maths (including multiplier changes and stale feeds), allowlist, switching, events. Fork tests against the real precompiles if kill check 3 allows.

### 5.2 Backend
- Farcaster / Base app sign-in. One Farcaster ID maps to one wallet for leaderboard credit.
- Indexer: `Enlisted` / `Defected` events plus `Transfer` logs for the 10 tokens, and daily balance snapshots for active status and streaks.
- Score engine: army leaderboards, Generals, Weekend War scores.
- Swap routing for buy-and-join (0x API or Aerodrome router). Show the price impact before the user confirms.
- US geo-block, rate limits, bot checks (Farcaster account age, one FID per wallet).
- A Telegram bot that posts the daily war report and lets a group "adopt" an army.

### 5.3 Frontend (Farcaster mini app + normal web page)
- Pick an army, buy-and-enlist flow, Shareholder Card, army page, leaderboard, stats page, Weekend War page.
- Share cards for Farcaster, X and Telegram (dynamic image per member).
- Built on the WhoCasted shell (see 5.0).

### 5.4 Stretch: StockDrop recruit packets (only if v1 is done by Nov 30)
- An army member drops a red packet of their army's stock in a group chat; grabbers who stay 24 hours count as recruits.
- Uses the `PacketEscrow` design from `STOCKDROP.md` with its limits ($50 cap, 24-hour expiry). Cut it without regret if time is short.

### Not in v1
- Our own token. Pooled funds or vaults. Trading features beyond buy-and-join. Prediction markets. An agent API.

---

## 6. Rules for us (non-negotiable)

1. **No fake activity.** No scripted wallets, no self-recruiting, no team members buying across many wallets. The rules void entries that manipulate "engagement or traction metrics."
2. **No custody.** Users' stock goes straight to their own wallet. The registry never holds funds.
3. **Disclose every sponsored drop.** Who paid, how much, who received it. The stats page shows organic buys and sponsored drops separately.
4. **US blocked.** Geo-block plus the eligibility tick box before every buy and enlist.
5. **Official token addresses only.** Hard-coded allowlist, checked against base.org/stocks and Basescan.
6. **Honest wording.** Never say "free money," never promise returns, never tell people which stock to buy. Armies are communities, not advice. The stock price can go down.
7. **No secrets in the repo.** Keys live in a secret manager.

---

## 7. 13-day schedule

Today is Monday Nov 23. US Thanksgiving is Thu Nov 26. Black Friday is Nov 27. Submission closes Sat Dec 5, 23:59 UTC.

| Day | Date | What happens |
|---|---|---|
| 1 | Mon Nov 23 | Kill checks (section 3). Day 1 post on X. Public repo. Apply through the official form if not done. Start the list of 30 communities (section 8). |
| 2 | Tue Nov 24 | `TribeRegistry` with tests. Indexer on mainnet logs. Army picker and enlist screen. |
| 3 | Wed Nov 25 | Buy-and-enlist flow, Shareholder Cards, army page. Internal test on mainnet with $1 buys among the three of us. |
| 4 | Thu Nov 26 | **Soft launch** to friends. Fix what breaks. Thanksgiving post: "pick your side before Black Friday." |
| 5 | Fri Nov 27 | **Public launch: Black Friday.** "Pick your stock. Join its army." Recruit links live. |
| 6–7 | Sat Nov 28–Sun Nov 29 | **Weekend War #1.** Live score posts Saturday and Sunday. War report Sunday night. Stats page public. |
| 8–10 | Mon Nov 30–Wed Dec 2 | Community wave: Twigpine, openlaunch, college groups, Farcaster channels, Telegram groups adopting armies. Pitch partners to sponsor an army or War #2. Stretch: StockDrop recruit packets. Fix the top complaints only. |
| 11 | Thu Dec 3 | Feature freeze. Record demo footage from real usage. |
| 12 | Fri Dec 4 | Edit the demo. Weekend War #2 starts at NYSE close (21:00 UTC). |
| 13 | Sat Dec 5 | **Submit by evening IST:** X post with the demo video tagging @buildonbase, then the official form with the post link and track. Include live War #2 numbers. |

Roles:
- **A (contracts and data):** `TribeRegistry`, tests, deploy, indexer and score engine, security review of our own code.
- **B (backend):** sign-in, swap routing, paymaster, Telegram bot, bot checks.
- **C (frontend and growth):** mini app, cards, daily posts and war reports, community outreach, demo video.

---

## 8. Getting real users

Goals by Dec 5 (goals, not promises): **400 unique enlisted holders, 250 of them bought through the app, 5 armies with 25+ active members, 30% of soldiers recruit at least one person.**

1. **Our own communities first.** Twigpine and openlaunch holders, college groups, Indian web3 Telegram and WhatsApp groups. List 30 groups today with the name of the person who will post in each.
2. **Groups adopt an army.** A Telegram group picks a ticker and the bot posts its army's rank daily. Rivalry between groups is the growth engine.
3. **Partner-sponsored armies and wars.** Ask the Meme track partners (Stonks Exchange, o1 Exchange, Feel.cash, Bankr, Hydropump, BaseStonk) to sponsor an army or a Weekend War drop for their community. Ask Bankr about "buy and enlist" from its bot.
4. **Other builders.** Any Stocks Maxxing team can embed an army badge or leaderboard. Offer to set it up for them.
5. **Farcaster.** Shareholder Cards and war reports are native casts. Post in the Base and stock channels daily.

Bot defence: credit by unique Farcaster ID, account-age checks, recruits count only after 24 hours active, rate limits. The stats page leads with **unique people**, not transactions.

---

## 9. Build-in-public plan

- One dated post every day from today, each tagging @buildonbase with #StocksMaxxing, all in one thread.
- Mix: build progress, the daily war report, Shareholder Cards from real users, defections, and things that broke.
- The $6,000 build-in-public award is decided by community vote, so ask our communities to vote.

**Day 1 post:**
> Day 1 of #StocksMaxxing ⚔️
> Building Ticker Tribes: stocks as sports teams on Base.
> Hold $1 of NVDA, you're in NVDA Army. Proven onchain.
> Armies fight every weekend, when Wall Street is closed and onchain stocks aren't.
> Launching Black Friday. @buildonbase

---

## 10. Demo video (90 seconds, real footage only)

1. Hook (10s): "Wall Street is closed. The war isn't." The live Weekend War leaderboard.
2. Join (25s): a phone picks TSLA Army, taps Buy $5 and enlist, and gets a Shareholder Card.
3. Proof (20s): the army page, enlist events and the wallet holding TSLAc on Basescan.
4. Loop (15s): the card shared in a Telegram group, and a friend joining through the recruit link.
5. Numbers (15s): the stats page with real unique holders and buys.
6. Close (5s): "Stocks you can rally behind. Built on Base."

---

## 11. Metrics we report

- Unique enlisted holders (by Farcaster ID and by wallet), active holders right now.
- Buys made through the app: count and dollar volume, each with a transaction link.
- Recruit rate: share of soldiers who brought at least one active recruit.
- Hold-streak distribution (how many held 3, 7, 10+ days).
- Weekend War results, with sponsored drops listed separately from organic activity.

---

## 12. Risks

| Risk | What we do |
|---|---|
| Small buys are too costly (low liquidity, price impact). | Kill check 1. Launch with the most liquid tickers only and show the cost before confirming. |
| Users in India lack USDC on Base. | Accept ETH too. Point to onramps in the app. Users who already hold a stock can enlist with no buy. |
| Buying is harder than grabbing something free. | A $1 minimum and a one-tap flow. StockDrop recruit packets as the stretch entry point. |
| Sybils: one person, many $1 wallets. | Credit by Farcaster ID, account-age checks, recruits count after 24 hours. Report unique people. |
| Buy-and-sell gaming of the leaderboard. | Active status from daily snapshots, credit after 24 hours, streaks reward holding. |
| Looks like financial promotion or advice. | No advice, no return promises, communities not recommendations. Non-US only. Ask the organizers (kill check 4). This is not legal advice. |
| Precompiles break Foundry tests or indexing. | Kill check 3. Use the base-stocks fork helper or mainnet tests with tiny amounts. |
| Chainlink feed frozen during a corporate action. | Use the last good price with a staleness flag. Skip that ticker's price term in the war score while frozen. |
| Someone copies the idea. | Speed. Live by Nov 27, post daily, own the "stock armies" name. |

---

## 13. Fallback

- If kill check 1 fails (we can't buy small amounts cheaply), build **StockDrop** from `STOCKDROP.md` instead, since its grabbers don't need to buy.
- If check 2 or 3 fails (transfers or indexing blocked), build **Opening Bell**, the nightly gap-call game, because its players never hold the stock tokens.

---

## 14. Submission checklist

- [ ] Applied through the official form on base.org/stocksmaxxing
- [ ] Live on Base mainnet with a public stats page
- [ ] Public X post with the demo video, tagging @buildonbase
- [ ] Submission form filled with the X post link and track (Meme and Community Economies)
- [ ] Form states which parts were built this season and which reuse earlier work (WhoCasted shell, giwa-launchpad indexer tooling, any radar/kitty modules; see 5.0)
- [ ] Sponsored drops disclosed on the stats page and in the form
- [ ] Team of five or fewer listed; all members 18 or older
- [ ] A wallet ready for a USDC prize, and ID documents ready for winner verification (identity, residence, sanctions screening, W-8)
