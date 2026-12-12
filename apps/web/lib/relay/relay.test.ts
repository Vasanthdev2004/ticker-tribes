import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { GET, POST } from "../../app/api/race/relay/route";
import { cpuGrid, advanceGrid } from "../../public/race/cpu.js";
import { drive, finishTime, HZ, newCar } from "../../public/race/engine.js";
import { PASS, road, simulate, VERSION } from "../../public/race/relay-core.js";
import { complete, prepare, publish, view } from "./service";
import { code, leg, message, nextWeekend, relayOrigin, ticketValid } from "./rules";
import { fastest, put, read } from "./store";
import { checkStockAt, cupClient, holdingAt, type CupClient } from "../cups/chain";

vi.mock("../cups/chain", () => ({
  checkStockAt: vi.fn(), holdingAt: vi.fn(), cupClient: vi.fn(), CUP_PUBLIC_RPC: "offline",
}));

// Execute the real migration and SQL locally. No network or configured database is used.
let pg: PGlite;
vi.mock("../db", () => ({ db: { execute: (query: SQL) => {
  const { sql, params } = new PgDialect().sqlToQuery(query);
  return pg.query(sql, params);
} } }));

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
  vi.stubEnv("DATABASE_URL", "");
  vi.mocked(holdingAt).mockResolvedValue([900n, 1000000n]);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  await rm(dir, { recursive: true, force: true });
});

it("never falls back to local files on an unconfigured Vercel worker", async () => {
  vi.stubEnv("VERCEL", "1");
  await expect(view(origin, "a".repeat(24))).rejects.toMatchObject({ status: 503 });
  await expect(prepare(origin, entry, mocked)).rejects.toMatchObject({ status: 503 });
  expect(await readdir(dir)).toEqual([]);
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

it("serves a signed handoff across Vercel requests, keeping replays after board expiry", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("DATABASE_URL", "postgres://test.invalid/relay");
  vi.mocked(cupClient).mockReturnValue(mocked);
  const site = "https://game.example";
  const api = site + "/api/race/relay";
  const post = (data: object, origin = site) => POST(new Request(api, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(data),
  }));
  const get = (id: string, run?: string) => GET(new Request(api + "?id=" + id + (run ? "&run=" + run : "")));
  pg = new PGlite();
  try {
    const ddl = await readFile(new URL("../db/relay.sql", import.meta.url), "utf8");
    await pg.exec(ddl);
    await pg.exec(ddl);
    expect((await get("a".repeat(24))).status).toBe(404);
    expect((await get("bad")).status).toBe(400);
    expect((await post({ action: "prepare", ...entry }, "https://elsewhere.example")).status).toBe(403);
    const ticket = await (await post({ action: "prepare", ...entry })).json();
    expect(ticket.message).toContain(site);
    const publishRequest = { action: "publish", nonce: ticket.nonce, signature: "0x1234", inputs: opening };
    const published = await Promise.all([post(publishRequest), post(publishRequest)]);
    const id = ticket.nonce;
    for (const response of published) expect(await response.json()).toEqual({ id });
    const { pass } = await (await get(id)).json();
    expect(pass.leg).toEqual(leg(opening));
    await expect(view("https://elsewhere.example", id)).rejects.toMatchObject({ status: 404 });
    const attempt = { action: "finish", id, name: "Blue", inputs: tail, ms: 1 };
    const [first, retry] = await Promise.all([post(attempt), post(attempt)]);
    const result = await first.json();
    expect(await retry.json()).toEqual(result);
    expect(result.ms).toBe(ride.total);
    expect(await fastest(site)).toEqual({ captain: entry.name, guest: "Blue", ms: ride.total, id, result: result.id });
    expect(await fastest("https://elsewhere.example")).toBeNull();
    expect(await fastest(site, pass.until)).toBeNull();
    await pg.exec("UPDATE ticker_race_relay SET data = data || '{\"expires\":0}' WHERE kind = 'tickets'");
    await post({ action: "prepare", ...entry });
    expect(await read("tickets", id)).toBeNull();
    expect(await (await get(id, result.id)).json()).toEqual({ pass, result });
    expect((await pg.query("SELECT kind FROM ticker_race_relay")).rows).toHaveLength(3);
    // Faster rows from retired versions or expired passes must never displace the live pair.
    const expired = "e".repeat(24);
    await put("passes", expired, { ...pass, id: expired, until: Date.now() - 1 });
    for (const [char, ref, version] of [["a", expired, VERSION], ["b", id, "retired"], ["c", id, VERSION]] as const) {
      const key = char.repeat(24);
      await put("results", key, { ...result, id: key, pass: ref, version, ms: result.ms + (char === "c" ? 10 : -10) });
    }
    expect(await fastest(site)).toMatchObject({ result: result.id, ms: ride.total });
    expect(await put("results", result.id, { ...result, name: "Changed" })).toEqual(result);
    expect(await readdir(dir)).toEqual([]);
  } finally {
    await pg.close();
  }
}, 30_000);
