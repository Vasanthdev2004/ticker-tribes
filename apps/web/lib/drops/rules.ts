/**
 * A Drop: an organizer (the host) commits one release, and it opens only when two stockholder groups each bring
 * their own minimum number of wallets that held $1 or more of their stock at one fixed, already finalized Base
 * block. The snapshot is chosen before any entry is accepted, so moving tokens afterwards cannot make another
 * eligible wallet. A wallet joins one group per Drop with a signed message; nothing is sent onchain.
 *
 * What it proves: participation by observed wallets (two wallets can be one person), and that each held the stock
 * at the snapshot. The app collects the roster and the host delivers the release; either could withhold.
 */
import { BASE_CHAIN_ID, MIN_ACTIVE_USD_MICROS, FOUNDING_STOCKS, tokenByTicker } from "@ticker-tribes/shared";
import { isAddress, keccak256, stringToHex, type Address, type Hex } from "viem";
import { AAVE_V4_BASE } from "./aave";

/** 1: wallet balance only. 2: wallet balance plus stock supplied as collateral on Aave V4 (rules.aave). */
export const DROP_VERSION = 1;
export const DROP_VERSION_AAVE = 2;
export const DROP_CAPACITY = 64;
export const DROP_ID = /^[a-z0-9-]{1,48}$/;
export const DROP_EXPLORER = "https://basescan.org";

export type DropLaneKey = "a" | "b";
export const DROP_LANES = ["a", "b"] as const;
export type LaneCounts = Record<DropLaneKey, number>;
export const isDropLane = (v: unknown): v is DropLaneKey => v === "a" || v === "b";

export interface DropLane {
  /** The community's own name, as the host wrote it. */
  name: string;
  ticker: string;
  symbol: string;
  tribeId: number;
  token: Address;
  feed: Address;
  /** Wallets this group must bring. */
  target: number;
}

export interface DropRules {
  version: typeof DROP_VERSION | typeof DROP_VERSION_AAVE;
  id: string;
  title: string;
  origin: string;
  chainId: typeof BASE_CHAIN_ID;
  registry: Address;
  lanes: Record<DropLaneKey, DropLane>;
  /** Set when the Drop also counts stock supplied to Aave V4: the lending Spoke, its Hub and each group's reserve id. */
  aave?: { spoke: Address; hub: Address; reserves: Record<DropLaneKey, number> };
  /** The finalized Base block every holding is read at, and its hash. */
  snapshotBlock: number;
  snapshotHash: Hex;
  /** Entries are accepted while the Base head is below this block. */
  expiresAtBlock: number;
  minUsdMicros: number;
  capacity: number;
  host: { name: string; url: string; wallet: Address | null };
  /** What is released, and a digest (0x + 64 hex) of the committed item or its terms. */
  release: { title: string; digest: Hex };
  /**
   * A second host with a release of its own, opened by the same proof: one set of check-ins, two sites. Each host
   * runs its own page and pins the same rules fingerprint.
   */
  coHost?: { name: string; url: string; release: { title: string; digest: Hex } };
}

/** The hosts of a Drop, first host first: who commits, where, and what. */
export function dropHosts(rules: DropRules) {
  return [
    { name: rules.host.name, url: rules.host.url, release: rules.release },
    ...(rules.coHost ? [{ name: rules.coHost.name, url: rules.coHost.url, release: rules.coHost.release }] : []),
  ];
}

export interface DropEntry {
  wallet: Address;
  lane: DropLaneKey;
  signature: Hex;
  /** When the app accepted the entry: unix seconds and the Base head it saw. */
  acceptedAt: number;
  acceptedAtBlock: number;
  /** The wallet's own holding read at the snapshot block. */
  rawBalance: string;
  valueUsdMicros: string;
  /** In a Drop that counts Aave: what the wallet had supplied there at the snapshot, and its value. */
  aaveRaw?: string;
  aaveValueUsdMicros?: string;
}

/** Everything a third party needs to check a Drop without trusting this app's verdict. */
export interface DropProof {
  rules: DropRules;
  rulesHash: Hex;
  /** The host's signature over the manifest message, when the host signed one. */
  hostSignature: Hex | null;
  entries: DropEntry[];
}

export interface DropState extends DropProof {
  phase: "open" | "released" | "expired";
  counts: LaneCounts;
  /** Whether the host's manifest signature verified against host.wallet; null when there is none. */
  hostSigned: boolean | null;
  head: number;
  headAt: number;
  secondsPerBlock?: number;
}

const label = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim() === value && !!value && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
const whole = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const hash32 = (value: unknown): value is Hex => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);

function parseLane(input: unknown): DropLane | null {
  if (!input || typeof input !== "object") return null;
  const lane = input as Record<string, unknown>;
  const stock = typeof lane.ticker === "string" ? tokenByTicker(lane.ticker) : undefined;
  if (!stock || !label(lane.name, 28) || !whole(lane.target) || lane.target > DROP_CAPACITY) return null;
  // Legacy signed rules omit IDs. Only the original ten have fixed IDs on this deployment.
  const foundingId = FOUNDING_STOCKS.indexOf(stock) + 1;
  const tribeId = lane.tribeId ?? foundingId;
  if (!whole(tribeId) || tribeId > 65535 ||
      (foundingId ? tribeId !== foundingId : tribeId <= FOUNDING_STOCKS.length)) return null;
  return {
    name: lane.name, ticker: stock.ticker, symbol: stock.symbol,
    tribeId,
    token: stock.address, feed: stock.chainlinkFeed, target: lane.target,
  };
}

export function parseDropRules(input: unknown, origin: string, registry: string): { rules: DropRules; hostSignature: Hex | null } {
  if (!input || typeof input !== "object") throw new Error("A Drop must be an object");
  const drop = input as Record<string, unknown>;
  const site = new URL(origin);
  const local = site.hostname === "localhost" || site.hostname === "127.0.0.1";
  const a = parseLane(drop.a);
  const b = parseLane(drop.b);
  let hostUrl: URL | null = null;
  try { hostUrl = typeof drop.hostUrl === "string" ? new URL(drop.hostUrl) : null; } catch { hostUrl = null; }
  const hostWallet = drop.hostWallet === undefined ? null : drop.hostWallet;
  const hostSignature = drop.hostSignature === undefined ? null : drop.hostSignature;

  if (
    !isAddress(registry, { strict: false }) || (site.protocol !== "https:" && !(local && site.protocol === "http:")) || site.origin !== origin ||
    typeof drop.id !== "string" || !DROP_ID.test(drop.id) || !label(drop.title, 60) || !a || !b ||
    a.ticker === b.ticker || a.tribeId === b.tribeId || a.name.toLowerCase() === b.name.toLowerCase() || a.target + b.target > DROP_CAPACITY ||
    !whole(drop.snapshotBlock) || !hash32(drop.snapshotHash) || !whole(drop.expiresAtBlock) || drop.expiresAtBlock <= drop.snapshotBlock ||
    !label(drop.hostName, 40) || !hostUrl || (hostUrl.protocol !== "https:" && !(local && hostUrl.protocol === "http:")) ||
    !label(drop.release, 80) || !hash32(drop.releaseDigest) ||
    (hostWallet !== null && (typeof hostWallet !== "string" || !isAddress(hostWallet, { strict: false }))) ||
    (hostSignature !== null && (typeof hostSignature !== "string" || !/^0x(?:[a-f0-9]{2}){1,4096}$/i.test(hostSignature) || hostWallet === null)) ||
    (drop.countAave !== undefined && typeof drop.countAave !== "boolean")
  ) throw new Error("Invalid Drop configuration");

  let coHost: DropRules["coHost"];
  if (drop.coHost !== undefined) {
    const second = (drop.coHost && typeof drop.coHost === "object" ? drop.coHost : {}) as Record<string, unknown>;
    let url: URL | null = null;
    try { url = typeof second.url === "string" ? new URL(second.url) : null; } catch { url = null; }
    if (
      !label(second.name, 40) || !url || (url.protocol !== "https:" && !(local && url.protocol === "http:")) || !label(second.release, 80) || !hash32(second.releaseDigest) ||
      url.toString() === hostUrl.toString() || second.name === drop.hostName
    ) throw new Error("Invalid Drop co-host");
    coHost = { name: second.name, url: url.toString(), release: { title: second.release, digest: second.releaseDigest.toLowerCase() as Hex } };
  }

  let aave: DropRules["aave"];
  if (drop.countAave === true) {
    const ra = AAVE_V4_BASE.reserveByToken[a.token.toLowerCase()];
    const rb = AAVE_V4_BASE.reserveByToken[b.token.toLowerCase()];
    if (ra === undefined || rb === undefined) throw new Error("countAave needs both stocks to be listed on Aave V4");
    aave = { spoke: AAVE_V4_BASE.spoke, hub: AAVE_V4_BASE.hub, reserves: { a: ra, b: rb } };
  }

  return {
    rules: {
      version: aave ? DROP_VERSION_AAVE : DROP_VERSION, id: drop.id, title: drop.title, origin, chainId: BASE_CHAIN_ID,
      registry: registry.toLowerCase() as Address, lanes: { a, b }, ...(aave ? { aave } : {}),
      snapshotBlock: drop.snapshotBlock, snapshotHash: drop.snapshotHash.toLowerCase() as Hex, expiresAtBlock: drop.expiresAtBlock,
      minUsdMicros: Number(MIN_ACTIVE_USD_MICROS), capacity: DROP_CAPACITY,
      host: { name: drop.hostName, url: hostUrl.toString(), wallet: hostWallet === null ? null : ((hostWallet as string).toLowerCase() as Address) },
      release: { title: drop.release, digest: drop.releaseDigest.toLowerCase() as Hex },
      ...(coHost ? { coHost } : {}),
    },
    hostSignature: hostSignature === null ? null : ((hostSignature as string).toLowerCase() as Hex),
  };
}

/** The ordered list of fields behind the rules fingerprint. examples/drop-host/server.mjs rebuilds the same list. */
export function dropRulesFields(rules: DropRules): unknown[] {
  const lane = (l: DropLane) => [l.name, l.ticker, l.symbol, l.tribeId, l.token, l.feed, l.target];
  return [
    rules.version, rules.id, rules.title, rules.origin, rules.chainId, rules.registry,
    ...lane(rules.lanes.a), ...lane(rules.lanes.b),
    rules.snapshotBlock, rules.snapshotHash, rules.expiresAtBlock, rules.minUsdMicros, rules.capacity,
    rules.host.name, rules.host.url, rules.host.wallet, rules.release.title, rules.release.digest,
    // a Drop that counts Aave appends what it reads there; a wallet-only Drop keeps its original fingerprint
    ...(rules.aave ? [rules.aave.spoke, rules.aave.hub, rules.aave.reserves.a, rules.aave.reserves.b] : []),
    // a co-hosted Drop appends the second host and its release, tagged so the two optional groups cannot be confused
    ...(rules.coHost ? ["cohost", rules.coHost.name, rules.coHost.url, rules.coHost.release.title, rules.coHost.release.digest] : []),
  ];
}

/** An entry's dollar value toward the minimum: the wallet's holding plus, where counted, its Aave collateral. */
export const entryValue = (entry: Pick<DropEntry, "valueUsdMicros" | "aaveValueUsdMicros">) => BigInt(entry.valueUsdMicros) + BigInt(entry.aaveValueUsdMicros ?? "0");

export const dropRulesHash = (rules: DropRules): Hex => keccak256(stringToHex(JSON.stringify(dropRulesFields(rules))));

/** What a holder signs to join a group. Bound to the Drop, the group, the wallet, the site and the rules. */
export function dropCheckInMessage(rules: DropRules, wallet: Address, lane: DropLaneKey) {
  const l = rules.lanes[lane];
  return [
    "Ticker Tribes Drop check-in",
    "I join this group and consent to publish my wallet, group and signature in the Drop's public proof.",
    "",
    "Drop: " + rules.title + " (" + rules.id + ")",
    "Group: " + l.name + " (" + lane + ", " + l.symbol + ")",
    "Wallet: " + wallet.toLowerCase(),
    "Site: " + rules.origin,
    "Chain ID: " + rules.chainId,
    "Holdings read at Base block: " + rules.snapshotBlock,
    "Rules: " + dropRulesHash(rules),
  ].join("\n");
}

/** What the host signs to commit the release. */
export function dropManifestMessage(rules: DropRules) {
  return [
    "Ticker Tribes Drop manifest",
    "I commit to release the item below when both groups reach their targets.",
    "",
    "Drop: " + rules.title + " (" + rules.id + ")",
    "Release: " + rules.release.title,
    "Release digest: " + rules.release.digest,
    "Release page: " + rules.host.url,
    "Rules: " + dropRulesHash(rules),
  ].join("\n");
}

export function countLanes(entries: Pick<DropEntry, "lane">[]): LaneCounts {
  const counts: LaneCounts = { a: 0, b: 0 };
  for (const entry of entries) counts[entry.lane]++;
  return counts;
}

/** Both groups at their own target. One group overflowing never opens the release. */
export const dropCleared = (rules: DropRules, counts: LaneCounts) => counts.a >= rules.lanes.a.target && counts.b >= rules.lanes.b.target;

export const dropPath = (id: string, lane?: DropLaneKey) => "/drops/" + id + (lane ? "?group=" + lane : "");
