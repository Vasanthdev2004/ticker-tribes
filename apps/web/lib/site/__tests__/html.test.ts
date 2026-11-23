import { describe, expect, it } from "vitest";

import { nextWarWindow, pct, rankArmies, signed, usd, utc, type Army } from "../data";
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
