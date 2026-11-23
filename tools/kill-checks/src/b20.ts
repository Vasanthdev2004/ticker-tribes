/**
 * The parts of the B20 interface the kill checks read. Signatures are inferred from the names and 4-byte selectors
 * on docs.base.org/specifications/b20/reference; test/b20.test.ts checks every one against the documented selector.
 */
import { parseAbi } from "viem";

export const b20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function uiMultiplier() view returns (uint256)",
  "function newUIMultiplier() view returns (uint256)",
  "function effectiveAt() view returns (uint256)",
  "function balanceOfUI(address account) view returns (uint256)",
  "function isPaused(uint8 feature) view returns (bool)",
  "function pausedFeatures() view returns (uint8[])",
  "function policyId(bytes32 policyScope) view returns (uint64)",
  "event Transfer(address indexed from, address indexed to, uint256 amount)",
]);

export const policyRegistryAbi = parseAbi([
  "function isAuthorized(uint64 policyId, address account) view returns (bool)",
  "function policyExists(uint64 policyId) view returns (bool)",
]);

export const chainlinkAbi = parseAbi([
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);

/** Selectors as published on docs.base.org (B20 reference: IB20, IB20Asset, IPolicyRegistry). */
export const DOCUMENTED_SELECTORS: Record<string, `0x${string}`> = {
  "uiMultiplier()": "0xa60bf13d",
  "newUIMultiplier()": "0xdc767007",
  "effectiveAt()": "0x97a4064f",
  "balanceOfUI(address)": "0x437a9958",
  "isPaused(uint8)": "0xbc61e733",
  "pausedFeatures()": "0xde9997e3",
  "policyId(bytes32)": "0xdb3de624",
  "isAuthorized(uint64,address)": "0x55a1179e",
  "policyExists(uint64)": "0x330f5637",
};

/** Policy scopes are keccak256 of their names (docs.base.org, B20 constants). */
export const POLICY_SCOPES = {
  TRANSFER_SENDER_POLICY: "0xb81736c875ab819dd97f59f2a6542cfb731ad52b4ae15a6f24df2fb02b0327f5",
  TRANSFER_RECEIVER_POLICY: "0x8a4b3fa2d8b921852bc0089c6ef0958aa6961897be36fd731330fe2cd23f8363",
  TRANSFER_EXECUTOR_POLICY: "0x10be5173aff2a44e748bd9acd8b19fe34689581398a9db7ba2fb671e786ff7d8",
} as const;

export type PolicyScope = keyof typeof POLICY_SCOPES;

/** Policy ID 0 is the built-in always-allow policy and the unset default. */
export const ALWAYS_ALLOW = 0n;
