# @ticker-tribes/shared

Shared by the app, the indexer and the tools.

| File | What it holds |
| --- | --- |
| `src/tokens.ts` | The ten Coinbase stock tokens on Base, their Chainlink feeds, the B20 policy registry |
| `src/amounts.ts` | Raw / UI multiplier conversion for display, dollar value (raw × feed price, no multiplier), the $1 active rule |
| `src/feedAbis.ts` | Minimal ABIs for the B20 UI multiplier and Chainlink feeds |
| `src/pools.ts` | Weekend War price pools (Aerodrome USDC pools per stock) and their ABIs |
| `src/tribeRegistryAbi.ts` | `TribeRegistry` ABI, generated from the Foundry build |

After changing `contracts/src/TribeRegistry.sol`, regenerate the ABI (needs `forge` on PATH):

```bash
pnpm --filter @ticker-tribes/shared gen:abi
```
