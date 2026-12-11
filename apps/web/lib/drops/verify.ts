/**
 * Re-checks a Drop's public proof against Base, trusting nothing the app concluded: the rules fingerprint, the
 * snapshot block's hash, each group's stock in the registry, every wallet's signature and its holding at the
 * snapshot. The match page runs it in the browser against a public node ("Replay on Base"); a host runs the same
 * checks on its own server before releasing (examples/drop-host/server.mjs is a separate implementation of them).
 */
import type { Address } from "viem";
import { checkStockAt, holdingAt, type CupClient, type StockRef } from "../cups/chain";
import { aaveHoldingAt, checkAaveReserveAt } from "./aave";
import {
  DROP_LANES, countLanes, dropCheckInMessage, dropCleared, dropManifestMessage, dropRulesHash,
  type DropLaneKey, type DropProof, type DropRules, type LaneCounts,
} from "./rules";

export const laneStock = (rules: DropRules, lane: DropLaneKey): StockRef => {
  const l = rules.lanes[lane];
  return { registry: rules.registry, tribeId: l.tribeId, token: l.token, feed: l.feed, ticker: l.ticker };
};

export interface DropVerdict {
  /** Every check passed and the counts below are the verifier's own. */
  ok: boolean;
  cleared: boolean;
  counts: LaneCounts;
  hostSigned: boolean | null;
  /** What failed, in words; empty when ok. */
  problems: string[];
}

export async function verifyDropProof(client: CupClient, proof: DropProof): Promise<DropVerdict> {
  const { rules } = proof;
  const problems: string[] = [];
  const snapshot = BigInt(rules.snapshotBlock);
  if (dropRulesHash(rules) !== proof.rulesHash) problems.push("The rules do not match their fingerprint.");

  const [chainId, block, finalized] = await Promise.all([client.getChainId(), client.getBlock({ blockNumber: snapshot }), client.getBlock({ blockTag: "finalized" })]);
  if (chainId !== rules.chainId) problems.push("The node is not on Base.");
  if (block.hash?.toLowerCase() !== rules.snapshotHash) problems.push("The snapshot block hash differs from Base.");
  if (finalized.number < snapshot) problems.push("The snapshot block is not finalized.");
  for (const lane of DROP_LANES) {
    try {
      await checkStockAt(client, laneStock(rules, lane), snapshot, block.timestamp);
      await checkAaveReserveAt(client, rules, lane, snapshot);
    } catch (error) {
      problems.push(rules.lanes[lane].symbol + ": " + (error instanceof Error ? error.message : "the stock could not be checked"));
    }
  }

  const seen = new Set<string>();
  const valid: { lane: DropLaneKey }[] = [];
  for (let i = 0; i < proof.entries.length; i += 8) {
    await Promise.all(proof.entries.slice(i, i + 8).map(async (entry) => {
      const wallet = entry.wallet.toLowerCase() as Address;
      if (seen.has(wallet)) return void problems.push(wallet + " appears twice.");
      seen.add(wallet);
      const [signed, holding, aave] = await Promise.all([
        client.verifyMessage({ address: wallet, message: dropCheckInMessage(rules, wallet, entry.lane), signature: entry.signature }),
        holdingAt(client, laneStock(rules, entry.lane), wallet, snapshot),
        aaveHoldingAt(client, rules, entry.lane, wallet, snapshot),
      ]);
      if (!signed) return void problems.push(wallet + " has no valid signature for its group.");
      if (holding[1] + aave[1] < BigInt(rules.minUsdMicros)) return void problems.push(wallet + " held less than the minimum at the snapshot.");
      if (holding[0].toString() !== entry.rawBalance || holding[1].toString() !== entry.valueUsdMicros) return void problems.push(wallet + " has a different holding on Base than published.");
      if (rules.aave && (aave[0].toString() !== entry.aaveRaw || aave[1].toString() !== entry.aaveValueUsdMicros)) return void problems.push(wallet + " has a different Aave position on Base than published.");
      valid.push({ lane: entry.lane });
    }));
  }
  if (proof.entries.length > rules.capacity) problems.push("The roster is over capacity.");

  let hostSigned: boolean | null = null;
  if (rules.host.wallet && proof.hostSignature) {
    hostSigned = await client.verifyMessage({ address: rules.host.wallet, message: dropManifestMessage(rules), signature: proof.hostSignature }).catch(() => false);
    if (!hostSigned) problems.push("The host's manifest signature does not verify.");
  }
  const counts = countLanes(valid);
  return { ok: problems.length === 0, cleared: dropCleared(rules, counts), counts, hostSigned, problems };
}
