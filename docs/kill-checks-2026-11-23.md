# Kill checks, Nov 23, 2026

Run with `tools/kill-checks` against Base mainnet (RPC: publicnode), scanning the last 5,000 blocks per token (about 2.8 hours). Read-only; transfers were simulated with `eth_call`.

## Results

| Check | Result |
| --- | --- |
| 1. Small buys at a fair cost | **Not run yet.** Needs a 0x API key for quotes, and a real $5 buy from one of our wallets. |
| 2. Transfers open to normal wallets and contracts | **PASS for all ten stocks** |
| 3. Holders can be indexed | **PASS for all ten stocks** |
| 4. Organizers OK with the idea | Manual, not done yet |
| 5. One-tap buy-and-enlist | Manual, not done yet |

## What we learned

- **Transfer policies are set, not open by default.** Every token has policy `5` on the sender, receiver and executor scopes, not the always-allow policy `0`. The policy registry says a fresh random address and a contract (the USDC contract) are both authorized, so this behaves like a blocklist (for example sanctioned addresses). It could change, so the app should show a clear error if a transfer is ever blocked.
- **Simulated transfers succeed** from a real holder to a fresh wallet, from a holder to a contract, and from a contract holder (DEX pools and others) to a fresh wallet, for all ten tokens.
- **Nothing is paused** on any token.
- **Decimals are 8** for all ten tokens.
- **Multipliers are live.** NVDA, META, AAPL and GOOGL are slightly above 1.0 (for example NVDA at 1.000538, dividends converted to shares), and SNDK is at 8.0 after an 8-for-1 split. Using the raw balance alone would undercount SNDK holdings eightfold, so the app must always apply the multiplier.
- **Transfer logs are standard ERC-20** `Transfer` events (topic `0xddf252ad…`), so the Ponder indexer works as written.
- **Activity is real but small.** Over about 2.8 hours, the tokens had between 47 (MSFT) and 758 (NVDA) transfers, among 19 (MSFT) to 108 (NVDA) accounts each.
- **Price feeds are fresh** (5 to 86 minutes old on a Monday), 8 decimals.
- **RPC:** `mainnet.base.org` refuses `eth_getLogs`. publicnode works. Free plans on 1rpc and dRPC cap the range at 50 and 100 blocks. Use a paid RPC for the production indexer.

## Next

1. Buy $5 of NVDAc and TSLAc from one of our wallets on Aerodrome. Record the price paid against the Chainlink price.
2. Rerun with `ZEROX_API_KEY` for the $1 / $5 / $20 price impact per ticker.
3. Post the question to the organizers (check 4).
