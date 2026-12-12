import { FOUNDING_STOCKS, tokenByTicker } from "@ticker-tribes/shared";
import { afterEach, expect, it, vi } from "vitest";

import { getArmies, getRegistryArmies, type Army } from "../data";
import { armyPage } from "../pages";
import { ranksPage } from "../ranks";
import { chartSvg, feed } from "../war-room";

vi.mock("@/lib/site/data", () => import("../data"));
vi.mock("@/lib/site/html", () => import("../html"));
vi.mock("@/lib/site/pages", () => import("../pages"));
vi.mock("@/lib/site/match", () => import("../match"));
vi.mock("@/lib/relay/store", () => ({ fastest: vi.fn() }));
vi.mock("@/lib/relay/config", () => import("../../relay/config"));
vi.mock("@/lib/relay/rules", () => ({ relayOrigin: vi.fn() }));

function army(ticker: string, id: number, open = true): Army {
  return { id, ticker, token: tokenByTicker(ticker)!.address, open, members: 0, activeMembers: 0, activeValueUsdMicros: "0", snapshotAt: null };
}
const intel = army("INTC", 11);
const ant = army("ANT", 12, false);
const nvda = army("NVDA", 1);
const roster = [nvda, intel, ant];

afterEach(() => vi.unstubAllGlobals());

it("lists the fastest relay and replay on the deployed NVDA page", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("DATABASE_URL", "postgres://test.invalid/relay");
  try {
    const { GET } = await import("../../../app/army/[ticker]/route");
    const { fastest } = await import("@/lib/relay/store");
    const { relayOrigin } = await import("@/lib/relay/rules");
    vi.mocked(relayOrigin).mockReturnValueOnce("https://test.example");
    vi.mocked(fastest).mockResolvedValueOnce({ id: "a".repeat(24), result: "b".repeat(24), captain: "Ace", guest: "Sky", ms: 67890 });
    vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/armies") ? roster
      : url.endsWith("/wars/current") ? { now: 1, war: null, next: null } : []));
    const response = await GET(new Request("https://test.example/army/NVDA"), { params: { ticker: "NVDA" } });
    expect(fastest).toHaveBeenCalledWith("https://test.example");
    expect(response.headers.get("cache-control")).toContain("no-store");
    const html = await response.text();
    expect(html).toContain("67.890 s");
    expect(html).toContain("/race?relay=" + "a".repeat(24) + "&amp;run=" + "b".repeat(24));
  } finally { vi.unstubAllEnvs(); }
});

it("keeps registry IDs, actual activations and closed rows when indexer order changes", async () => {
  vi.stubGlobal("fetch", async () => Response.json([ant, nvda, intel]));
  expect(await getRegistryArmies()).toEqual(roster);
  expect(await getArmies()).toEqual({ armies: roster, available: true, live: true });
});

it("drops unreviewed contracts, mismatches and conflicting registry IDs or tickers", async () => {
  vi.stubGlobal("fetch", async () => Response.json([
    { ...intel, ticker: "NVDA" }, { ...intel, token: "0x" + "b".repeat(40) }, { ...intel, feed: "0x" + "c".repeat(40) },
    { ...intel, id: 65536 }, { ...intel, id: 0 }, { ...intel, open: "yes" },
    nvda, { ...nvda, id: 5 }, ant, army("CRCL", ant.id), intel,
  ]));
  expect(await getRegistryArmies()).toEqual([intel]);
});

it("does not invent registry rows or make future armies selectable during an outage", async () => {
  vi.stubGlobal("fetch", async () => Response.json([]));
  expect((await getArmies()).armies).toEqual([]);
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  expect(await getRegistryArmies()).toBeNull();
  const { armies, available } = await getArmies();
  expect(available).toBe(false);
  expect(armies.map(a => a.ticker)).toEqual(FOUNDING_STOCKS.map(t => t.ticker));
  expect(armies.every(a => a.snapshotAt === null)).toBe(true);
});

it("does not offer a join action for a closed army", () => {
  const page = armyPage({
    token: tokenByTicker(ant.ticker)!, armies: roster, available: true, leaders: [], generals: [],
    activity: [], war: { now: 1, war: null, next: null }, referrer: null,
  }).value;
  expect(page).toContain("Anthropic stock as ANTc");
  expect(page).toContain("Enlistment is currently closed");
  expect(page).not.toContain("/account?army=ANT");
});

it("redirects an unregistered expansion army and its matchup to the directory with attribution", async () => {
  const ref = "0x" + "b".repeat(40);
  const origin = "https://test.example";
  const { GET: armyRoute } = await import("../../../app/army/[ticker]/route");
  const { GET: matchRoute } = await import("../../../app/war/match/route");
  vi.stubGlobal("fetch", async (url: string) => Response.json(url.endsWith("/armies") ? roster : {}));
  const armyResponse = await armyRoute(new Request(`${origin}/army/CRCL?ref=${ref}`), { params: { ticker: "CRCL" } });
  const matchResponse = await matchRoute(new Request(`${origin}/war/match?war=123&a=NVDA&b=CRCL&ref=${ref}`));
  for (const response of [armyResponse, matchResponse]) {
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`${origin}/stocks?q=CRCL&ref=${ref}`);
  }
});

it("matches rank rows, activity and chart labels to out-of-order additions", () => {
  const account = "0x" + "a".repeat(40);
  const page = ranksPage({ armies: roster, soldiers: [
    { account, tribeId: 11, active: true, currentStreak: 5, longestStreak: 5, recruitCount: 0, firstEnlistedAt: 4 },
  ] }).value;
  expect(page).toContain('href="/army/INTC">INTC</a>');
  expect(feed([{
    id: "1", account, kind: "defect", fromTribeId: 12, toTribeId: 11, valueUsdMicros: null, txHash: "0x", timestamp: 1,
  }], 10, roster).value).toContain("defected from ANT to <b>INTC</b>");
  const chart = chartSvg({ now: 50, next: null, war: {
    id: 1, startAt: 1, endAt: 100, label: "Round", status: "live", baselineAt: 1, scoredAt: 50, winnerTribeId: null,
    armies: [{ ticker: "INTC", tribeId: 11, rank: 1, score: 10, gained: 0, lost: 0, active: 0, startActive: 0, priceMoveBps: 100 }],
  } }, [{ at: 50, tribeId: 11, rank: 1, score: 10, active: 0 }]);
  expect(chart.value).toContain(">INTC</text>");
});
