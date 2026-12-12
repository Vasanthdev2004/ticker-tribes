import { readFileSync } from "node:fs";

import { STOCK_TOKENS } from "@ticker-tribes/shared";
import { expect, it } from "vitest";

import { GET } from "../../../app/race/route";
import { homePage2 } from "../home2";
import { html } from "../html";
import { armyPage } from "../pages";
import { warRoomPage } from "../war-room";

const trackTickers = ["NVDA", "TSLA", "SNDK"];
const data = {
  available: false,
  armies: STOCK_TOKENS.map((token, i) => ({
    id: i + 1,
    ticker: token.ticker,
    token: token.address,
    open: true,
    members: 0,
    activeMembers: 0,
    activeValueUsdMicros: "0",
    snapshotAt: null,
  })),
  war: { now: 1796418000, war: null, next: null },
  timeline: null,
  activity: null,
};

it("opens the arcade independently of the indexer and never reflects the query into the page", async () => {
  const response = GET(new Request("https://example.test/race?army=untrusted-input"));
  expect(response.headers.get("content-type")).toContain("text/html");
  const page = await response.text();
  expect(page).not.toContain("untrusted-input");
  expect(page).toContain('aria-label="Back to Ticker Tribes"');
  expect(page).toContain('name="fc:miniapp"');
  expect(page).toContain('id="start"');
  expect(page).toContain('id="multiplayer"');
  expect(page).toContain('id="leaderboard"');
  const game = readFileSync("public/race/game.js", "utf8");
  for (const module of ["engine.js", "online.js"]) {
    expect(game).toContain(`from "./${module}"`);
    expect(readFileSync(`public/race/${module}`).length).toBeGreaterThan(0);
  }
  for (const asset of ["game.js", "game.css", "cover.jpg"]) {
    expect(page).toContain(`/race/${asset}`);
    expect(readFileSync(`public/race/${asset}`).length).toBeGreaterThan(0);
  }
});

it("keeps the game off the homepage bundle and makes it playable from both the homepage and War Room", () => {
  const home = homePage2({ ...data, drops: [], topSoldier: null }).value;
  expect(home).toContain('href="/race"');
  expect(home).toContain("Play 3D race");
  expect(home).toContain('href="/race?match=1">Find a race');
  expect(home).not.toContain("/race/game.js");
  expect(home).not.toContain("/race/game.css");
  expect(warRoomPage({ ...data, wars: null }, html``).value).toContain('href="/race">Race the Weekend');
});

it("only offers course links on armies that have tracks", () => {
  for (const token of STOCK_TOKENS) {
    const page = armyPage({ ...data, token, referrer: null, leaders: null, generals: null }).value;
    expect(page.includes(`href="/race?army=${token.ticker}"`)).toBe(trackTickers.includes(token.ticker));
  }
});
