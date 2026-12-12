import { HZ, buildTrack, drive, finishTime, newCar } from "./engine.js";

// Bump this on any change to Palm Coast geometry, gates, vehicle state or physics.
// A published leg is never silently run against a new simulation.
export const VERSION = "palm-1";
export const PASS = 2376;
export const LIMIT = 300 * HZ;
export const road = buildTrack(0);

/** Restore from a copy. Never mutate a captain's checkpoint, even on a failed attempt.
 * @param {string} inputs
 * @param {{car: ReturnType<typeof newCar>, ticks: number} | undefined} [start]
 */
export function simulate(inputs, start) {
  const car = start ? { ...start.car } : newCar();
  const end = start ? road.roadEnd : PASS;
  const before = start?.ticks ?? 0;
  if (!inputs || inputs.length + before > LIMIT || /[^0-9a-f]/.test(inputs)) return null;
  for (let tick = 0; tick < inputs.length; tick++) {
    drive(car, road, parseInt(inputs[tick], 16));
    if (car.z < end) continue;
    if (tick + 1 !== inputs.length) return null;
    const ticks = before + tick + 1;
    const seconds = start ? finishTime(ticks, car, road.roadEnd) : ticks / HZ;
    return { car, ticks, ms: Math.round(1000 * seconds) };
  }
  return null;
}
