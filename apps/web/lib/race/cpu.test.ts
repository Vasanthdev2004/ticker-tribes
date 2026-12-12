import { expect, it } from "vitest";

import { advanceGrid, cpuGrid, cpuResults } from "../../public/race/cpu.js";
import { buildTrack, HZ, tracks } from "../../public/race/engine.js";
import { MAX_RACE } from "./rules";

it("gives three labelled CPU rivals their own paint colours", () => {
  for (const paint of [0, 1, 2, 3]) {
    const grid = cpuGrid(paint);
    expect(grid).toHaveLength(3);
    expect(grid.every((r) => r.cpu)).toBe(true);
    expect(new Set([paint, ...grid.map((r) => r.paint)]).size).toBe(4);
  }
});

it.each(tracks.map((t, i) => [t.stock, i] as const))(
  "simulates distinct CPU finishes on %s independently of frame timing",
  (_, index) => {
    const road = buildTrack(index);
    const grid = cpuGrid(1);
    advanceGrid(grid, road, 5 * HZ);
    expect(grid.every((r) => r.speed > 0 && r.z > 0 && !r.ms)).toBe(true);
    expect(new Set(grid.map((r) => r.x)).size).toBe(3);
    const duringRace = structuredClone(grid);
    const results = cpuResults(grid, road);
    expect(grid).toEqual(duringRace);
    expect(results.every((r) => r.ms > 0 && r.ms < MAX_RACE && r.z >= road.roadEnd)).toBe(true);
    expect(new Set(results.map((r) => r.ms)).size).toBe(3);
    for (let s = 6; s <= MAX_RACE / 1000; s++) advanceGrid(grid, road, s * HZ);
    expect(grid).toEqual(results);
  },
);
