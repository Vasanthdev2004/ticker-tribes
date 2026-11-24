import { expect, it } from "vitest";

import { nextWarWindow, type Army, type WarArmy } from "../data";
import { html } from "../html";
import { liveJson, warRoomPage, type WarRoomData } from "../war-room";

const window = nextWarWindow(Date.parse("2026-11-23T10:00:00Z") / 1_000);
const army: Army = {
  id: 1,
  ticker: "NVDA",
  token: "0x",
  open: true,
  members: 4,
  activeMembers: 3,
  activeValueUsdMicros: "406000000",
  snapshotAt: null,
};
const result: WarArmy = {
  tribeId: army.id,
  ticker: army.ticker,
  rank: 1,
  score: 190,
  gained: 3,
  lost: 1,
  active: 4,
  startActive: 2,
  priceMoveBps: -100,
};

function room(): WarRoomData {
  return {
    war: { now: window.startAt - 60, war: null, next: window },
    armies: [army],
    wars: [],
    timeline: [],
    activity: [],
  };
}

it("renders and refreshes the score, both breakdown values, and its timestamp", () => {
  const data = room();
  data.war = {
    now: window.startAt + 3_700,
    next: null,
    war: { ...window, status: "live", baselineAt: window.startAt, scoredAt: window.startAt + 3_600, winnerTribeId: null, armies: [result] },
  };
  const page = warRoomPage(data, html``).value;
  const live = liveJson(data);

  expect(page).toContain('data-war-status="live"');
  expect(page).toContain('data-f="score">+190');
  expect(page).toContain('data-f="holders">+2 net holders');
  expect(page).toContain('data-f="price">−1.00% price');
  expect(page).toContain('datetime="2026-11-27T22:00:00.000Z"');
  expect(live.status).toBe("live");
  expect(live.until).toBe(window.endAt);
  expect(live.parts.phase).toContain("Live");
  expect(live.parts.updated).toContain("27 Nov, 22:00 UTC");
  expect(live.rows[0]).toMatchObject({ score: 190, holders: 2, price: -100, scoreText: "+190", holdersText: "+2 net holders", priceText: "−1.00% price" });
});

it("updates waiting and finalized phases with their own countdown, labels, and history", () => {
  const data = room();
  const waiting = liveJson(data);
  expect(waiting.status).toBe("waiting");
  expect(waiting.until).toBe(window.startAt);
  expect(waiting.rows[0]?.score).toBe(0);

  const war = { ...window, status: "final" as const, baselineAt: window.startAt, scoredAt: window.endAt, winnerTribeId: army.id, armies: [result] };
  const next = nextWarWindow(window.endAt);
  data.war = { now: window.endAt, war, next };
  data.wars = [war];
  const final = liveJson(data);

  expect(final.status).toBe("final");
  expect(final.until).toBe(next.startAt);
  expect(final.parts["clock-label"]).toBe("The next war starts in");
  expect(final.parts["lead-label"]).toBe("Winner");
  expect(final.parts.leader).toContain("NVDA");
  expect(final.parts.history).toContain("2026-11-27");
});

it("distinguishes a successful empty war from unavailable indexer data", () => {
  const data = room();
  data.war = {
    now: window.startAt,
    next: null,
    war: { ...window, status: "live", baselineAt: window.startAt, scoredAt: window.startAt, winnerTribeId: null, armies: [] },
  };
  const empty = liveJson(data);
  expect(empty.rows).toEqual([]);
  expect(empty.parts.empty).toContain("No army scores yet");
  expect(empty.parts.history).toContain("No finished wars yet");
  data.war.war!.armies = [{ ...result, score: 0, gained: 0, lost: 0, priceMoveBps: 0 }];
  const opening = liveJson(data);
  expect(opening.parts.leader).toBe("<small>None yet</small>");
  expect(opening.chart).toContain("Every army is at 0");

  data.war = { ...room().war, available: false };
  data.wars = null;
  data.activity = null;
  data.timeline = null;
  const unavailable = liveJson(data);
  expect(unavailable.status).toBe("unavailable");
  expect(unavailable.rows).toEqual([]);
  expect(unavailable.parts.gained).toBe("—");
  expect(unavailable.parts.timestamp).toBe("—");
  expect(unavailable.parts.history).toContain("temporarily unavailable");
  expect(unavailable.chart).toContain("temporarily unavailable");
  expect(unavailable.feed).toContain("temporarily unavailable");
  expect(warRoomPage(data, html``).value).toContain("Retrying automatically");
});
