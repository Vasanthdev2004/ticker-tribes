# indexer

Ponder indexer for the ten Coinbase tokenized stocks (B20 precompiles) on Base. It stores every `Transfer`, raw balances per account and holder totals per stock, and serves them over a small HTTP API.

```bash
cp .env.example .env.local   # set RPC_URL and START_BLOCK
pnpm dev                     # indexes and serves on http://localhost:42069
pnpm test
```

| Route | Returns |
| --- | --- |
| `GET /tokens` | Holder and transfer totals per stock |
| `GET /accounts/:address` | Raw balances of one account |
| `GET /tokens/:address/holders?limit=50` | Largest raw holders of one stock |

Balances are raw. The app converts them with the token's UI multiplier and a price feed (see `packages/shared`).

The tooling (tsconfig, Ponder env types, vitest config) and the holder-delta pattern come from the indexer in our earlier `giwa-launchpad` project (commit `47c6cf4`).
