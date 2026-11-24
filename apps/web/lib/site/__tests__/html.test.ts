import { afterEach, describe, expect, it, vi } from "vitest";

import { getArmies, getMember, getStats, nextWarWindow, pct, rankArmies, signed, usd, utc, type Army } from "../data";
import { esc, html, raw } from "../html";

describe("html", () => {
  it("escapes interpolated values", () => {
    expect(html`<p>${'<script>"x"</script>'}</p>`.value).toBe("<p>&lt;script&gt;&quot;x&quot;&lt;/script&gt;</p>");
  });
  it("keeps nested templates and raw markup", () => {
    expect(html`<ul>${[1, 2].map((n) => html`<li>${n}</li>`)}${raw("<hr>")}</ul>`.value).toBe("<ul><li>1</li><li>2</li><hr></ul>");
  });
  it("drops null, undefined and false", () => {
    expect(html`a${null}b${undefined}c${false}d`.value).toBe("abcd");
    expect(esc("a&b")).toBe("a&amp;b");
  });
});

describe("formatting", () => {
  it("formats dollars, points and percentages", () => {
    expect(usd("1840420000")).toBe("$1,840.42");
    expect(signed(-3)).toBe("−3");
    expect(pct(-155)).toBe("−1.55%");
    expect(pct(null)).toBe("n/a");
  });
  it("finds the next Weekend War", () => {
    const w = nextWarWindow(Date.parse("2026-11-23T10:00:00Z") / 1000);
    expect(utc(w.startAt)).toBe("Fri 27 Nov, 21:00 UTC");
    expect(utc(w.endAt)).toBe("Mon 30 Nov, 00:00 UTC");
    expect(nextWarWindow(w.endAt).label).toBe("2026-12-04");
  });
  it("ranks armies by active holders, then value", () => {
    const army = (id: number, activeMembers: number, v: string): Army => ({ id, ticker: `T${id}`, token: "0x", open: true, members: 0, activeMembers, activeValueUsdMicros: v, snapshotAt: null });
    expect(rankArmies([army(1, 2, "5"), army(2, 3, "1"), army(3, 2, "9")]).map((a) => a.id)).toEqual([2, 3, 1]);
  });
});

describe("indexer availability", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("distinguishes a missing wallet from a failed lookup", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    expect(await getMember("0x1")).toEqual({ member: null, available: true });
    expect(await getMember("0x1")).toEqual({ member: null, available: false });
  });

  it("distinguishes an empty registry from an unavailable indexer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json([])).mockRejectedValue(new Error("offline")));
    expect(await getArmies()).toMatchObject({ available: true, live: false });
    expect(await getArmies()).toMatchObject({ available: false, live: false });
    expect(await getStats()).toBeNull();
  });
});
