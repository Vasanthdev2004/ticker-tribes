# Drops

A host commits one release. It opens only when two stockholder groups each bring their own minimum number of wallets that held $1 or more of their stock at one fixed, finalized Base block. Holders join with a signed message; nothing is sent onchain and nothing is bought or sold. The host's own page re-checks the public proof against Base before it serves the release.

Drops reuse the Cups parts: the registry's `holdingOf` read at a pinned block, the stock and price-feed check, signed entries in Postgres, and a public replay.

## What a Drop does and does not show

- Each counted wallet signed for its group and held the minimum of that group's stock at the snapshot block. Anyone can re-check this from the proof and a Base node.
- The snapshot is fixed before any entry is accepted, so buying or moving tokens after the announcement cannot create another eligible wallet.
- Two wallets can belong to one person. Report results as wallets, not people.
- The app collects the roster and could leave an entry out; the host delivers the release and could withhold it. Neither is enforced onchain.

## Run one

1. **Agree it with a real host first.** One release the host can actually deliver, on a page the host controls; two groups willing to share their links; at least the target number of wallets per group that already held the stock. Do not announce a Drop the host cannot fulfil.
2. **Pick the snapshot.** Choose a finalized Base block (a recent one from a block explorer) and copy its number and hash. Check with the pilot wallets that their holdings read as $1 or more at that block.
3. **Apply `apps/web/lib/db/drops.sql`** once to the web app's Postgres database (the Cups database).
4. **Set `TICKER_DROPS`** to a JSON array. The values below are an **example**:

```json
[
  {
    "id": "gpu-lab-drop",
    "title": "The GPU lab Drop",
    "a": { "name": "AI hardware", "ticker": "NVDA", "target": 2 },
    "b": { "name": "Cloud builders", "ticker": "MSFT", "target": 2 },
    "snapshotBlock": 68990000,
    "snapshotHash": "0x…the block's hash…",
    "expiresAtBlock": 69422000,
    "hostName": "Lab Host",
    "hostUrl": "https://release.host.example/",
    "release": "GPU profiling workshop and lab repo",
    "releaseDigest": "0x…sha256 of the committed item or its written terms…"
  }
]
```

   Optional: `hostWallet` and `hostSignature`, the host's signature over the manifest message (`dropManifestMessage` in `apps/web/lib/drops/rules.ts`). The page then says the host signed the commitment. Block heights decide; Base made a block every 0.2 seconds when measured (18,000 an hour, 432,000 a day).
5. **Open `/drops/<id>`.** The first status request pins the rules fingerprint in Postgres. Rules never change: a changed Drop gets a new id. Invite links are `?group=a` and `?group=b`.
6. **Give the host its page.** `examples/drop-host` is a standalone Node server with no Ticker Tribes code in it:

```sh
cd examples/drop-host
DROP_PROOF_URL=https://ticker-tribes.vercel.app/api/drops/<id> \
DROP_RULES_HASH=<the rulesHash shown in the proof JSON, pinned by the host> \
RELEASE_FILE=./release.md BASE_RPC_URL=<the host's Base RPC> node server.mjs
```

   It fetches the proof, re-derives the fingerprint and refuses any rules but the pinned ones, re-reads the snapshot hash, both stocks and every holding through its own RPC, re-checks every signature, and serves `RELEASE_FILE` only when both groups meet their targets. Until then it shows "Locked" with its own counts.

## Counting Aave collateral

Aave V4 on Base takes seven Coinbase stocks as collateral (AAPLc, AMZNc, GOOGLc, METAc, MSFTc, NVDAc, TSLAc; non-US only). Supplied tokens leave the wallet for Aave's Hub, so a wallet-only read would refuse a holder who put their stock to work. Add `"countAave": true` to a Drop and, at the same snapshot block, each wallet counts with its own balance **plus** what it has supplied to Aave's equities lending Spoke (`getUserSuppliedAssets`). No loan is needed.

- The supplied amount is valued at the registry's own rate for that block: the registry's valuation of the Hub's holding of the same token, per raw unit, rounded down. Stocks cannot be borrowed out of the Hub, so it holds every supplied token.
- The rules then name the Spoke, the Hub and each group's reserve id, and these go into the fingerprint (rules version 2). A Drop without `countAave` keeps its version 1 fingerprint.
- Every verifier checks at the snapshot that each reserve's underlying token and hub are the ones named, and re-reads every wallet's position. The proof lists each wallet's two amounts separately (`rawBalance`/`valueUsdMicros` and `aaveRaw`/`aaveValueUsdMicros`).
- Both stocks must be listed on Aave; MSTR, SNDK and SPCX are not. Addresses in `apps/web/lib/drops/aave.ts` were read from Base on Dec 11, 2026 (Hub `0xa4d5…864e`, Spoke `0x1790…7b8d`).
- Checked against Base on Dec 11, 2026: a wallet with $0.00 of NVDAc in the wallet and $4,416.76 supplied on Aave reads as eligible; a wallet with neither reads as zero. This is a read; no entry from an Aave supplier has been accepted yet.

It shows collateral supplied at the snapshot, not that it stays there, and it does not look at the wallet's debt or health.

## Two hosts on one Drop

Add a second host with a release of its own:

```json
"coHost": { "name": "Cloud community", "url": "https://lab.cloud.example/", "release": "Runnable benchmark lab", "releaseDigest": "0x…" }
```

The same check-ins open both releases. The second host and its release go into the rules fingerprint, so both hosts pin the same fingerprint, and each runs its own copy of `examples/drop-host` with its own release file (the second one with `HOST_ROLE=cohost`, so its page shows its own name and release). Each page checks the proof for itself; one host cannot open the other's release. The Drop page shows one tile per host, each with its own Committed, Unlocked and Delivered, where Delivered is that host's own page reporting that it serves the release.

## Proof

`GET /api/drops/<id>` returns the rules, their fingerprint, the host signature if any, the counts and every accepted entry (wallet, group, signature, acceptance time and block, holding at the snapshot). The ordered fields behind the fingerprint are in `dropRulesFields`. The match page's "Replay on Base" runs the same checks in the browser against a public node.

Entry rules, enforced by the server before saving: a valid signature for that wallet and group; the Base head below `expiresAtBlock`; the snapshot block's hash equal to the rules'; a fresh price for the group's stock at the snapshot; the wallet's holding at the snapshot at or above the minimum; one group per wallet; at most 64 wallets. A failed chain read saves nothing.

Tests (`apps/web/lib/drops/drops.test.ts`) run the app's verifier and the host example's verifier on the same proofs: an overflowing first group does not open the release, the last qualifying entry does, and an empty holding, a signature for the other group, a duplicate wallet, a wrong snapshot hash, an unfinalized block and unpinned rules are all refused.

## Rehearsal (Dec 11, 2026)

A team-run rehearsal, not a real host's Drop: `rehearsal-drop-2` (1 NVDAc holder and 1 MSFTc holder, Aave collateral counted, snapshot at Base block 69,019,228; it replaced the wallet-only `rehearsal-drop-1`, which had no entries) on the production site, with `examples/drop-host` deployed as the `drop-host` service of the team's Railway project at https://drop-host-production.up.railway.app/, pinned to that Drop's rules fingerprint and serving `release.example.md`. The `ticker_drops` table is applied to the production database. Report it as a rehearsal; a real pilot needs an outside host and holders who consent.
