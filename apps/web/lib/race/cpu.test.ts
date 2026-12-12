import { expect, it } from "vitest";

import { advanceGrid, cpuGrid, cpuResults, inDraft, soloGrid, stepSolo } from "../../public/race/cpu.js";
import { buildTrack, drive, finishTime, HZ, newCar, tracks } from "../../public/race/engine.js";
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
    const grid = cpuGrid(1, "hard");
    advanceGrid(grid, road, 5 * HZ);
    expect(grid.every((r) => r.speed > 0 && r.z > 0 && !r.ms)).toBe(true);
    expect(new Set(grid.map((r) => r.x)).size).toBe(3);
    const duringRace = structuredClone(grid);
    const results = cpuResults(grid, road);
    expect(grid).toEqual(duringRace);
    expect(results.every((r) => r.ms > 0 && r.ms < MAX_RACE && r.z >= road.roadEnd)).toBe(true);
    expect(new Set(results.map((r) => r.ms)).size).toBe(3);
    // The leader needs to sustain a lap average above the 57 m/s unboosted limit.
    expect(Math.min(...results.map((r) => r.ms))).toBeLessThan((1000 * road.roadEnd) / 60);
    expect(results.every((r) => r.maxxes > 0)).toBe(true);
    for (let s = 6; s <= MAX_RACE / 1000; s++) advanceGrid(grid, road, s * HZ);
    expect(grid).toEqual(results);
  },
);

it("keeps solo grid colours and starting positions distinct from the player", () => {
  for (let paint = 0; paint < 6; paint++) {
    const field = soloGrid(paint);
    expect(field.map((car) => car.z)).toEqual([12, 15, 25, 29, 40]);
    expect(new Set([paint, ...field.map((car) => car.paint)]).size).toBe(6);
  }
});

it.each(tracks.map((track, i) => [track.stock, i] as const))(
  "runs a competitive solo field using player physics on %s",
  (_, index) => {
    const road = buildTrack(index);
    const field = soloGrid(0, "hard");
    const leader = field[field.length - 1]!;
    const replay = { ...newCar(), x: leader.x, z: leader.z };
    const finishes: number[] = [];
    let overlap = false;
    for (let tick = 1; tick <= 130 * HZ && finishes.length < field.length; tick++) {
      const replaying = leader.z < road.roadEnd;
      for (const car of field) {
        const before = car.z;
        stepSolo(car, road, field);
        if (before < road.roadEnd && car.z >= road.roadEnd) {
          finishes.push(finishTime(tick, car, road.roadEnd));
        }
      }
      if (replaying) drive(replay, road, leader.bits, leader.drafting);
      for (let i = 1; i < field.length; i++) {
        const a = field[i]!;
        for (let j = 0; j < i; j++) {
          const b = field[j]!;
          if (Math.abs(a.z - b.z) < 4.15 && Math.abs(a.x - b.x) < 1.96) overlap = true;
        }
      }
    }
    expect(overlap).toBe(false);
    expect(finishes).toHaveLength(5);
    expect(finishes[1]).toBeLessThan(road.roadEnd / 57);
    expect(finishes[4]).toBeGreaterThan(road.roadEnd / 57);
    expect(leader.maxxes).toBeGreaterThan(0);
    expect(leader.z).toBeGreaterThan(road.roadEnd + 10);
    expect(finishTime(leader.ticks, replay, road.roadEnd)).toBeCloseTo(finishes[0]!, 6);
  },
);

it("drafts behind a nearby driver without changing that driver's state", () => {
  const road = buildTrack(0);
  const bot = soloGrid(0)[0]!;
  const player = Object.freeze({ ...newCar(), z: bot.z + 20, x: bot.x });
  expect(inDraft(player, bot)).toBe(false);
  expect(inDraft(bot, { ...player, x: 0 })).toBe(false);
  stepSolo(bot, road, [bot, player]);
  expect(bot.drafting).toBe(true);
});

it("uses Medium by default and ignores invalid saved difficulty", () => {
  expect(cpuGrid(1)).toEqual(cpuGrid(1, "medium"));
  expect(soloGrid(1, "unrecognised")).toEqual(soloGrid(1, "medium"));
});

it.each(tracks.map((track, i) => [track.stock, i] as const))(
  "keeps solo and matchmaking rivals progressively faster on %s",
  (_, index) => {
    const road = buildTrack(index);
    let previous: number[] | undefined;
    for (const level of ["easy", "medium", "hard"]) {
      const field = soloGrid(0, level);
      const times = new Map<string, number>();
      for (let tick = 1; tick <= 160 * HZ && times.size < field.length; tick++) {
        for (const car of field) {
          stepSolo(car, road, field);
          if (!times.has(car.name) && car.z >= road.roadEnd) {
            times.set(car.name, finishTime(tick, car, road.roadEnd));
          }
        }
      }
      expect(times.size).toBe(5);
      const publicCars = cpuResults(cpuGrid(0, level), road);
      const current = [
        ...field.map((car) => times.get(car.name)!),
        ...publicCars.map((car) => car.ms / 1000),
      ];
      expect(current.every((t) => t > 0 && t < MAX_RACE / 1000)).toBe(true);
      if (previous) {
        for (const [i, time] of current.entries()) expect(time).toBeLessThan(previous[i]!);
      }
      previous = current;
    }
  },
);
