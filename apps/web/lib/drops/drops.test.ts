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
it("requires the registered ID for new stocks, regardless of catalog order", () => {
  const a = { ...config.a, ticker: "INTC" };
  expect(() => parseDropRules({ ...config, a }, origin, registry)).toThrow();
  expect(() => parseDropRules({ ...config, a: { ...a, tribeId: 2 } }, origin, registry)).toThrow();
  expect(parseDropRules({ ...config, a: { ...a, tribeId: 11 } }, origin, registry).rules.lanes.a.tribeId).toBe(11);
  expect(rules.lanes.a.tribeId).toBe(1);
});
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

describe("a Drop that counts Aave collateral", () => {
  const aaveDrop = parseDropRules({ ...config, id: "gpu-lab-aave", countAave: true }, origin, registry).rules;
  const hub = aaveDrop.aave!.hub;
  const word = (address: string) => address.slice(2).toLowerCase().padStart(64, "0");

  /** The same node, plus Aave: what each wallet supplied per reserve, and the hub's holding the registry values. */
  function aaveChain(holdings: Record<string, bigint>, supplied: Record<string, bigint>, wrongReserve = false) {
    const client = chain(holdings) as unknown as Record<string, unknown>;
    const read = client.readContract as (arg: { functionName: string; address: string; args?: readonly unknown[] }) => Promise<unknown>;
    client.readContract = async (arg: { functionName: string; address: string; args?: readonly unknown[] }) =>
      arg.functionName === "getUserSuppliedAssets" ? (supplied[(arg.args![1] as string).toLowerCase() + ":" + arg.args![0]] ?? 0n) : read(arg);
    client.call = async (arg: { data: string }) => {
      const id = Number(BigInt("0x" + arg.data.slice(-64)));
      const lane = id === aaveDrop.aave!.reserves.a ? aaveDrop.lanes.a : aaveDrop.lanes.b;
      return { data: "0x" + word(wrongReserve ? aaveDrop.lanes.b.token : lane.token) + word(hub) + "0".repeat(64) };
    };
    return client as unknown as CupClient;
  }

  async function aaveEntry(i: number, lane: DropLaneKey, wallet$: bigint, aave$: bigint): Promise<DropEntry> {
    const wallet = accounts[i]!.address.toLowerCase() as Address;
    return {
      wallet, lane, signature: await accounts[i]!.signMessage({ message: dropCheckInMessage(aaveDrop, wallet, lane) }), acceptedAt: 1, acceptedAtBlock: 1500,
      rawBalance: (wallet$ * 10n).toString(), valueUsdMicros: wallet$.toString(), aaveRaw: (aave$ * 10n).toString(), aaveValueUsdMicros: aave$.toString(),
    };
  }
  // the registry values 10 raw units at 1 micro-dollar in this fake, for wallets and for the hub alike
  const state = (entries: DropEntry[]) => ({
    holdings: {
      ...Object.fromEntries(entries.map((e) => [e.wallet + ":" + aaveDrop.lanes[e.lane].tribeId, BigInt(e.valueUsdMicros)])),
      [hub + ":" + aaveDrop.lanes.a.tribeId]: 900_000_000n, [hub + ":" + aaveDrop.lanes.b.tribeId]: 900_000_000n,
    },
    supplied: Object.fromEntries(entries.map((e) => [e.wallet + ":" + aaveDrop.aave!.reserves[e.lane], BigInt(e.aaveRaw!)])),
  });
  const proof = (entries: DropEntry[]): DropProof => ({ rules: aaveDrop, rulesHash: dropRulesHash(aaveDrop), hostSignature: null, entries });

  it("has its own fingerprint, shared by the app and the host, and needs both stocks on Aave", () => {
    expect(dropRulesHash(aaveDrop)).not.toBe(dropRulesHash({ ...aaveDrop, aave: undefined }));
    expect(hostRulesHash(aaveDrop)).toBe(dropRulesHash(aaveDrop));
    expect(aaveDrop.version).toBe(2);
    expect(() => parseDropRules({ ...config, countAave: true, b: { ...config.b, ticker: "MSTR" } }, origin, registry)).toThrow();
  });

  it("counts a wallet whose stock is all on Aave, and one split between the wallet and Aave", async () => {
    const entries = [await aaveEntry(0, "a", 0n, 5_000_000n), await aaveEntry(1, "a", 600_000n, 600_000n), await aaveEntry(2, "b", 0n, 2_000_000n), await aaveEntry(3, "b", 3_000_000n, 0n)];
    const { holdings, supplied } = state(entries);
    const client = aaveChain(holdings, supplied);
    expect(await verifyDropProof(client, proof(entries))).toMatchObject({ ok: true, cleared: true, counts: { a: 2, b: 2 } });
    expect(await verifyDrop(proof(entries), { client, pinnedRulesHash: dropRulesHash(aaveDrop) })).toMatchObject({ cleared: true, counts: { a: 2, b: 2 }, problems: [] });
  });

  it("does not count Aave collateral in a wallet-only Drop, or a claimed position Aave does not show", async () => {
    const onAave = await aaveEntry(0, "a", 0n, 5_000_000n);
    const { holdings, supplied } = state([onAave]);
    // the same wallet in the wallet-only Drop: nothing in the wallet, so it is refused there
    const plain = { ...(await entry(0, "a", 0n)) };
    expect((await verifyDropProof(aaveChain(holdings, supplied), proofOf([plain]))).counts).toEqual({ a: 0, b: 0 });
    // a published Aave amount that the Spoke does not confirm
    const { app, host } = { app: await verifyDropProof(aaveChain(holdings, {}), proof([onAave])), host: await verifyDrop(proof([onAave]), { client: aaveChain(holdings, {}), pinnedRulesHash: dropRulesHash(aaveDrop) }) };
    expect(app).toMatchObject({ ok: false, counts: { a: 0, b: 0 } });
    expect(host).toMatchObject({ cleared: false, counts: { a: 0, b: 0 } });
  });

  it("refuses rules whose Aave reserve is not the group's stock", async () => {
    const entries = [await aaveEntry(0, "a", 0n, 5_000_000n)];
    const { holdings, supplied } = state(entries);
    const client = aaveChain(holdings, supplied, true);
    expect((await verifyDropProof(client, proof(entries))).ok).toBe(false);
    expect((await verifyDrop(proof(entries), { client, pinnedRulesHash: dropRulesHash(aaveDrop) })).cleared).toBe(false);
  });
});

describe("a co-hosted Drop", () => {
  const coHost = { name: "Cloud Lab", url: "https://cloud.example.org/lab", release: "Runnable benchmark lab", releaseDigest: "0x" + "ef".repeat(32) };
  const co = parseDropRules({ ...config, id: "gpu-lab-co", coHost }, origin, registry).rules;

  it("names both hosts and releases in the rules, with a fingerprint both verifiers share", () => {
    expect(co.coHost).toMatchObject({ name: "Cloud Lab", release: { title: "Runnable benchmark lab" } });
    expect(dropRulesHash(co)).not.toBe(dropRulesHash({ ...co, coHost: undefined }));
    expect(dropRulesHash({ ...co, coHost: { ...co.coHost!, release: { ...co.coHost!.release, title: "Other" } } })).not.toBe(dropRulesHash(co));
    expect(hostRulesHash(co)).toBe(dropRulesHash(co));
  });

  it("rejects a second host that is the first one again, or has no https page or digest", () => {
    for (const patch of [{ url: config.hostUrl }, { name: config.hostName }, { url: "http://cloud.example.org" }, { releaseDigest: "0x12" }, { release: "" }]) {
      expect(() => parseDropRules({ ...config, coHost: { ...coHost, ...patch } }, origin, registry)).toThrow();
    }
  });

  it("opens for both hosts from the same entries, each checking for itself", async () => {
    const sign = async (i: number, lane: DropLaneKey): Promise<DropEntry> => {
      const wallet = accounts[i]!.address.toLowerCase() as Address;
      return { wallet, lane, signature: await accounts[i]!.signMessage({ message: dropCheckInMessage(co, wallet, lane) }), acceptedAt: 1, acceptedAtBlock: 1500, rawBalance: "50000000", valueUsdMicros: "5000000" };
    };
    const entries = [await sign(0, "a"), await sign(1, "a"), await sign(2, "b"), await sign(3, "b")];
    const proof: DropProof = { rules: co, rulesHash: dropRulesHash(co), hostSignature: null, entries };
    const holdings = Object.fromEntries(entries.map((e) => [e.wallet + ":" + co.lanes[e.lane].tribeId, 5_000_000n]));
    for (const host of ["first", "second"]) {
      expect(await verifyDrop(proof, { client: chain(holdings), pinnedRulesHash: dropRulesHash(co) }), host).toMatchObject({ cleared: true, counts: { a: 2, b: 2 }, problems: [] });
    }
    // a host that pinned the single-host rules does not accept the co-hosted ones
    expect((await verifyDrop(proof, { client: chain(holdings), pinnedRulesHash: dropRulesHash(rules) })).cleared).toBe(false);
  });
});
