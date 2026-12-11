import { stringToHex, verifyMessage, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
// The host example is a separate implementation of the same checks; the two must agree on every case below.
import { rulesHash as hostRulesHash, verifyDrop } from "../../../../examples/drop-host/verify.mjs";
import type { CupClient } from "../cups/chain";
import {
  countLanes, dropCheckInMessage, dropCleared, dropManifestMessage, dropRulesHash, parseDropRules,
  type DropEntry, type DropLaneKey, type DropProof,
} from "./rules";
import { verifyDropProof } from "./verify";

const origin = "https://example.com";
const registry = "0x1111111111111111111111111111111111111111";
const snapshotHash = ("0x" + "ab".repeat(32)) as Hex;
const config = {
  id: "gpu-lab", title: "GPU lab Drop", a: { name: "AI hardware", ticker: "NVDA", target: 2 }, b: { name: "Cloud builders", ticker: "MSFT", target: 2 },
  snapshotBlock: 1000, snapshotHash, expiresAtBlock: 5000, hostName: "Lab Host", hostUrl: "https://host.example.org/release",
  release: "GPU profiling workshop and lab repo", releaseDigest: "0x" + "cd".repeat(32),
};
const { rules } = parseDropRules(config, origin, registry);
const accounts = Array.from({ length: 6 }, () => privateKeyToAccount(generatePrivateKey()));

/** A Base node as the verifiers see it: the snapshot block, both stocks in the registry, and who held what. */
function chain(holdings: Record<string, bigint>, over: { hash?: Hex; finalized?: bigint } = {}) {
  const client = {
    getChainId: async () => 8453,
    getBlock: async (arg: { blockNumber?: bigint; blockTag?: string }) =>
      arg.blockTag === "finalized" ? { number: over.finalized ?? 2000n, hash: "0x00", timestamp: 9000n } : { number: arg.blockNumber, hash: over.hash ?? snapshotHash, timestamp: 5000n },
    verifyMessage: (arg: { address: Address; message: string; signature: Hex }) => verifyMessage(arg),
    readContract: async (arg: { functionName: string; address: string; args?: readonly unknown[] }) => {
      if (arg.functionName === "maxPriceAge") return 345_600n;
      if (arg.functionName === "latestRoundData") return [1n, 100n, 4000n, 4900n, 1n];
      if (arg.functionName === "tribe") {
        const lane = Object.values(rules.lanes).find((l) => l.tribeId === arg.args![0])!;
        return { token: lane.token, feed: lane.feed, tokenDecimals: 8, feedDecimals: 8, open: true, ticker: stringToHex(lane.ticker, { size: 8 }), members: 0 };
      }
      const value = holdings[(arg.args![0] as string).toLowerCase() + ":" + arg.args![1]] ?? 0n;
      return [value * 10n, value];
    },
  };
  return client as unknown as CupClient;
}

async function entry(i: number, lane: DropLaneKey, value = 5_000_000n): Promise<DropEntry> {
  const wallet = accounts[i]!.address.toLowerCase() as Address;
  return {
    wallet, lane, signature: await accounts[i]!.signMessage({ message: dropCheckInMessage(rules, wallet, lane) }),
    acceptedAt: 1, acceptedAtBlock: 1500, rawBalance: (value * 10n).toString(), valueUsdMicros: value.toString(),
  };
}
const held = (entries: DropEntry[]) => Object.fromEntries(entries.map((e) => [e.wallet + ":" + rules.lanes[e.lane].tribeId, BigInt(e.valueUsdMicros)]));
const proofOf = (entries: DropEntry[]): DropProof => ({ rules, rulesHash: dropRulesHash(rules), hostSignature: null, entries });
const both = async (proof: DropProof, client: CupClient, pinned = proof.rulesHash) => ({
  app: await verifyDropProof(client, proof),
  host: await verifyDrop(proof, { client, pinnedRulesHash: pinned }),
});

describe("Drop rules", () => {
  it("rejects one stock for both groups, a bad snapshot, an expiry before it and a non-https host", () => {
    for (const patch of [
      { b: { ...config.b, ticker: "NVDA" } }, { snapshotHash: "0x12" }, { expiresAtBlock: 1000 }, { hostUrl: "http://host.example.org" },
      { a: { ...config.a, target: 0 } }, { releaseDigest: "nope" }, { hostSignature: "0x1234" },
    ]) expect(() => parseDropRules({ ...config, ...patch }, origin, registry)).toThrow();
  });

  it("gives the app and the host the same fingerprint, and changes it with any term", () => {
    expect(hostRulesHash(rules)).toBe(dropRulesHash(rules));
    for (const changed of [
      { ...rules, snapshotBlock: 1001 }, { ...rules, release: { ...rules.release, title: "Something else" } },
      { ...rules, lanes: { ...rules.lanes, b: { ...rules.lanes.b, target: 1 } } }, { ...rules, host: { ...rules.host, url: "https://other.example.org/" } },
    ]) expect(dropRulesHash(changed)).not.toBe(dropRulesHash(rules));
  });

  it("binds a signature to the wallet, the group and the rules", async () => {
    const account = accounts[0]!;
    const message = dropCheckInMessage(rules, account.address, "a");
    const signature = await account.signMessage({ message });
    const check = (m: string) => verifyMessage({ address: account.address, message: m, signature });
    await expect(check(message)).resolves.toBe(true);
    await expect(check(dropCheckInMessage(rules, account.address, "b"))).resolves.toBe(false);
    await expect(check(dropCheckInMessage({ ...rules, snapshotBlock: 1001 }, account.address, "a"))).resolves.toBe(false);
    expect(dropManifestMessage(rules)).toContain(rules.release.digest);
  });

  it("clears only when each group meets its own target", () => {
    expect(dropCleared(rules, { a: 5, b: 1 })).toBe(false);
    expect(dropCleared(rules, { a: 2, b: 2 })).toBe(true);
    expect(countLanes([{ lane: "a" }, { lane: "a" }, { lane: "b" }])).toEqual({ a: 2, b: 1 });
  });
});

describe("Drop proof, checked by the app and by the host", () => {
  it("keeps the release locked while one group overflows and the other is short", async () => {
    const entries = [await entry(0, "a"), await entry(1, "a"), await entry(2, "a"), await entry(3, "b")];
    const { app, host } = await both(proofOf(entries), chain(held(entries)));
    expect(app).toMatchObject({ ok: true, cleared: false, counts: { a: 3, b: 1 } });
    expect(host).toMatchObject({ cleared: false, counts: { a: 3, b: 1 } });
  });

  it("opens on the last entry that satisfies the second group", async () => {
    const entries = [await entry(0, "a"), await entry(1, "a"), await entry(2, "b"), await entry(3, "b")];
    const { app, host } = await both(proofOf(entries), chain(held(entries)));
    expect(app).toMatchObject({ ok: true, cleared: true, counts: { a: 2, b: 2 } });
    expect(host).toMatchObject({ cleared: true, counts: { a: 2, b: 2 }, problems: [] });
  });

  it("does not count an empty holding at the snapshot, a signature for the other group, or a wallet listed twice", async () => {
    const good = [await entry(0, "a"), await entry(1, "a"), await entry(2, "b")];
    const empty = await entry(3, "b");
    const wrongGroup = { ...(await entry(4, "a")), lane: "b" as const };
    const twice = { ...good[2]! };
    const holdings = { ...held(good), [wrongGroup.wallet + ":" + rules.lanes.b.tribeId]: 5_000_000n };
    for (const extra of [empty, wrongGroup, twice]) {
      const { app, host } = await both(proofOf([...good, extra]), chain(holdings));
      expect(app.ok).toBe(false);
      expect(app.counts).toEqual({ a: 2, b: 1 });
      expect(host).toMatchObject({ cleared: false, counts: { a: 2, b: 1 } });
    }
  });

  it("refuses a proof whose snapshot hash differs from Base, or whose block is not finalized", async () => {
    const entries = [await entry(0, "a"), await entry(1, "a"), await entry(2, "b"), await entry(3, "b")];
    for (const over of [{ hash: ("0x" + "ee".repeat(32)) as Hex }, { finalized: 999n }]) {
      const { app, host } = await both(proofOf(entries), chain(held(entries), over));
      expect(app.ok).toBe(false);
      expect(host.cleared).toBe(false);
    }
  });

  it("lets the host refuse rules it did not agree to, even when they clear", async () => {
    const entries = [await entry(0, "a"), await entry(1, "a"), await entry(2, "b"), await entry(3, "b")];
    const host = await verifyDrop(proofOf(entries), { client: chain(held(entries)), pinnedRulesHash: "0x" + "00".repeat(32) });
    expect(host).toMatchObject({ cleared: false, problems: ["These are not the rules this host agreed to."] });
  });

  it("checks the host's manifest signature when there is one", async () => {
    const hostAccount = accounts[5]!;
    const signedConfig = { ...config, hostWallet: hostAccount.address };
    const drop = parseDropRules(signedConfig, origin, registry).rules;
    const hostSignature = await hostAccount.signMessage({ message: dropManifestMessage(drop) });
    const proof: DropProof = { rules: drop, rulesHash: dropRulesHash(drop), hostSignature, entries: [] };
    expect((await verifyDropProof(chain({}), proof)).hostSigned).toBe(true);
    const forged = await accounts[0]!.signMessage({ message: dropManifestMessage(drop) });
    expect(await verifyDropProof(chain({}), { ...proof, hostSignature: forged })).toMatchObject({ ok: false, hostSigned: false });
  });
});
