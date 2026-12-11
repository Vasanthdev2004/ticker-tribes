# Stockholder Cups

Two communities compete around one Base stock. A supporter signs an opt-in check-in for one team. Every wallet with at least $1 of that stock at the announced, finalized Base block scores one point. All balances are checked at the same block. The Cup uses the existing TribeRegistry and does not need a new deployment.

## Host a Cup

1. Confirm the two hosts, their team names and the stock their participants already hold. Check the intended chain, registry, tribe ID and archived reads on your RPC before announcing the match. For a preview, use a separate database and the preview's HTTPS origin so signatures and rosters stay separate.
2. Apply `apps/web/lib/db/cups.sql` once to the web app's Neon Postgres database. Set `DATABASE_URL`, `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_REGISTRY_ADDRESS`. The optional `CUP_BASE_RPC_URL` accepts an archive-capable Base RPC. The default public endpoint is suitable for a small rehearsal. Never put a private RPC key in a public variable.
3. Set `TICKER_CUPS` to a JSON array. Replace the values in this **example** with the planned event. Future block heights are authoritative. A wall-clock estimate can drift.

```json
[
  {
    "id": "first-nvda-cup",
    "title": "The NVDA Cup",
    "ticker": "NVDA",
    "tribeId": 1,
    "blue": "Blue Team",
    "amber": "Amber Team",
    "opensAtBlock": 67000000,
    "closesAtBlock": 67005000
  }
]
```

4. Open `/cups/first-nvda-cup` to publish and check the rules. The first successful status request pins the rules hash in Postgres. Keep past event configs available so links keep working. Give any changed event a new ID. Use `?team=blue` and `?team=amber` for the two invite links and their preview cards.
5. Run a real check-in with each participant's consent. Only report a real pilot once the participants have actually completed it. After closing, visit the match page to finish scoring when the closing block is finalized. Pending errors are retried on refresh. Save the final link and publicly replay it from the page.

Production database (set up Dec 11, 2026): a Neon Postgres resource named `ticker-tribes-cups`, created through the Vercel Marketplace and connected to the `ticker-tribes` project's Production environment only (it sets `DATABASE_URL`). `cups.sql` has been applied to it. Previews have no database, as step 1 asks.

### Choosing the block heights

Base produced one block every 0.2 seconds when this was measured (Dec 11, 2026, over 5,000 blocks), so:

| Window | Blocks |
| --- | --- |
| 1 hour | 18,000 |
| 24 hours | 432,000 |
| A weekend (51 hours) | 918,000 |

The example above (5,000 blocks) is only about 17 minutes long. Read the current height from a Base explorer and add the blocks you want; both heights must still be in the future when you announce. The result appears once the closing block is finalized, which took about 4,600 blocks (15 minutes) after the close at the time of measuring. The match page shows estimated local times beside each height, from the block rate it measures itself; the heights decide, the times are estimates.

## Eligibility and public evidence

- The check-in window includes the opening block and excludes the closing block. The server verifies the signed team choice, the holding at the recorded admission block and that its latest observed Base head is still inside the window before saving. Check-ins should be submitted before the last block.
- A Cup is capped at 32 wallet addresses. A retry of the same signed entry is safe. The database only accepts one team for a wallet, and closing freezes the stored roster before balances are read. A pending or failed read produces no final result. Zero eligible wallets displays a zero–zero result without a winner.
- The final page and `GET /api/cups/<id>` publish the rules, signed roster, admission block number and hash for each wallet, closing block hash, exact raw holdings, USD-micro values and points. During check-ins and settlement only team counts are public. The browser replay re-reads the closing block and holdings directly from a public Base node and compares the results using the published roster.
- The app collects the signed roster. The replay verifies the points for wallets on that roster. Wallet addresses count as wallets, and their qualifying holdings are measured at the closing block.

To audit the score independently, fetch the JSON, compare the stated block hash to your Base RPC, verify the tribe token and feed, and look up each listed wallet using the registry call below. The second return value is compared against `rules.minUsdMicros`. A Chainlink feed check at the same block is required even for wallets with zero holdings.

```sh
cast call "$REGISTRY" 'holdingOf(address,uint16)(uint256,uint256)' "$WALLET" "$TRIBE_ID" --block "$CLOSING_BLOCK" --rpc-url "$BASE_RPC_URL"
```

The signed message and the ordered list of fields hashed into its rules fingerprint are defined in `apps/web/lib/cups/rules.ts`. For smart accounts, verify the signature at its recorded check-in block after confirming that block hash.
