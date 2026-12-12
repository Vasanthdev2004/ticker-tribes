import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cpuGrid, advanceGrid } from "../../public/race/cpu.js";
import { drive, finishTime, HZ, newCar } from "../../public/race/engine.js";
import { PASS, road, simulate, VERSION } from "../../public/race/relay-core.js";
import { complete, prepare, publish, view } from "./service";
import { code, leg, message, nextWeekend, relayOrigin, ticketValid } from "./rules";
import { fastest, put, read } from "./store";
import { checkStockAt, holdingAt, type CupClient } from "../cups/chain";

vi.mock("../cups/chain", () => ({
  checkStockAt: vi.fn(), holdingAt: vi.fn(), cupClient: vi.fn(), CUP_PUBLIC_RPC: "offline",
}));

function recordings() {
  const grid = cpuGrid(1);
  grid.forEach((car) => { car.x = 0; });
  const rides = grid.map(() => ({ inputs: "", split: 0, total: 0 }));
  for (let i = 1; i <= HZ * 190 && grid.some(car => !car.ms); i++) {
    const done = grid.map(car => !!car.ms);
    advanceGrid(grid, road, i);
    grid.forEach((car, j) => {
      if (done[j]) return;
      const data = rides[j]!;
      data.inputs += car.bits.toString(16);
      if (!data.split && car.z >= PASS) data.split = i;
      data.total = car.ms;
    });
  }
  return rides;
}
const rides = recordings();
const ride = rides[0]!;
const origin = "http://localhost:3215";
const hash = "0x" + "11".repeat(32);
const opening = ride.inputs.slice(0, ride.split);
const tail = ride.inputs.slice(ride.split);
const entry = { name: "Nova", wallet: "0x" + "12".repeat(20), inputs: opening };
const rpc = {
  getChainId: vi.fn(async () => 8453),
  getBlock: vi.fn(async () => ({ number: 900n, hash, timestamp: 901n })),
  verifyMessage: vi.fn(async () => true),
};
const mocked = rpc as unknown as CupClient;
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "tt-relay-"));
  vi.stubEnv("RELAY_DATA_DIR", dir);
  vi.stubEnv("VERCEL", "");
  vi.mocked(holdingAt).mockResolvedValue([900n, 1000000n]);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true });
});

it("binds a shared pilot to the browser host, ignoring a forwarded host", () => {
  const request = (host: string) => new Request(origin, { headers: { host, "x-forwarded-host": "other.example" } });
  expect(relayOrigin(request("192.168.0.12:3100"))).toBe("http://192.168.0.12:3100");
  expect(relayOrigin(request("[::1]:3100"))).toBe("http://[::1]:3100");
  expect(() => relayOrigin(request("example.net@localhost"))).toThrow(/host/);
});

it("resumes three full physics states on the exact crossing tick with millisecond parity", () => {
  for (const { inputs, split, total } of rides) {
    expect(total).toBeGreaterThan(0);
    const first = leg(inputs.slice(0, split));
    expect(first.car.z).toBeGreaterThanOrEqual(PASS);
    expect(first.ticks).toBe(split);
    expect(simulate(inputs.slice(0, split - 1))).toBeNull();
    expect(simulate(inputs.slice(0, split + 1))).toBeNull();
    const restored = JSON.parse(JSON.stringify(first));
    const finish = leg(inputs.slice(split), restored);
    expect(finish.ms).toBe(total);
    const car = newCar();
    for (const bit of inputs) drive(car, road, parseInt(bit, 16));
    expect(finish.car).toEqual(car);
    expect(finish.ms).toBe(Math.round(1000 * finishTime(inputs.length, car, road.roadEnd)));
    expect(restored).toEqual(first);
  }
  expect(road.roadEnd).toBe(3672);
  expect(road.gates.find(g => g.hour === 36)).toMatchObject({ x: 0, green: true, z: 2592 });
  expect(road.gates.find(g => g.hour === 42)).toMatchObject({ change: 42, green: true, z: 3024 });
});

async function createPass() {
  const ticket = await prepare(origin, entry, mocked);
  const data = { ...ticket, inputs: opening, signature: "0x1234" };
  const { id } = await publish(origin, data, mocked);
  expect(await publish(origin, data, mocked)).toEqual({ id });
  expect(rpc.verifyMessage).toHaveBeenCalledWith({ address: entry.wallet, message: ticket.message, signature: data.signature, blockNumber: 900n });
  return id;
}

it("serves independent copies hours later, excludes waiting and publishes a retry exactly once", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
  const id = await createPass();
  const saved = await view(origin, id);
  expect(saved.pass.proof.valueUsdMicros).toBe("1000000");
  expect(saved.pass.proof.message).toBe(message(saved.pass.proof));
  expect(saved.pass.until).toBe(Date.parse("2026-12-18T21:00:00Z"));
  vi.setSystemTime(Date.now() + 7200000);
  const [one, two] = await Promise.all([view(origin, id), view(origin, id)]);
  one.pass.leg.car.energy = -42;
  expect(two).toEqual(saved);
  const cmd = { name: "Blue", id, inputs: tail, ms: 1, car: { z: 9999 } };
  const [a,b,c] = await Promise.all([complete(origin, cmd), complete(origin, cmd), complete(origin, { ...cmd, name: "Red" })]);
  expect(a).toEqual(b);
  expect(a.id).not.toBe(c.id);
  expect((await readdir(join(dir,"results"))).length).toBe(2);
  expect(a.ms).toBe(ride.total);
  expect(a.ms).toBe(saved.pass.leg.ms + a.split);
  expect((await view(origin, id, a.id)).result).toEqual(a);
  expect((await view(origin, id)).pass).toEqual(saved.pass);
  expect(await fastest(origin)).toMatchObject({ ms: a.ms, captain: "Nova" });
  expect(await fastest(origin, saved.pass.until)).toBeNull();
  expect(await fastest("https://another.example")).toBeNull();
  expect(nextWeekend(saved.pass.until)).toBe(saved.pass.until + 7 * 86400000);
  await expect(complete(origin, { ...cmd, inputs: tail + "0" })).rejects.toThrow(/crossing/);
  await expect(complete(origin, { ...cmd, name: "<script>" })).rejects.toThrow(/letters/);
});

it("binds the captain to the block, nonce, drive, wallet, origin and expiry", async () => {
  const { nonce } = await prepare(origin, entry, mocked);
  const t = (await read("tickets", nonce))!;
  expect(message(t)).toContain(nonce);
  expect(message(t)).toContain(origin);
  expect(message(t)).toContain("NVDAc");
  expect(checkStockAt).toHaveBeenCalledWith(rpc, expect.objectContaining({ tribeId: 1 }), 900n, 901n);
  expect(() => ticketValid(t, origin, opening, t.expires)).toThrow(/expired/);
  const cmd = { nonce, signature: "0xab", inputs: opening };
  await expect(publish(origin, { ...cmd, inputs: opening + "a" }, mocked)).rejects.toThrow(/different drive/);
  await expect(publish("https://wrong.example", cmd, mocked)).rejects.toThrow(/different drive/);
  rpc.verifyMessage.mockResolvedValueOnce(false);
  await expect(publish(origin, cmd, mocked)).rejects.toThrow(/signature/);
  rpc.getBlock.mockResolvedValueOnce({ number: 899n, hash, timestamp: 890n });
  await expect(publish(origin, cmd, mocked)).rejects.toThrow(/finalized/);
  vi.mocked(holdingAt).mockResolvedValueOnce([5n, 999999n]);
  await expect(publish(origin, cmd, mocked)).rejects.toThrow(/NVDAc/);
  expect(await read("passes", nonce)).toBeNull();
});

it("rejects incomplete, malformed and retired invitations", async () => {
  expect(() => code("../other")).toThrow();
  expect(() => leg("x".repeat(5))).toThrow();
  expect(() => leg("0".repeat(36001))).toThrow();
  const id = await createPass();
  const {pass} = await view(origin,id);
  const other = "a".repeat(24);
  await put("passes", other, { ...pass, id: other, proof: { ...pass.proof, version: VERSION + "-retired" } });
  await expect(view(origin,other)).rejects.toThrow(/retired/);
  await expect(view(origin,id,"b".repeat(24))).rejects.toThrow(/belong/);
});
