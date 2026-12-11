// A host's own check of a Ticker Tribes Drop. It shares no code with the Ticker Tribes app: it takes the public
// proof (GET /api/drops/<id>) and re-derives everything from it and from Base through the host's own RPC.
//
// It refuses unless ALL of these hold:
//   - the rules fingerprint equals the one the host pinned when it agreed to the Drop (so nobody can swap the rules)
//   - the snapshot block's hash on Base equals the one in the rules, and that block is finalized
//   - each group's stock in the registry is the token and feed the rules name, with a fresh price at the snapshot
//   - every counted wallet signed the check-in message for its group, appears once, and held >= the minimum of
//     its group's stock at the snapshot block
//   - both groups reach their own target (one overflowing group never clears the other)
//
// It shows that these wallets held the stock and signed. It cannot show that two wallets are two people.
import { createPublicClient, hexToString, http, keccak256, stringToHex } from "viem";
import { base } from "viem/chains";

const registryAbi = [
  { type: "function", name: "holdingOf", stateMutability: "view", inputs: [{ name: "account", type: "address" }, { name: "tribeId", type: "uint16" }], outputs: [{ name: "rawBalance", type: "uint256" }, { name: "valueUsdMicros", type: "uint256" }] },
  { type: "function", name: "maxPriceAge", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "tribe", stateMutability: "view", inputs: [{ name: "tribeId", type: "uint16" }], outputs: [{ type: "tuple", components: [
    { name: "token", type: "address" }, { name: "feed", type: "address" }, { name: "tokenDecimals", type: "uint8" }, { name: "feedDecimals", type: "uint8" },
    { name: "open", type: "bool" }, { name: "ticker", type: "bytes8" }, { name: "members", type: "uint32" },
  ] }] },
];
const feedAbi = [
  { type: "function", name: "latestRoundData", stateMutability: "view", inputs: [], outputs: [
    { name: "roundId", type: "uint80" }, { name: "answer", type: "int256" }, { name: "startedAt", type: "uint256" }, { name: "updatedAt", type: "uint256" }, { name: "answeredInRound", type: "uint80" },
  ] },
];

const LANES = ["a", "b"];

/** The ordered fields behind the rules fingerprint (the app documents the same list in lib/drops/rules.ts). */
export function rulesHash(rules) {
  const lane = (l) => [l.name, l.ticker, l.symbol, l.tribeId, l.token, l.feed, l.target];
  return keccak256(stringToHex(JSON.stringify([
    rules.version, rules.id, rules.title, rules.origin, rules.chainId, rules.registry,
    ...lane(rules.lanes.a), ...lane(rules.lanes.b),
    rules.snapshotBlock, rules.snapshotHash, rules.expiresAtBlock, rules.minUsdMicros, rules.capacity,
    rules.host.name, rules.host.url, rules.host.wallet, rules.release.title, rules.release.digest,
  ])));
}

export function checkInMessage(rules, wallet, lane) {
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
    "Rules: " + rulesHash(rules),
  ].join("\n");
}

export const baseClient = (rpcUrl) => createPublicClient({ chain: base, transport: http(rpcUrl, { timeout: 10_000, retryCount: 1 }) });

/**
 * @param proof   the JSON of GET /api/drops/<id>
 * @param options { client, pinnedRulesHash } - a viem public client on the host's own RPC, and the fingerprint the host agreed to
 * @returns {{ cleared: boolean, counts: {a: number, b: number}, targets: {a: number, b: number}, problems: string[] }}
 */
export async function verifyDrop(proof, { client, pinnedRulesHash }) {
  const problems = [];
  const rules = proof?.rules;
  const counts = { a: 0, b: 0 };
  if (!rules?.lanes?.a || !rules?.lanes?.b || !Array.isArray(proof.entries)) return { cleared: false, counts, targets: { a: 0, b: 0 }, problems: ["The proof is malformed."] };
  const targets = { a: rules.lanes.a.target, b: rules.lanes.b.target };
  const done = (extra) => ({ cleared: false, counts, targets, problems: [...problems, ...extra] });

  const hash = rulesHash(rules);
  if (!pinnedRulesHash || hash !== String(pinnedRulesHash).toLowerCase()) return done(["These are not the rules this host agreed to."]);
  if (!(Number.isSafeInteger(targets.a) && targets.a > 0 && Number.isSafeInteger(targets.b) && targets.b > 0)) return done(["The targets are invalid."]);

  const snapshot = BigInt(rules.snapshotBlock);
  const [chainId, block, finalized] = await Promise.all([client.getChainId(), client.getBlock({ blockNumber: snapshot }), client.getBlock({ blockTag: "finalized" })]);
  if (chainId !== 8453 || rules.chainId !== 8453) return done(["Not Base mainnet."]);
  if (!block.hash || block.hash.toLowerCase() !== String(rules.snapshotHash).toLowerCase()) return done(["The snapshot block hash differs from Base."]);
  if (finalized.number < snapshot) return done(["The snapshot block is not finalized."]);

  const maxAge = await client.readContract({ address: rules.registry, abi: registryAbi, functionName: "maxPriceAge", blockNumber: snapshot });
  for (const key of LANES) {
    const l = rules.lanes[key];
    const [tribe, round] = await Promise.all([
      client.readContract({ address: rules.registry, abi: registryAbi, functionName: "tribe", args: [l.tribeId], blockNumber: snapshot }),
      client.readContract({ address: l.feed, abi: feedAbi, functionName: "latestRoundData", blockNumber: snapshot }),
    ]);
    if (tribe.token.toLowerCase() !== l.token.toLowerCase() || tribe.feed.toLowerCase() !== l.feed.toLowerCase() || hexToString(tribe.ticker, { size: 8 }).replace(/\0+$/, "") !== l.ticker) {
      return done([l.symbol + " in the rules is not the registry's stock."]);
    }
    const [roundId, price, , updatedAt, answeredInRound] = round;
    if (price <= 0n || updatedAt === 0n || updatedAt > block.timestamp || block.timestamp - updatedAt > maxAge || answeredInRound < roundId) {
      return done([l.symbol + " had no fresh price at the snapshot."]);
    }
  }

  const seen = new Set();
  for (const entry of proof.entries.slice(0, rules.capacity)) {
    const wallet = String(entry.wallet).toLowerCase();
    if (!LANES.includes(entry.lane) || seen.has(wallet)) { problems.push(wallet + " skipped: duplicate or unknown group."); continue; }
    seen.add(wallet);
    const [signed, holding] = await Promise.all([
      client.verifyMessage({ address: wallet, message: checkInMessage(rules, wallet, entry.lane), signature: entry.signature }).catch(() => false),
      client.readContract({ address: rules.registry, abi: registryAbi, functionName: "holdingOf", args: [wallet, rules.lanes[entry.lane].tribeId], blockNumber: snapshot }),
    ]);
    if (!signed) { problems.push(wallet + " skipped: no valid signature for its group."); continue; }
    if (holding[1] < BigInt(rules.minUsdMicros)) { problems.push(wallet + " skipped: under the minimum at the snapshot."); continue; }
    counts[entry.lane]++;
  }
  return { cleared: counts.a >= targets.a && counts.b >= targets.b, counts, targets, problems };
}
