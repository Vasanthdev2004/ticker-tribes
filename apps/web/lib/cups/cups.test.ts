import { describe, expect, it, vi } from "vitest";
import { stringToHex, verifyMessage, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { scoreCup, type cupClient } from "./chain";
import { checkInMessage, cupHeadline, cupRulesHash, parseCupRules, type CupEntry } from "./rules";

const origin = "https://example.com";
const registry = "0x1111111111111111111111111111111111111111";
const config = {
  id: "nvda-cup", title: "NVDA Cup", blue: "Blue Fans", amber: "Amber Fans",
  ticker: "NVDA", tribeId: 1, opensAtBlock: 50, closesAtBlock: 100,
};
const rules = parseCupRules(config, origin, registry);
const hash = ("0x" + "aa".repeat(32)) as Hex;
const first = "0x2222222222222222222222222222222222222222";
const second = "0x3333333333333333333333333333333333333333";
const entry = (wallet: Address, side: CupEntry["side"]): CupEntry => ({
  wallet, side, signature: "0x1234", admittedAtBlock: 75, admittedAtHash: hash,
});

describe("Cup rules", () => {
  it("rejects invalid windows, unknown stocks, mismatched origin and duplicate team names", () => {
    for (const patch of [
      { closesAtBlock: 50 }, { ticker: "FAKE" }, { amber: "BLUE FANS" }, { tribeId: 0 }, { title: "Line\nbreak" },
    ]) expect(() => parseCupRules({ ...config, ...patch }, origin, registry)).toThrow();
    expect(() => parseCupRules(config, origin + "/elsewhere", registry)).toThrow();
  });

  it("binds a wallet signature to the team, site origin, Cup and closing block", async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    const message = checkInMessage(rules, account.address, "blue");
    const signature = await account.signMessage({ message });
    const verified = (m: string, address = account.address) => verifyMessage({ address, message: m, signature });
    await expect(verified(message)).resolves.toBe(true);
    await expect(verified(checkInMessage(rules, account.address, "amber"))).resolves.toBe(false);
    await expect(verified(checkInMessage(rules, first, "blue"), first)).resolves.toBe(false);
    for (const changed of [
      { ...rules, origin: "https://preview.example.com" },
      { ...rules, id: "second-cup" },
      { ...rules, closesAtBlock: 101 },
    ]) await expect(verified(checkInMessage(changed, account.address, "blue"))).resolves.toBe(false);
    expect(cupRulesHash(JSON.parse(JSON.stringify(rules)))).toBe(cupRulesHash(rules));
  });

  it("shows a tie and distinguishes a zero-qualifier result", () => {
    expect(cupHeadline(rules, { blue: 1, amber: 1 })).toBe("The Cup ends in a tie");
    expect(cupHeadline(rules, { blue: 0, amber: 0 })).toBe("No qualifying wallets");
  });
});

function node({ finalized = 101n, priceAge = 10n, wrongToken = false, wrongChain = false, failWallet = false } = {}) {
  const read = vi.fn(async ({ functionName, args }: { functionName: string; args?: Address[] }) => {
    switch (functionName) {
      case "tribe": return { token: wrongToken ? first : rules.token, feed: rules.feed, ticker: stringToHex("NVDA", { size: 8 }) };
      case "maxPriceAge": return 120n;
      case "latestRoundData": return [1n, 100n, 1000n - priceAge, 1000n - priceAge, 1n];
      case "holdingOf": {
        if (failWallet && args?.[0] === second) throw new Error("RPC unavailable");
        return args?.[0] === first ? [100n, 1_000_000n] : [99n, 999_999n];
      }
      default: throw new Error("Unexpected read");
    }
  });
  const client = {
    getChainId: async () => wrongChain ? 1 : 8453,
    getBlock: async ({ blockTag }: { blockTag?: string }) => ({ number: blockTag === "finalized" ? finalized : 100n, timestamp: 1000n, hash }),
    readContract: read,
  } as unknown as ReturnType<typeof cupClient>;
  return { client, read };
}

describe("Cup settlement", () => {
  it("uses the same closing block for the feed and every wallet, and counts exactly at the threshold", async () => {
    const { client, read } = node();
    const result = await scoreCup(client, rules, [entry(second, "amber"), entry(first, "blue")]);
    expect(result.counts).toEqual({ blue: 1, amber: 0 });
    expect(result.points.map(({ wallet, point }) => ({ wallet, point }))).toEqual([
      { wallet: first, point: 1 }, { wallet: second, point: 0 },
    ]);
    expect(result.blockHash).toBe(hash);
    expect(read).toHaveBeenCalledTimes(5);
    for (const [call] of read.mock.calls) expect(call).toMatchObject({ blockNumber: 100n });
  });

  it("rejects an unfinalized, misconfigured or unavailable snapshot", async () => {
    for (const options of [{ finalized: 99n }, { wrongToken: true }, { wrongChain: true }, { failWallet: true }]) {
      const { client } = node(options);
      await expect(scoreCup(client, rules, [entry(second, "amber")])).rejects.toThrow();
    }
  });

  it("rejects a stale feed even when the roster is empty", async () => {
    const { client } = node({ priceAge: 121n });
    await expect(scoreCup(client, rules, [])).rejects.toThrow("stock price feed");
  });
});
