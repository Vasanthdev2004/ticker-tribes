# Register the three expansion armies

Anthropic (ANTc), Circle (CRCLc) and Intel (INTCc) have token, Chainlink and Aerodrome configuration. Adding them to the existing Base registry requires a separate transaction from its owner for each missing army. The public directory and the list of registered armies can differ.

## Check before registering

1. Verify the target against [deployments.base.json](../deployments.base.json) and [the deployed registry](https://basescan.org/address/0x3d692261f454e68ed9cff83e0066b7da48a9aabd). Leave the registry address and indexer start block unchanged.
2. Match the addresses in [tokens.ts](../packages/shared/src/tokens.ts) to the [Coinbase stock records](https://api.coinbase.com/v1/tokenized-stocks?page_size=500) and [NAV feeds](https://api.coinbase.com/v1/tokenized-stocks/nav-feeds). Match by token address. The [Base listing guide](https://docs.base.org/build-on-base/integrate-defi/list-tokenized-stocks) explains these feeds.
3. Verify the USDC pools in [pools.ts](../packages/shared/src/pools.ts). From the repo root, run the read-only pool and buy-and-enlist simulations. The second command needs the compiled TribeRegistry artifact from a Foundry build in `contracts/`.

```powershell
pnpm --filter kill-checks pools
```

```powershell
pnpm --filter kill-checks enlist
```

4. Deploy the updated web app and indexer before registration so joining and Weekend War pricing recognize all three tokens. An army added mid-war has no opening price, so its price component starts with the next war. Prefer registering between wars.

## Owner confirmation

Open [Register armies](https://ticker-tribes.vercel.app/deploy/armies) on the live site or use a trusted checkout. The production screen only loads if `NEXT_PUBLIC_REGISTRY_ADDRESS` matches the checked-in deployment. Registration controls appear only to the connected owner on Base.

```powershell
pnpm --filter web dev
```

For local use, open **/deploy/armies** on that development server. The separate `/deploy` page and `tools/deploy` command create a new registry with the original ten armies. Leave both alone for this expansion.

1. Check the displayed registry, owner, token and feed addresses. Connect the current owner wallet and select Base mainnet (8453). Keep private keys in the wallet.
2. Choose **Register** for one missing stock. The page rechecks the registry, token metadata and feed using a single block, then simulates the call. A stale price, mismatched identifier or ticker collision prevents that request.
3. Review `addTribe(bytes8,address,address)` in the wallet. Check the ticker, token and feed against the selected stock and the destination against the existing registry. The call sends zero ETH and requires gas. Reject any unexpected request.
4. Wait for two confirmations and verify the registry-assigned ID on the page. Repeat for each remaining stock. After an interruption check the transaction receipt before retrying, then select **Check again**. Existing registrations, including closed armies, cannot be added twice.

## Verify after registration

Check `/armies` on the indexer after it has processed each `TribeAdded` event. Confirm the actual IDs, tickers, token addresses and open status. Then verify the corresponding army pages and join picker. Never infer an ID from a stock's position in the configuration. A directory vote alone cannot register or reopen an army.

When configuring a new Drop with an expansion stock, set the lane's `tribeId` to its assigned ID. The snapshot verification checks the ID against the token and feed. Existing signed Drops keep their original IDs.
