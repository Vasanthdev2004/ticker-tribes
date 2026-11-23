/**
 * Minimal hand-written ABIs covering only the functions and events used by the app.
 * Full ABIs live in contracts/out/ — these are kept small to avoid bundle bloat.
 */

// ─── WhoCastedBadges ─────────────────────────────────────────────────────────

export const WhoCastedBadgesAbi = [
  // claimBadge(uint8 level, uint256 dayId, bytes signature)
  {
    name: "claimBadge",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "level", type: "uint8" },
      { name: "dayId", type: "uint256" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  // minted(address wallet, uint8 level) view
  {
    name: "minted",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "wallet", type: "address" },
      { name: "level", type: "uint8" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  // mintFee() view
  {
    name: "mintFee",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  // event BadgeMinted(address indexed player, uint8 indexed level, uint256 tokenId, uint256 dayId)
  {
    name: "BadgeMinted",
    type: "event",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "level", type: "uint8", indexed: true },
      { name: "tokenId", type: "uint256", indexed: false },
      { name: "dayId", type: "uint256", indexed: false },
    ],
  },
] as const;

// ─── ERC-20 USDC (approve + allowance + transfer) ────────────────────────────

export const Erc20Abi = [
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "transfer",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

// ─── Contract addresses ───────────────────────────────────────────────────────

export const CONTRACT_ADDRESSES = {
  badges: process.env.NEXT_PUBLIC_BADGES_CONTRACT as `0x${string}` | undefined,
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as `0x${string}`,
  usdcSepolia: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as `0x${string}`,
} as const;
