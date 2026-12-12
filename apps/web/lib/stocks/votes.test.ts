import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GET, POST } from "../../app/api/stocks/votes/route";
import { getVoteEligibility } from "./catalog";
import { db } from "../db";

vi.mock("./catalog", () => ({ getVoteEligibility: vi.fn() }));
vi.mock("../db", () => ({ db: { execute: vi.fn() } }));

const url = "https://example.test/api/stocks/votes";
const first = "0x" + "ab".repeat(20);
const second = "0x" + "cd".repeat(20);
const empty = { counts: {}, choice: null };
const read = (cookie = "") => GET(new NextRequest(url, { headers: { cookie } }));
function write(cookie: string, choice: unknown, options: Record<string, string> = {}) {
  return POST(new NextRequest(url, {
    method: "POST", body: JSON.stringify({ choice }),
    headers: { cookie, origin: new URL(url).origin, "content-type": "application/json", ...options },
  }));
}
async function browser() {
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=strict/i);
  expect(cookie).toMatch(/Secure/);
  return cookie.split(";")[0];
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "stock-votes-"));
  vi.stubEnv("STOCK_VOTES_DIR", dir);
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("SESSION_SECRET", "");
  vi.mocked(getVoteEligibility).mockResolvedValue("eligible");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  await rm(dir, { recursive: true, force: true });
});

it("counts distinct browsers, replaces choices, and allows withdrawal during an outage", async () => {
  const a = await browser();
  const b = await browser();
  expect(a).not.toBe(b);
  expect(await (await read(a)).json()).toEqual(empty);
  for (const cookie of [a, a, b]) expect((await write(cookie, first.toUpperCase())).status).toBe(200);
  expect(getVoteEligibility).toHaveBeenCalledWith(first);
  expect(await (await read()).json()).toEqual({ counts: { [first]: 2 }, choice: null });
  expect(await (await write(a, second)).json()).toEqual({ counts: { [first]: 1, [second]: 1 }, choice: second });
  expect((await (await read(b)).json()).choice).toBe(first);
  vi.mocked(getVoteEligibility).mockResolvedValue("unavailable");
  expect((await write(a, first)).status).toBe(503);
  expect((await (await read(a)).json()).choice).toBe(second);
  for (let i = 0; i < 2; i++) {
    expect(await (await write(a, null)).json()).toEqual({ counts: { [first]: 1 }, choice: null });
  }
});

it("keeps one ballot after simultaneous changes and persists across route requests", async () => {
  const a = await browser();
  const b = await browser();
  const writes = await Promise.all([write(a, first), write(a, second), write(b, first)]);
  expect(writes.map(r => r.status)).toEqual([200, 200, 200]);
  const { counts, choice } = await (await read(a)).json();
  expect([first, second]).toContain(choice);
  expect((counts[first] ?? 0) + (counts[second] ?? 0)).toBe(2);
  expect(await readdir(dir)).toHaveLength(2);
});

it("rejects unknown, active and malformed choices, missing cookies and cross-origin posts", async () => {
  const a = await browser();
  expect((await write("", first)).status).toBe(428);
  expect((await write(a, first, { origin: "https://other.test" })).status).toBe(403);
  expect((await write(a, first, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await write(a, first, { "content-type": "text/plain" })).status).toBe(400);
  for (const bad of ["batch", "", 1, {}, [first], undefined, "X".repeat(300)]) {
    expect((await write(a, bad)).status).toBe(400);
  }
  expect(getVoteEligibility).not.toHaveBeenCalled();
  vi.mocked(getVoteEligibility).mockResolvedValue("ineligible");
  expect((await write(a, first)).status).toBe(409);
  expect(await (await read(a)).json()).toEqual(empty);
});

it("only accepts sealed identities when a secret is configured", async () => {
  const raw = await browser();
  vi.stubEnv("SESSION_SECRET", "test-only".repeat(5));
  const sealed = await browser();
  expect((await write(raw, first)).status).toBe(428);
  expect((await write(sealed, first)).status).toBe(200);
  expect((await (await read(sealed)).json()).choice).toBe(first);
});

it("never falls back to local files in production or when the database refuses writes", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect((await read()).status).toBe(503);
  vi.stubEnv("SESSION_SECRET", "test-only".repeat(5));
  const execute = vi.mocked(db.execute);
  execute.mockResolvedValueOnce({ rows: [] } as never);
  const key = await browser();
  execute.mockResolvedValueOnce({ rows: [{ accepted: false }] } as never);
  expect((await write(key, first)).status).toBe(429);
  execute.mockRejectedValue(new Error("internal database error"));
  const result = await write(key, first);
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("internal");
  expect(await readdir(dir)).toHaveLength(0);
});
