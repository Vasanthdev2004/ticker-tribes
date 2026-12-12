# kill-checks

Day-1 kill checks from [docs/PLAN.md](../../docs/PLAN.md) (section 3), run against Base mainnet. Read-only: it needs no keys and sends no transactions. Transfers are simulated with `eth_call`.

```bash
pnpm --filter kill-checks check                     # all configured stocks, including expansion candidates
TICKERS=NVDA,TSLA pnpm --filter kill-checks check   # a subset
pnpm --filter kill-checks test                      # checks the B20 signatures against the documented selectors
```

| Check | What the script does |
| --- | --- |
| 1. Small buys (partial) | With `ZEROX_API_KEY` set, asks 0x for prices of $1, $5 and $20 of USDC into each stock and compares them with the Chainlink price. PASS at 3% or less, WARN up to 8%, FAIL above. A real $5 buy from your own wallet is still needed. |
| 2. Open transfers | Reads the sender, receiver and executor policy of each token and asks the policy registry whether a fresh address and a contract are allowed. Reads paused features. Simulates a 1-unit transfer from a real holder to a fresh wallet and to a contract, and from a contract holder to a fresh wallet. |
| 3. Indexing | Pulls `Transfer` logs for recent blocks with `eth_getLogs`, and reads `decimals`, `totalSupply`, `uiMultiplier`, `newUIMultiplier` and `effectiveAt`. |

Environment:

| Variable | Default | |
| --- | --- | --- |
| `RPC_URL` | `https://base-rpc.publicnode.com` | `mainnet.base.org` refuses `eth_getLogs` ("request limit reached") |
| `LOOKBACK_BLOCKS` | `20000` | Blocks scanned for transfers (about 11 hours) |
| `LOG_CHUNK` | `1000` | Blocks per `eth_getLogs` call; refused ranges are split |
| `LOG_DELAY_MS` | `300` | Pause between log calls |
| `ZEROX_API_KEY` | none | Turns on the check 1 quotes |
| `TICKERS` | all | Comma-separated subset |

The full result is written to `kill-check-report.json` (ignored by git).
