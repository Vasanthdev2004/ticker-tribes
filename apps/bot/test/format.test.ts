import { describe, expect, it } from "vitest";

import { armiesMessage, dailyReport, esc, pct, rankArmies, recruitUrl, usd, warMessage, warTable } from "../src/format";
import { A1, WAR1, WAR1_END, activity, armies, finalWar, liveWar } from "./fixtures";

const links = { app: "https://tickertribes.example" };

describe("small formatters", () => {
  it("formats 1e-6 dollars", () => {
    expect(usd("408000000")).toBe("$408.00");
    expect(usd("1234567890123")).toBe("$1,234,567.89");
    expect(usd("999")).toBe("$0.00");
  });
  it("formats basis points", () => {
    expect(pct(500)).toBe("+5.00%");
    expect(pct(-155)).toBe("−1.55%");
    expect(pct(0)).toBe("0.00%");
    expect(pct(null)).toBe("n/a");
  });
  it("escapes HTML", () => expect(esc("<b>&")).toBe("&lt;b&gt;&amp;"));
  it("builds recruit links", () => {
    expect(recruitUrl(links, A1)).toBe(`https://tickertribes.example/?ref=${A1}`);
    expect(recruitUrl(links, A1, "NVDA")).toBe(`https://tickertribes.example/army/NVDA?ref=${A1}`);
  });
});

describe("armies", () => {
  it("ranks by active holders, then value", () => {
    expect(rankArmies(armies).map((a) => a.ticker)).toEqual(["NVDA", "TSLA", "META"]);
  });
  it("highlights the adopted army", () => {
    const text = armiesMessage(armies, links, "TSLA");
    expect(text).toContain("<b>TSLA Army</b> ⭐");
    expect(text).toContain("1. <a href=\"https://tickertribes.example/army/NVDA\">NVDA Army</a> · 2 active · $408.00 held");
  });
});

describe("war", () => {
  it("shows the final table and winner", () => {
    const text = warTable(finalWar, links);
    expect(text).toContain("🏆 <b>Weekend War 2026-11-27: final</b>");
    expect(text).toContain("1. TSLA +100 pts · holders +1 · price 0.00%");
    expect(text).toContain("2. NVDA −50 pts · holders −1 · price +5.00%");
    expect(text).toContain("TSLA Army wins.");
  });
  it("shows time left in a live war", () => {
    expect(warTable(liveWar, links, "NVDA", WAR1_END - 3 * 3600)).toContain("live</b> · ends in 3h 0m");
    expect(warTable(liveWar, links, "NVDA")).toContain("<b>NVDA</b>");
  });
  it("counts down to the first war", () => {
    const text = warMessage({ now: WAR1 - 26 * 3600, war: null, next: { id: WAR1, startAt: WAR1, endAt: WAR1_END, label: "2026-11-27" } }, links);
    expect(text).toContain("No war has started yet.");
    expect(text).toContain("Next war starts 2026-11-27 21:00 UTC (in 1d 2h).");
  });
});

describe("dailyReport", () => {
  it("counts the last 24 hours and links defections to Basescan", () => {
    const text = dailyReport(armies, activity, { now: 3000, war: null, next: null }, 500, links);
    expect(text).toContain("Last 24h: 1 enlisted · 1 defection");
    expect(text).toContain('<a href="https://basescan.org/tx/0x02">0x15d3…6a65</a> defected TSLA → NVDA');
  });
  it("includes the live war", () => {
    const text = dailyReport(armies, [], { now: WAR1 + 3600, war: liveWar, next: null }, 0, links);
    expect(text).toContain("⚔️ <b>Weekend War 2026-11-27: live</b>");
  });
});
