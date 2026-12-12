import { expect, it } from "vitest";

import { buildTrack, finishTime, HZ, mask } from "../../public/race/engine.js";
import { createGrid, replayGrid, stepGrid } from "../../public/race/grid.js";

// These reference finishes were recorded with the original browser physics.
it.each([
  { track: 0, difficulty: "easy", ms: 63986 },
  { track: 1, difficulty: "medium", ms: 67595 },
  { track: 2, difficulty: "hard", ms: 80865 },
])("replays a full $difficulty grid lap on track $track", ({ track, difficulty, ms }) => {
  const road = buildTrack(track);
  const grid = createGrid(0, difficulty);
  const { player } = grid;
  const effects: string[] = [];
  let inputs = "";
  while (player.z < road.roadEnd && inputs.length < 300 * HZ) {
    const bits = mask({ left: player.x > 0.5, right: player.x < -0.5, brake: false, nitro: true });
    stepGrid(grid, road, bits, (event) => effects.push(event));
    inputs += bits.toString(16);
  }
  expect(effects).toContain("boost");
  expect(Math.round(1000 * finishTime(inputs.length, player, road.roadEnd))).toBe(ms);
  expect(replayGrid(road, 0, difficulty, inputs)).toBe(ms);
  expect(replayGrid(road, 0, difficulty, inputs.slice(0, -1))).toBeNull();
  expect(replayGrid(road, 0, difficulty, inputs + "0")).toBeNull();
});

it("drafts before moving, then applies contact to both cars and locks boost", () => {
  const road = buildTrack(0);
  const grid = createGrid(2, "hard");
  const rival = grid.rivals[0]!;
  const { player } = grid;
  rival.x = 0;
  stepGrid(grid, road, 0);
  expect(player.drafting).toBe(true);
  expect(player.energy).toBeCloseTo(68 + 13 / HZ);

  Object.assign(rival, { z: player.z + 3, x: -0.5, speed: 30 });
  player.speed = 50;
  const effects: string[] = [];
  stepGrid(grid, road, 0, (event) => effects.push(event));
  expect(effects).toEqual(["contact"]);
  expect(player).toMatchObject({ drafting: false, lock: 0.52, bump: 0.54, vx: 5.3 });
  expect(player.speed).toBeCloseTo(0.81 * rival.speed);
  expect(rival.x).toBeCloseTo(-1.18);
  stepGrid(grid, road, 8, (event) => effects.push(event));
  expect(player.boosting).toBe(false);
  expect(effects).toEqual(["contact"]);
});

it.each([
  { x: 2.5, bonus: 28, kind: "close-pass" },
  { x: 4, bonus: 12, kind: "pass" },
])("awards energy once per rival for a $kind", ({ x, bonus, kind }) => {
  const road = buildTrack(0);
  const grid = createGrid(1, "medium");
  const rival = grid.rivals[0]!;
  const effects: string[] = [];
  grid.player.speed = 50;
  for (let i = 0; i < 2; i++) {
    rival.x = x;
    rival.z = grid.player.z;
    stepGrid(grid, road, 0, (event) => effects.push(event));
  }
  expect(effects).toEqual([kind]);
  expect(grid.player.energy).toBeCloseTo(68 + bonus + (2 * 2.3) / HZ);
});

it("rejects invalid logs and caps replay at five minutes", () => {
  // Brake until the final tick so even the longest valid log finishes precisely.
  const road = { ...buildTrack(0), roadEnd: 0.001 };
  for (const inputs of ["", "?", " ", "A", "4", "4".repeat(300 * HZ) + "8"]) {
    expect(replayGrid(road, 0, "easy", inputs)).toBeNull();
  }
  expect(replayGrid(road, 0, "easy", "4".repeat(300 * HZ - 1) + "8")).toBe(300_000);
});
