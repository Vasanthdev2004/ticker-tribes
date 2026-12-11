import { BASE_CHAIN_ID, MIN_ACTIVE_USD_MICROS, tokenByTicker } from "@ticker-tribes/shared";
import { isAddress, keccak256, stringToHex, type Address, type Hex } from "viem";

export const CUP_VERSION = 1;
export const CUP_CAPACITY = 32;
export const CUP_MINIMUM = Number(MIN_ACTIVE_USD_MICROS);
export const CUP_CHAIN_ID = BASE_CHAIN_ID;
export const CUP_ID = /^[a-z0-9-]{1,48}$/;
export const CUP_EXPLORER = "https://basescan.org";

export type CupSide = "blue" | "amber";
export const CUP_SIDES = ["blue", "amber"] as const;
export type Counts = Record<CupSide, number>;

export interface CupRules {
  version: typeof CUP_VERSION;
  id: string;
  title: string;
  origin: string;
  chainId: typeof CUP_CHAIN_ID;
  ticker: string;
  symbol: string;
  registry: Address;
  tribeId: number;
  token: Address;
  feed: Address;
  opensAtBlock: number;
  closesAtBlock: number;
  minUsdMicros: number;
  capacity: number;
  teams: Record<CupSide, string>;
}

export interface CupEntry {
  wallet: Address;
  side: CupSide;
  signature: Hex;
  admittedAtBlock: number;
  admittedAtHash: Hex;
}

export interface CupPoint extends CupEntry {
  rawBalance: string;
  valueUsdMicros: string;
  point: 0 | 1;
}

export interface CupResult {
  rulesHash: Hex;
  blockHash: Hex;
  blockTimestamp: number;
  counts: Counts;
  points: CupPoint[];
}

export interface CupState {
  phase: "scheduled" | "open" | "settling" | "final";
  checkedIn: Counts;
  head?: number;
  /** Unix seconds of the head block, and the seconds one Base block took over the last few thousand: for time estimates. */
  headAt?: number;
  secondsPerBlock?: number;
  result?: CupResult;
}

export function parseCupRules(input: unknown, origin: string, registry: string): CupRules {
  if (!input || typeof input !== "object") throw new Error("A Cup must be an object");
  const cup = input as Record<string, unknown>;
  const url = new URL(origin);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const stock = typeof cup.ticker === "string" ? tokenByTicker(cup.ticker) : undefined;

  const label = (value: unknown, max: number): value is string =>
    typeof value === "string" && value.trim() === value && !!value && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
  const height = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;

  if (
    !isAddress(registry, { strict: false }) || (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.origin !== origin || typeof cup.id !== "string" || !CUP_ID.test(cup.id) || !stock ||
    !label(cup.title, 60) || !label(cup.blue, 28) || !label(cup.amber, 28) || cup.blue.toLowerCase() === cup.amber.toLowerCase() ||
    !height(cup.tribeId) || cup.tribeId > 65535 || !height(cup.opensAtBlock) || !height(cup.closesAtBlock) ||
    cup.opensAtBlock >= cup.closesAtBlock
  ) throw new Error("Invalid Cup configuration");

  return {
    version: CUP_VERSION, id: cup.id, title: cup.title, origin, chainId: CUP_CHAIN_ID,
    ticker: stock.ticker, symbol: stock.symbol, registry: registry.toLowerCase() as Address,
    tribeId: cup.tribeId, token: stock.address, feed: stock.chainlinkFeed,
    opensAtBlock: cup.opensAtBlock, closesAtBlock: cup.closesAtBlock, minUsdMicros: CUP_MINIMUM,
    capacity: CUP_CAPACITY, teams: { blue: cup.blue, amber: cup.amber },
  };
}

export function cupRulesHash(rules: CupRules): Hex {
  // Explicit field order survives JSONB reordering and gives outside verifiers a stable encoding.
  return keccak256(stringToHex(JSON.stringify([
    rules.version, rules.id, rules.title, rules.origin, rules.chainId, rules.ticker, rules.symbol, rules.registry,
    rules.tribeId, rules.token, rules.feed, rules.opensAtBlock, rules.closesAtBlock, rules.minUsdMicros,
    rules.capacity, rules.teams.blue, rules.teams.amber,
  ])));
}

export function checkInMessage(rules: CupRules, wallet: Address, side: CupSide) {
  return [
    "Ticker Tribes Cup check-in",
    "I choose this team and consent to publish my wallet, team and signature with the Cup result.",
    "",
    "Event: " + rules.title + " (" + rules.id + ")",
    "Team: " + rules.teams[side] + " (" + side + ")",
    "Stock: " + rules.symbol,
    "Wallet: " + wallet.toLowerCase(),
    "Site: " + rules.origin,
    "Chain ID: " + rules.chainId,
    "Closes before Base block: " + rules.closesAtBlock,
    "Rules: " + cupRulesHash(rules),
  ].join("\n");
}

export function countSides(entries: CupEntry[]): Counts {
  const counts: Counts = { blue: 0, amber: 0 };
  for (const entry of entries) counts[entry.side]++;
  return counts;
}

export const cupPath = (id: string, side?: CupSide) => "/cups/" + id + (side ? "?team=" + side : "");
export const isCupSide = (v: unknown): v is CupSide => v === "blue" || v === "amber";

export function cupHeadline(rules: CupRules, counts: Counts) {
  if (counts.blue === 0 && counts.amber === 0) return "No qualifying wallets";
  if (counts.blue === counts.amber) return "The Cup ends in a tie";
  return rules.teams[counts.blue > counts.amber ? "blue" : "amber"] + " wins";
}
