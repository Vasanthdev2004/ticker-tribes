# WhoCasted? — Smart Contracts

Solidity contracts for the **WhoCasted?** daily social guessing game on Base.
Built with [Foundry](https://book.getfoundry.sh/).

## Contracts

| Contract | Description |
|---|---|
| `src/WhoCastedPot.sol` | UUPS-upgradeable daily USDC prize pot. Players enter, backend signer commits Merkle roots, winners claim trustlessly. |
| `src/WhoCastedBadges.sol` | ERC-721 streak badge NFTs. Backend-signed eligibility proofs, optional USDC mint fee. |

## Prerequisites

- [Foundry](https://getfoundry.sh/) — `forge`, `cast`, `anvil`
- USDC on Base Sepolia: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`
- USDC on Base mainnet: `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`

## Build

```bash
forge build
```

## Test

```bash
# Verbose output
forge test -vv

# Single file
forge test --match-path test/WhoCastedPot.t.sol -vv
forge test --match-path test/WhoCastedBadges.t.sol -vv
```

## Coverage

```bash
forge coverage --report summary
```

Current coverage (src/ contracts only):

| Contract | Lines | Statements | Functions |
|---|---|---|---|
| WhoCastedPot.sol | 98.15% | 94.83% | 100% |
| WhoCastedBadges.sol | 97.78% | 94.64% | 100% |

## Deploy to Base Sepolia

Set environment variables:

```bash
export PRIVATE_KEY=0x...          # Deployer private key
export BACKEND_SIGNER=0x...       # Backend hot wallet address
export OWNER_ADDRESS=0x...        # Owner (use a Safe multisig on mainnet)
export BASESCAN_API_KEY=...        # For contract verification
```

Run the deploy script:

```bash
forge script script/Deploy.s.sol \
  --rpc-url base_sepolia \
  --broadcast \
  --verify \
  -vvvv
```

## Deploy to Base Mainnet

> **WARNING:** Before deploying to mainnet, `OWNER_ADDRESS` MUST be a
> 3-of-5 Safe multisig as specified in the PRD §11 security model.
> Using an EOA as the owner on mainnet defeats the upgrade security model
> and puts all user funds at risk from a single compromised key.

```bash
forge script script/Deploy.s.sol \
  --rpc-url base \
  --broadcast \
  --verify \
  -vvvv
```

## Architecture

### WhoCastedPot.sol (UUPS upgradeable)

- Players call `enterRound(dayId)` — pulls `entryPrice` USDC via `transferFrom`.
- After the game day closes, the backend signer calls `distributePot(dayId, merkleRoot)` committing the winner allocation (one-shot, irreversible).
- Winners call `claimWinnings(dayId, amount, proof)` with their Merkle proof.
- The 5% house cut stays in the contract until the owner calls `withdrawHouse`.

**ERC-8021 Builder Code:** WhoCasted? appends a Builder Code data suffix to
`enterRound` calldata client-side for onchain attribution. The contract ignores
trailing calldata (Solidity discards bytes beyond ABI-decoded params) — no
on-chain parsing required.

### WhoCastedBadges.sol (ERC-721)

- Badge levels: 1=Bronze (3-day streak), 2=Silver (7-day), 3=Gold (30-day), 4=Perfect (10/10).
- Each wallet can hold one badge per level.
- Eligibility is proven via ECDSA signature from `backendSigner`.
- Optional `mintFee` (default 0.5 USDC) goes directly to the owner.

### Security model

| Layer | Implementation |
|---|---|
| Ownership | `Ownable2Step` — two-step transfer prevents fat-finger handoffs |
| Upgrades | UUPS — only owner can authorise; production should add 48h timelock |
| Reentrancy | `ReentrancyGuard` on all state-changing external functions |
| Emergency | `Pausable` — owner can halt `enterRound` and `claimWinnings` |
| Backend key | Separate hot wallet (`backendSigner`) — not the owner |
| Daily cap | Default 5,000 USDC/day — prevents unchecked TVL before audit |
| USDC transfers | `SafeERC20` — handles non-standard ERC-20 return values |

## Gas snapshots

```bash
forge snapshot
```

## Format

```bash
forge fmt
```
