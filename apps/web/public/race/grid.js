import { inDraft, soloGrid, stepSolo } from "./cpu.js";
import { drive, finishTime, HZ, newCar } from "./engine.js";

/**
 * @param {number} paint
 * @param {string} difficulty
 */
export function createGrid(paint, difficulty) {
  const player = newCar();
  const rivals = soloGrid(paint, difficulty);
  return { player, rivals, traffic: [...rivals, player] };
}

/**
 * Advance one fixed tick. Each driver sees the updated positions of the cars
 * ahead in the iteration order, so both live play and replay use this order.
 * @param {ReturnType<typeof createGrid>} grid
 * @param {ReturnType<typeof import("./engine.js").buildTrack>} road
 * @param {number} bits
 * @param {(event: string) => void} [effect]
 */
export function stepGrid({ player, rivals, traffic }, road, bits, effect = undefined) {
  const oldZ = player.z;
  const drafting = rivals.some((rival) => inDraft(player, rival));
  drive(player, road, bits, drafting, effect);
  for (const rival of rivals) {
    const prev = rival.z;
    stepSolo(rival, road, traffic);
    if (rival.z >= road.roadEnd) continue;

    const side = Math.abs(rival.x - player.x);
    const dz = rival.z - player.z;
    if (Math.abs(dz) < 4.15 && side < 1.96 && player.bump <= 0) {
      const dir = Math.sign(player.x - rival.x) || 1;
      if (dz >= 1.45 && player.speed > rival.speed) {
        player.speed = Math.max(6, rival.speed * 0.81);
        player.lock = 0.52;
        player.vx = dir * 5.3;
      } else {
        player.vx += dir * 3.5;
        player.speed *= 0.95;
      }
      rival.x = Math.max(-5.55, Math.min(5.55, rival.x - dir * 0.68));
      player.bump = 0.54;
      effect?.("contact");
    }
    if (prev >= oldZ && rival.z < player.z && !rival.passed) {
      rival.passed = true;
      const clean = side < 3.12 && player.bump <= 0;
      player.energy = Math.min(100, player.energy + (clean ? 28 : 12));
      effect?.(clean ? "close-pass" : "pass");
    }
  }
}

/**
 * Only a complete log ending on the first crossing can produce a time.
 * @param {ReturnType<typeof import("./engine.js").buildTrack>} road
 * @param {number} paint
 * @param {string} difficulty
 * @param {string} inputs One lowercase hex control mask per tick.
 * @returns {number | null}
 */
export function replayGrid(road, paint, difficulty, inputs) {
  if (typeof inputs !== "string" || inputs.length > 300 * HZ || !/^[0-9a-f]+$/.test(inputs)) return null;
  const grid = createGrid(paint, difficulty);
  for (let i = 0; i < inputs.length; i++) {
    stepGrid(grid, road, parseInt(inputs[i], 16));
    if (grid.player.z >= road.roadEnd) {
      if (i + 1 !== inputs.length) return null;
      return Math.round(1000 * finishTime(i + 1, grid.player, road.roadEnd));
    }
  }
  return null;
}
