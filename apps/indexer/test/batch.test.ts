import { describe, expect, it } from "vitest";
import { decodeCheckpoint } from "../batch/bootstrap";
import { settings } from "../batch/settings";
import { workForRange } from "../batch/sync";
import type { RegistryEvent } from "../batch/base";

const deployment = { start: 101, interval: 3000 };
function log(blockNumber: number, logIndex: number): RegistryEvent {
  return { blockNumber, logIndex, blockHash: "0xab", transactionHash: "0x01", name: "test", args: {} };
}

describe("range sync", () => {
  it("skips empty blocks and aligns ticks to the deployment, not a multiple of 3000", () => {
    expect(workForRange(102, 3100, [], deployment)).toEqual([]);
    expect(workForRange(3101, 6100, [], deployment)).toEqual([[3101, { tick: true, logs: [] }]]);
    expect(workForRange(6101, 6101, [], deployment)).toEqual([[6101, { tick: true, logs: [] }]]);
  });
  it("orders logs within each block before the clock and processes every missed tick", () => {
    const events = [log(115, 0), log(111, 10), log(111, 2)];
    expect(workForRange(102, 121, events, { start: 101, interval: 10 })).toEqual([
      [111, { tick: true, logs: [events[2], events[1]] }],
      [115, { tick: false, logs: [events[0]] }],
      [121, { tick: true, logs: [] }],
    ]);
  });
  it("refuses duplicate logs, invalid or oversized ranges and out-of-range events", () => {
    expect(() => workForRange(101, 105, [log(103, 2), log(103, 2)], deployment)).toThrow(/Duplicate/);
    for (const [a, b] of [[100, 120], [101, 3101], [150, 149]] as const) {
      expect(() => workForRange(a, b, [], deployment)).toThrow(/range/);
    }
    expect(() => workForRange(101, 105, [log(106, 0)], deployment)).toThrow(/outside/);
  });
  it("reads a Base Ponder checkpoint without rounding the compound key", () => {
    const cp = "1795997400" + "8453".padStart(16, "0") + "1013".padStart(16, "0") + "9".repeat(33);
    expect(decodeCheckpoint(cp)).toEqual({ timestamp: 1795997400, number: 1013 });
    for (const invalid of [cp.slice(1), cp.replace("8453", "0001"), "0".repeat(75), cp + "0"]) {
      expect(() => decodeCheckpoint(invalid)).toThrow();
    }
  });
  it("validates schema, network settings and clock before opening the database", () => {
    const env = {
      DATABASE_SCHEMA: "tribes_1", DATABASE_URL: "postgres://localhost/unused",
      RPC_URL: "https://rpc.invalid", REGISTRY_START_BLOCK: "101",
      REGISTRY_ADDRESS: "0x" + "ab".repeat(20),
    };
    expect(settings(env)).toMatchObject({ schema: "tribes_1_batch_v1", tag: "safe", interval: 3000 });
    for (const bad of [
      { DATABASE_SCHEMA: 'a",public' }, { CLOCK_INTERVAL_BLOCKS: "0" }, { REGISTRY_START_BLOCK: "-1" },
      { REGISTRY_ADDRESS: "0x" + "00".repeat(20) }, { RPC_URL: "http://rpc.invalid" },
    ]) expect(() => settings({ ...env, ...bad })).toThrow();
  });
});
