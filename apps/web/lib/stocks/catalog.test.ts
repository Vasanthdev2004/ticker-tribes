import { afterEach, expect, it, vi } from "vitest";
import { EXPANSION_STOCKS, FOUNDING_STOCKS, type StockToken } from "@ticker-tribes/shared";
import type { Army } from "../site/data";
import { buildDirectory, fetchListings, getVoteEligibility } from "./catalog";
import { searchStocks } from "./directory";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("../site/data", () => ({ COMPANY: {}, getRegistryArmies: async () => [row(FOUNDING_STOCKS[0]!, 1)] }));
const intel = EXPANSION_STOCKS.find(s => s.ticker === "INTC")!;
const nvda = FOUNDING_STOCKS[0]!;
const address = "0xb2" + "1".repeat(38);
const other = { name: "Berkshire Hathaway", symbol: "BRK.Bc", contract_address: address };
const item = { name: other.name, symbol: other.symbol, address, icon: null, hasSupply: false };

function row(t: StockToken, id: number): Army {
  return { id, ticker: t.ticker, token: t.address, open: true, members: 0, activeMembers: 0, snapshotAt: 2, activeValueUsdMicros: "0" };
}

afterEach(() => vi.unstubAllGlobals());

it("paginates the Coinbase catalog and only exposes usable B20 records and trusted icons", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ tokens: [other], next_page_token: "page +2" }))
    .mockResolvedValueOnce(Response.json({ tokens: [
      { ...other, contract_address: address.toUpperCase(), icon_url: "https://bad.example/a" },
      { ...other, symbol: "bad<script>" }, { ...other, contract_address: "0x12" }, null,
    ] }));
  expect(await fetchListings(request)).toEqual([item]);
  expect(request.mock.calls[1]![0].searchParams.get("page_token")).toBe("page +2");
});

it("never accepts a partial snapshot or a repeated cursor", async () => {
  const request = vi.fn(async () => Response.json({ tokens: [other], next_page_token: "one" }));
  await expect(fetchListings(request)).rejects.toThrow("pagination");
  expect(request).toHaveBeenCalledTimes(2);
  await expect(fetchListings(async () => Response.json({ tokens: [] }))).rejects.toThrow();
  await expect(fetchListings(async () => new Response(null, { status: 503 }))).rejects.toThrow();
});

it("keeps every unique contract and never confuses a matching symbol with a registered stock", () => {
  const { stocks } = buildDirectory([{ ...item, symbol: nvda.symbol }], [row(nvda, 1)]);
  expect(stocks.find(s => s.address === address)).toMatchObject({ status: "upcoming", army: null });
  expect(stocks.find(s => s.address === nvda.address)).toMatchObject({ status: "active", holders: 0 });
  expect(stocks.filter(s => s.shortlisted).map(s => s.symbol)).toEqual(["ANTc", "CRCLc", "INTCc"]);
});

it("handles partial activation out of catalog order, closed armies and outages", () => {
  const { stocks } = buildDirectory(null, [{ ...row(nvda, 1), open: false }, row(intel, 11)]);
  expect(stocks.find(s => s.address === intel.address)).toMatchObject({ status: "active", army: "INTC", shortlisted: false });
  expect(stocks.find(s => s.address === nvda.address)?.status).toBe("closed");
  const offline = buildDirectory(null, null);
  expect(offline.stocks.every(s => s.status === "unavailable")).toBe(true);
  expect(offline.catalogAvailable).toBe(false);
});

it("searches by company, token symbol, address or underlying ticker and keeps active armies out of the poll", () => {
  const { stocks } = buildDirectory([item], [row(nvda, 1)]);
  const ballot = { counts: { [address]: 2, [nvda.address]: 3 }, choice: address };
  for (const q of ["berkshire", "BRK.Bc", " $brk.b ", address, ""]) {
    expect(searchStocks(stocks, q, "all", "votes", ballot)[0]?.address).toBe(address);
  }
  expect(searchStocks(stocks, "NVDA", "upcoming", "featured", null)).toEqual([]);
  expect(searchStocks(stocks, "", "active", "featured", null).map(s => s.symbol)).toEqual(["NVDAc"]);
});

it("checks eligibility on the server and treats missing data separately from an invalid choice", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ tokens: [other] }));
  expect(await getVoteEligibility(address)).toBe("eligible");
  expect(await getVoteEligibility(nvda.address)).toBe("ineligible");
  expect(await getVoteEligibility(intel.address)).toBe("eligible");
  expect(await getVoteEligibility("0xb2" + "2".repeat(38))).toBe("ineligible");
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  expect(await getVoteEligibility(address)).toBe("unavailable");
});
