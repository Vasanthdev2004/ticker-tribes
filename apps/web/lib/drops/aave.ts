/**
 * Stock supplied as collateral on Aave V4 (Base) counts toward a Drop that opts in ("countAave"). Supplied tokens
 * leave the wallet for Aave's Hub, so the registry's holdingOf alone would miss them. A Drop that counts Aave reads,
 * at the same snapshot block: the wallet's own holding (registry.holdingOf) plus the amount it has supplied to the
 * equities lending Spoke (spoke.getUserSuppliedAssets). No loan is needed for the position to count.
 *
 * Addresses read from Base on 2026-12-11 (the Hub from Aave's "Equities Hub" link, the Spoke and reserve ids from
 * the Hub and Spoke themselves). Every verifier still re-checks at the snapshot that the reserve's underlying token
 * and hub are the ones the rules name, so this table is a convenience, not something to trust.
 */
import { decodeAbiParameters, encodeFunctionData, parseAbi, type Address } from "viem";
import { holdingAt, type CupClient } from "../cups/chain";
import type { DropLaneKey, DropRules } from "./rules";

export const AAVE_V4_BASE = {
  hub: "0xa4d5947eb727a052bae69c593ffc84247ec9864e" as Address,
  spoke: "0x17905db0e4a3514467539956c084180616ae7b8d" as Address,
  /** Spoke reserve id by stock token (lower case). Stocks missing here are not on Aave. */
  reserveByToken: {
    "0xb200000000000000000000c2e324d24d7eecd1fb": 0,
    "0xb200000000000000000000d9192b6b456483c2e8": 1,
    "0xb2000000000000000000002d0ba3164cc74f58b7": 2,
    "0xb2000000000000000000008bc8786b856e61707c": 3,
    "0xb200000000000000000000ab99cfa739e253872b": 4,
    "0xb20000000000000000000078ee7ce2fe4908108c": 5,
    "0xb2000000000000000000001e800a7f5189430cd0": 6,
    "0xb2000000000000000000007b9fcbd005511acbd5": 8,
  } as Record<string, number>,
};

export const aaveSpokeAbi = parseAbi([
  "function getUserSuppliedAssets(uint256 reserveId, address user) view returns (uint256)",
  "function getReserve(uint256 reserveId) view returns (bytes32)",
]);

/** The reserve must be this group's stock on the rules' hub, at the snapshot. Throws otherwise. */
export async function checkAaveReserveAt(client: CupClient, rules: DropRules, lane: DropLaneKey, blockNumber: bigint) {
  const aave = rules.aave;
  if (!aave) return;
  // getReserve returns a struct whose first two words are the underlying token and the hub
  const { data } = await client.call({ to: aave.spoke, data: encodeFunctionData({ abi: aaveSpokeAbi, functionName: "getReserve", args: [BigInt(aave.reserves[lane])] }), blockNumber });
  if (!data || data.length < 2 + 128) throw new Error("The Aave reserve could not be read at the snapshot");
  const [underlying, hub] = decodeAbiParameters([{ type: "address" }, { type: "address" }], `0x${data.slice(2, 130)}`);
  if (underlying.toLowerCase() !== rules.lanes[lane].token || hub.toLowerCase() !== aave.hub) {
    throw new Error("The Aave reserve is not " + rules.lanes[lane].symbol + " on the Drop's hub");
  }
}

/**
 * What a wallet has supplied to Aave of this group's stock at a block, and its dollar value at the registry's own
 * rate for that block: the registry values the Hub's holding of the same token (valueUsdMicros / rawBalance), and
 * the supplied amount is priced at that rate, rounded down. Stocks cannot be borrowed out of the Hub, so the Hub
 * holds every supplied token and the rate is defined whenever anything is supplied.
 */
export async function aaveHoldingAt(client: CupClient, rules: DropRules, lane: DropLaneKey, wallet: Address, blockNumber: bigint): Promise<readonly [bigint, bigint]> {
  const aave = rules.aave;
  if (!aave) return [0n, 0n];
  const raw = await client.readContract({ address: aave.spoke, abi: aaveSpokeAbi, functionName: "getUserSuppliedAssets", args: [BigInt(aave.reserves[lane]), wallet], blockNumber });
  if (raw === 0n) return [0n, 0n];
  const l = rules.lanes[lane];
  const [hubRaw, hubValue] = await holdingAt(client, { registry: rules.registry, tribeId: l.tribeId, token: l.token, feed: l.feed, ticker: l.ticker }, aave.hub, blockNumber);
  if (hubRaw === 0n || raw > hubRaw) throw new Error("The Aave hub does not hold the supplied " + l.symbol);
  return [raw, (raw * hubValue) / hubRaw];
}
