import { afterEach, expect, it, vi } from "vitest";
import { createOnline } from "../../public/race/online.js";

// Drive the real controller, including link replacement, before HTTP results arrive.
function open(href: string) {
  const url = new URL(href);
  const writeText = vi.fn();
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ rows: [] }) }));
  const tabs = ["NVDA", "TSLA", "SNDK", "easy", "medium", "hard", "online"].map((value, i) => ({
    parentElement: { id: i < 3 ? "boardTracks" : "boardLevels" },
    textContent: value, dataset: { level: i < 3 ? undefined : value }, onclick: () => {},
  }));
  function element() {
    return {
      innerHTML: "", textContent: "", onclick: () => {}, setAttribute() {}, focus() {},
      classList: { add() {}, remove() {} }, querySelectorAll: () => tabs, querySelector: () => ({ focus() {} }),
    };
  }
  const elements = new Map<string, ReturnType<typeof element>>();
  const get = (id: string) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id)!;
  };
  vi.stubGlobal("document", { getElementById: get });
  vi.stubGlobal("window", { addEventListener() {} });
  vi.stubGlobal("location", url);
  vi.stubGlobal("history", { replaceState: (_: unknown, title: string, next: URL) => { url.href = next.href; } });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("fetch", fetch);
  const grid = vi.fn();
  const difficulty = { level: "medium", select: vi.fn() };
  createOnline({ course: () => "SNDK", difficulty, grid, panel() {}, garage() {} }).init();
  return { get, url, fetch, writeText, grid, difficulty, select: (v: string) => tabs.find(t => t.textContent === v)!.onclick() };
}
afterEach(() => vi.unstubAllGlobals());

it("keeps TSLA and the chosen level on reopen even with SNDK saved", async () => {
  const first = open("https://example.test/race?ref=visitor#top");
  first.get("leaderboard").onclick();
  first.select("TSLA");
  first.select("hard");
  expect(first.url.href).toBe("https://example.test/race?ref=visitor&army=TSLA&board=1&difficulty=hard#top");
  await first.get("copyBoard").onclick();
  const link = "https://example.test/race?army=TSLA&board=1&difficulty=hard";
  expect(first.writeText).toHaveBeenCalledWith(link);
  const second = open(link);
  expect(second.fetch).toHaveBeenCalledWith("/api/race?course=TSLA&difficulty=hard", expect.anything());
  expect(second.get("sheet").innerHTML).toContain("Race TSLA · Hard");
  expect(second.url.href).toBe(link);
  second.select("online");
  expect(second.url.searchParams.get("difficulty")).toBe("online");
  expect(second.fetch).toHaveBeenLastCalledWith("/api/race?course=TSLA", expect.anything());
  second.get("netBack").onclick();
  expect(second.url.search).toBe("?army=SNDK");
});

it("starts the selected grid without falling back to the garage track", () => {
  const race = open("https://example.test/race?army=SNDK&board=1");
  race.select("TSLA");
  race.select("easy");
  race.get("compete").onclick();
  expect(race.grid).toHaveBeenCalledWith("TSLA");
  expect(race.difficulty.select).toHaveBeenCalledWith("easy");
  expect(race.url.search).toBe("?army=TSLA");
});

it("normalizes invalid selections and leaves a usable link when clipboard access fails", async () => {
  const { get, writeText, url, select } = open("https://example.test/race?board&army=BAD&difficulty=nope&match=1");
  expect(url.search).toBe("?board=1&army=SNDK&difficulty=medium");
  select("easy");
  select("NVDA");
  writeText.mockRejectedValueOnce(new Error("denied"));
  await get("copyBoard").onclick();
  expect(get("netStatus").textContent).toContain("https://example.test/race?army=NVDA&board=1&difficulty=easy");
});
