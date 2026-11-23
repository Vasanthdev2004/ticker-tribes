# Contracts

Solidity contracts for Ticker Tribes on Base, built with [Foundry](https://getfoundry.sh/).

| Contract | What it does |
| --- | --- |
| `src/TribeRegistry.sol` | Armies. `enlist(tribeId, referrer)` checks that the caller holds at least $1 of the army's stock (raw balance × Chainlink price of one raw token; the B20 UI multiplier is not applied) and records the army; joining another army is a public `Defected` event; `leave()` exits. Holds no funds. |
| `src/WhoCastedBadges.sol` | ERC-721 streak badges imported from WhoCasted. Upgradeable and charges an optional USDC mint fee; to be simplified into army/war badges before use. |

## TribeRegistry

- **No custody.** The registry never holds or moves tokens. It only reads balances and prices.
- **Enlisted is not active.** A member can sell after enlisting. `isActive(account)` re-checks the holding live, and the app decides who is active from daily snapshots, so buying, enlisting and selling in one transaction gains nothing lasting.
- **Referrers.** Recorded on a wallet's first enlistment only, and only if the referrer has enlisted before. Self-referral is ignored. Recruit credit itself is decided off-chain (after 24 hours active).
- **Prices.** A feed answer must be positive and at most `maxPriceAge` old (default 4 days, because stock feeds do not move on weekends and holidays, and freeze during corporate actions).
- **Owner powers.** Add an army, change its feed, open or close it to new members, set the minimum value ($0.000001 to $1,000) and the maximum price age (1 hour to 30 days). Ownership transfer is two-step. The owner cannot change anyone's membership or touch funds.
- **Smart wallets.** A Base app / Coinbase smart wallet can batch the swap and `enlist` into one confirmation.

Events for the indexer: `TribeAdded`, `TribeUpdated`, `Enlisted`, `Defected`, `Left`, `MinUsdUpdated`, `MaxPriceAgeUpdated`.

## Build and test

```bash
forge build
forge test                                   # unit, fuzz and invariant tests
forge test --match-contract TribeRegistry -vv
```

Libraries are git submodules (`forge-std` v1.9.7, OpenZeppelin v5.1.0). After cloning: `git submodule update --init --recursive`.

## Checking against Base mainnet

Foundry's local EVM cannot run Base's B20 precompiles (forge 1.8.3, Nov 2026), so the mainnet fork test only skips with a message:

```bash
BASE_RPC_URL=https://base-rpc.publicnode.com forge test --match-contract Fork -vv
```

`script/RegistryProbe.sol` checks the registry inside a real Base node instead, with `eth_call` of its creation code. Nothing is deployed or sent. It deploys a registry inside the call, adds one army and returns `(tokenDecimals, feedDecimals, rawBalance, valueUsdMicros, wouldPass)` for a holder:

```bash
R=https://base-rpc.publicnode.com
BC=$(forge inspect RegistryProbe bytecode)
ARGS=$(cast abi-encode "f(address,address,address)" <token> <feed> <holder>)
cast abi-decode "f()(uint8,uint8,uint256,uint256,bool)" $(cast call --rpc-url $R --create "${BC}${ARGS:2}")
```

An earlier version multiplied by the UI multiplier and overvalued SNDKc holders 8 times after its 8-for-1 split. A simulated buy on 2026-11-23 showed the feed prices one raw token ($663.76 against $83.03 a wallet share), and the formula was corrected before any deploy.

## Deploy

Forge's script runner cannot deploy the registry: it simulates on a local EVM first, and that EVM cannot run the B20 stock tokens `addTribe` reads. Use the deploy tool, which simulates against a real Base node and then sends:

```bash
forge build
pnpm --filter deploy registry --from 0xYourDeployWallet        # dry run, read-only
PRIVATE_KEY=0x... pnpm --filter deploy registry --broadcast    # deploy; see docs/DEPLOY.md
```

It adds the ten armies (addresses from `packages/shared/src/tokens.ts`) and, with `OWNER_ADDRESS`, starts the two-step ownership transfer; that owner then calls `acceptOwnership()`.

`script/Deploy.s.sol` deploys the imported badges contract.
