import { describe, expect, it } from "vitest";

import { duePosts } from "../src/schedule";
import { WAR1, WAR1_END, finalWar, liveWar } from "./fixtures";

const at = (iso: string) => Date.parse(iso) / 1000;
const noWar = { now: 0, war: null, next: null };
const keys = (now: number, war = noWar as Parameters<typeof duePosts>[1], posted: string[] = []) =>
  duePosts(now, war, new Set(posted)).map((p) => p.key);

describe("duePosts", () => {
  it("posts the daily report from 14:30 UTC, once", () => {
    expect(keys(at("2026-11-25T14:29:00Z"))).toEqual([]);
    expect(keys(at("2026-11-25T14:30:00Z"))).toEqual(["daily:2026-11-25"]);
    expect(keys(at("2026-11-25T20:00:00Z"), noWar, ["daily:2026-11-25"])).toEqual([]);
  });

  it("announces the war once the indexer has the baseline", () => {
    const w = { now: WAR1 + 600, war: liveWar, next: null };
    expect(keys(WAR1 + 600, w, ["daily:2026-11-27"])).toEqual([`war-start:${WAR1}`]);
    // Friday's daily report is still due if it was not sent at 14:30.
    expect(keys(WAR1 + 600, w)).toEqual([`war-start:${WAR1}`, "daily:2026-11-27"]);
  });

  it("posts live scores instead of the daily report on Saturday and Sunday", () => {
    const sat = at("2026-11-28T15:00:00Z");
    expect(keys(sat, { now: sat, war: liveWar, next: null }, [`war-start:${WAR1}`])).toEqual([`war-live:${WAR1}:2026-11-28`]);
    expect(keys(sat, { now: sat, war: liveWar, next: null }, [`war-start:${WAR1}`, `war-live:${WAR1}:2026-11-28`])).toEqual([]);
  });

  it("posts the final report once the war is final", () => {
    const mon = WAR1_END + 900;
    expect(keys(mon, { now: mon, war: finalWar, next: null })).toEqual([`war-final:${WAR1}`]);
    expect(keys(mon, { now: mon, war: finalWar, next: null }, [`war-final:${WAR1}`])).toEqual([]);
  });

  it("does not announce an old result to a freshly started bot", () => {
    const thu = WAR1_END + 3 * 86_400 + 15 * 3600; // Thu Dec 3, 15:00 UTC
    expect(keys(thu, { now: thu, war: finalWar, next: null })).toEqual(["daily:2026-12-03"]);
  });
});
