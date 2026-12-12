import { expect, it, vi } from "vitest";

import { html } from "../html";
import { navigation } from "../navigation";
import { shell2 } from "../shell2";

it("keeps the same primary destinations on home, data and wallet routes", () => {
  const expected = ["/#armies", "/stocks", "/war", "/race", "/drops", "/ranks", "/proof"];
  for (const path of ["/", "/war", "/army/AAPL", "/account", "/cups", "/drops/demo", "/proof"]) {
    const { primary, more } = navigation(path, false);
    expect(primary.map(link => {
      const url = new URL(link.href, "https://local.test" + path);
      return url.pathname + url.hash;
    })).toEqual(expected);
    expect(more.map(link => link.label)).toEqual(["Stockholder Cups", "Stats", "Questions"]);
    expect(more.some(x => x.href.includes("relay"))).toBe(false);
  }
  expect(navigation("/relay", true).more.find(x => x.current)?.href).toBe("/race?relay=start");
});

it("identifies the current section for nested routes, ignoring query parameters", () => {
  for (const [path, label] of [
    ["/army/NVDA?ref=0xabc", "Armies"], ["/account?army=NVDA", "Armies"], ["/stocks?q=ANT", "Stocks"],
    ["/war/match?a=META&b=SNDK", "Weekend War"], ["/drops/test", "Drops"],
    ["/ranks", "Ranks"], ["/proof", "Proof"], ["/stats", "Stats"], ["/cups/id", "Stockholder Cups"],
  ]) {
    const { primary, more } = navigation(path, true);
    expect([...primary, ...more].filter(x => x.current).map(x => x.label)).toEqual([label]);
  }
});

it("serves matching brand, mobile menu, theme and local fonts on every HTML layout", () => {
  for (const home of ["/", ""] as const) {
    const page = shell2({ home, title: "Test", description: "", path: home ? "/war/match" : "/" },
      html`<main id="top"></main>`, undefined, !!home).value;
    expect(page).toContain('class="v2-brand" href="/"><img src="/tribes/favicon.svg"');
    expect(page).toContain('href="/tribes/navigation.css"');
    expect(page).not.toContain("fonts.googleapis.com");
    expect(page.match(/data-theme-toggle aria-label/g)).toHaveLength(1);
    const menu = page.split('<details class="tt-directory">')[1]!.split("</details>")[0]!;
    expect(menu).toContain('href="/proof"');
    expect(menu).toContain('href="/stats"');
    expect(menu).toContain('href="/cups"');
    if (home) expect(menu).toContain('href="/war" aria-current="page"');
  }
});

vi.mock("@/lib/site/data", () => ({
  getCurrentWar: async () => ({ war: { status: "live", id: 1796418000 } }),
  nextWarWindow: () => ({ id: 1797022800 }),
}));
vi.mock("@/lib/site/html", () => import("../html"));
vi.mock("@/lib/site/match", () => import("../match"));

it("resolves the matchup weekend without navigating away from the current deployment", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://public.example");
  try {
    const { GET } = await import("../../../app/war/match/route");
    const ref = "0x" + "a".repeat(40);
    const response = await GET(new Request("http://localhost:3100/war/match?a=NVDA&b=TSLA&ref=" + ref));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3100/war/match?war=1796418000&a=NVDA&b=TSLA&ref=" + ref,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});
