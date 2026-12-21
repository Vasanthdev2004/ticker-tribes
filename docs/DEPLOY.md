# Deploy

Order matters: registry, then indexer, then web, then bot. Everything before step 2 is free and read-only.

Secrets (the deploy key, the bot token, API keys) go into your own terminal or your host's settings. Never into a file in this repo, a chat, or a commit.

## 1. Check first (read-only)

```bash
cd contracts && forge build && forge test && cd ..
pnpm --filter kill-checks pools      # the ten price pools
pnpm --filter kill-checks enlist     # buy-and-enlist for all ten armies, simulated on real Base
pnpm --filter deploy registry --from 0xYourDeployWallet   # the deploy itself, simulated
```

The last command prints the address the registry will get, the gas (about 2.6M in 11 transactions, roughly 0.0002 ETH) and the deployer's balance.

## 2. Deploy the registry (you, in your own terminal)

Use a fresh wallet holding about 0.001 ETH on Base. This sends real transactions and cannot be undone.

```bash
# PowerShell
$env:PRIVATE_KEY = "0x..."          # the deploy wallet; this terminal only
$env:OWNER_ADDRESS = "0x..."        # optional: the final owner (a Safe is best)
pnpm --filter deploy registry --broadcast
Remove-Item Env:PRIVATE_KEY
```

Or, without putting a key in a terminal: run the web app locally (`pnpm --filter web dev`), open http://localhost:3000/deploy, connect the deploy wallet (Rabby, MetaMask or Coinbase) and press "Deploy with my wallet". The page runs the same simulation, then asks the wallet to sign the deploy and the ten `addTribe` calls; the connected wallet becomes the owner. Progress is kept in the browser, so it resumes after a rejected signature or a closed tab. It prints the values below and the `deployments.base.json` content to commit. The page is served in development only (or in a build with `NEXT_PUBLIC_DEPLOY_PAGE=1`). After changing `TribeRegistry.sol`: `forge build`, then `pnpm --filter deploy bytecode`.

It simulates again, sends the deploy and ten `addTribe` transactions, checks that the registry has ten armies, and writes `deployments.base.json` (address and block: public, commit it). With `OWNER_ADDRESS` set, that owner must then call `acceptOwnership()` on the registry.

It prints the lines you need below:

```
REGISTRY_ADDRESS=0x...
REGISTRY_START_BLOCK=...
NEXT_PUBLIC_REGISTRY_ADDRESS=0x...
```

Optional, with a Basescan API key: the `forge verify-contract` command it prints publishes the source on Basescan.

## 3. Indexer

Any host that runs a Docker image next to Postgres (Railway, Render, Fly). On Railway: new project, add PostgreSQL, add a service from this GitHub repo with Dockerfile path `apps/indexer/Dockerfile`, then set:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the Postgres connection string (on Railway: `${{Postgres.DATABASE_URL}}`) |
| `DATABASE_SCHEMA` | Original Ponder schema, currently `tribes_1`. Keep this value stable on batch releases. |
| `RPC_URL` | a Base mainnet RPC with your own key (Alchemy, QuickNode, CDP). Archive access is needed only if the indexer falls far behind |
| `REGISTRY_ADDRESS` | from step 2 |
| `REGISTRY_START_BLOCK` | from step 2 |

The production Railway project is `ticker-tribes-indexer`. Its `indexer` service reads `Postgres` privately and serves https://indexer-production-96a5f2b0.up.railway.app. Keep `DATABASE_SCHEMA=tribes_1` as the original Ponder schema. The incremental worker owns `tribes_1_batch_v1`. It needs an HTTPS Base RPC that supports the safe block tag, historical calls and filtered logs. See [how batches work](../apps/indexer/README.md#incremental-sync).

1. **Fresh databases only.** Build the Ponder stage with `docker build --target bootstrap -f apps/indexer/Dockerfile -t tribes-bootstrap .`. Supply the variables above at runtime and let it sync until `/ready` is 200. Use a separate source schema for each registry. Skip this step on the existing Railway database.
2. **Normal releases.** Build the default Dockerfile target from the repo root. Railway uses `railway.json` for the indexer. Mirror the file's watch paths and HTTP health check in service settings. Keep the running deployment active until the new `/ready` succeeds. On first adoption its copied checkpoint can be ahead of the safe head for several minutes.
3. **Verify.** Compare `/armies`, `/stats`, `/wars/current` and the latest timeline with the previous deployment. Check that `/status` advances and compare its timestamp with Base's safe block. The app and indexer keep the same URLs. The indexer must stay awake for clock jobs.
4. **Rollback.** Restore the previous working Railway image if readiness or data comparisons fail. The original Ponder image resumes its own untouched schema and catches up on Base. A previous batch image resumes the batch cursor. Retain both schemas and the same deployment block, registry and clock interval. Never move a cursor manually to bypass an error.

The independent `drop-host` service uses `examples/drop-host` as the upload root. Enable Railway Serverless on this service and use `/status.json` for deployment checks. The first request after idle can take longer while it wakes and verifies the proof. Do not schedule keep-alive requests.

**Before the first Weekend War** the indexer must be running by Friday 21:00 UTC: it takes the war's starting snapshot at the first clock tick after that.

## 4. Web

Vercel project `ticker-tribes` (team "Vasanth T's projects", Hobby), root directory `apps/web`, live at https://ticker-tribes.vercel.app. The build needs no secrets. Deploy from the repo root (the CLI uploads the whole workspace; `.vercelignore` trims it):

```bash
vercel deploy --prod            # from the repo root, linked to the project
printf "https://<indexer>" | vercel env add INDEXER_URL production
```

`NEXT_PUBLIC_*` values are built into the pages, so redeploy after changing one. Set already: `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, `CRON_SECRET`. Environment:

| Variable | Value |
| --- | --- |
| `INDEXER_URL` | the indexer's public URL |
| `NEXT_PUBLIC_REGISTRY_ADDRESS` | from step 2 |
| `NEXT_PUBLIC_APP_URL` | the site's own URL (share images use it) |
| `SESSION_SECRET` | 64 random hex characters |
| `DATABASE_URL` | a Postgres database for the sign-in tables (Neon) |
| `NEYNAR_API_KEY` | a Neynar key |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | a WalletConnect project id (without it the WalletConnect option is not offered; other wallets still work) |

Then check: `/` shows ten armies, `/account?army=NVDA` offers the buy, `/card/<any wallet>` returns an image.

## Farcaster Mini App

The site serves a Mini App manifest at `/.well-known/farcaster.json` and every page has the `fc:miniapp` embed tag, so a link shared in a cast shows a picture and a button that opens the page inside the Farcaster client.

1. In Farcaster, open the manifest tool (https://farcaster.xyz/~/developers/mini-apps/manifest), enter the domain exactly (`ticker-tribes.vercel.app`) and sign. It returns a JSON object with `header`, `payload` and `signature`.
2. Set that JSON as `FARCASTER_ACCOUNT_ASSOCIATION` in Vercel (Production) and redeploy. The value is public once served.
3. Check a page in the embed tool (https://farcaster.xyz/~/developers/mini-apps/embed), then cast a link.

The domain is permanent for the app: a new domain is a new mini app. Base's own mini-app path is retired; the Base App opens the site in its browser, and the app is listed through the Base Dashboard (https://dashboard.base.org).

## Telegram bot (hosting)

The bot is not hosted at the moment: the Railway `bot` service never had a token and was removed on 2026-12-11. To host it, follow section 6 below (a Railway service from `apps/bot/Dockerfile` with a volume at `/data`, `INDEXER_URL`, `APP_URL`, `BOT_STATE_FILE` and `BOT_TOKEN` from @BotFather in the service Variables; one instance only).

## 5. One real buy (you)

Open `/account?army=NVDA`, connect, buy $5 and enlist. Do it once with a Base app or Coinbase smart wallet (one confirmation) and once with MetaMask (three). The site, the indexer's `/activity` and Basescan should all show the enlistment within about ten minutes. Team wallets count as team: do not use them to pad numbers.

## 6. Bot

Create the bot with @BotFather. Deploy `apps/bot/Dockerfile` as a second service with a persistent disk mounted at `/data`, and set `BOT_TOKEN`, `INDEXER_URL`, `APP_URL`, and optionally `REPORT_CHAT_ID`. Run one instance only. To see every message before it posts: `INDEXER_URL=https://<indexer> pnpm --filter bot preview`.

## If something is wrong

- **Wrong feed, or an army must stop taking members:** the owner calls `setTribe(id, feed, open)`.
- **A bug in the registry:** it holds no funds, so deploy a new one, point the indexer (new `DATABASE_SCHEMA`) and the web app at it, and say so publicly.
- **Stale indexer data.** Check the last successful sync on `/metrics` and the error type in Railway logs. The incremental worker retries automatically from the last committed block once its RPC recovers.
