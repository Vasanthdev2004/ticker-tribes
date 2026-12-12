import { drive, finishTime, HZ, mask, newCar, read } from "./engine.js";

// Local, non-contact opponents. Each uses the same controls and fixed steps as
// the human. Their results never become input to the multiplayer API.
const profiles = [
  { name: "Delta", lane: -3.4, pace: 57, reaction: 10, boost: 42 },
  { name: "Rally", lane: 3.4, pace: 49, reaction: 16, boost: 62 },
  { name: "Pivot", lane: -1.7, pace: 42, reaction: 22, boost: 83 },
];

export function cpuGrid(playerPaint) {
  return profiles.map((profile, i) => ({
    ...newCar(), x: profile.lane, name: profile.name, cpu: true,
    paint: (playerPaint + i + 1) % 4, ticks: 0, bits: 0, ms: 0,
  }));
}

function steer(bot, profile, road) {
  const bend = read(road.curves, bot.z + 24);
  const turn = Math.abs(read(road.curves, bot.z + 49));
  const sway = Math.sin(bot.z / 87 + profile.lane);
  let target = profile.lane * 0.70 + sway * 1.25 + bend * 320;
  const gate = road.gates[bot.runningGate];
  if (gate && gate.z - bot.z < 72) {
    if (gate.green) target = gate.x;
    else if (Math.abs(target - gate.x) < 2) target = gate.x > 0 ? 0 : 3;
  }
  // Lead the turn and allow for sideways momentum before switching lanes.
  const error = target - bot.x - bot.vx * 0.28 + bend * bot.speed ** 2 * 0.17;
  const pace = profile.pace + sway * 3 - turn * 2350;
  const boost = turn < 0.001 && bot.energy > profile.boost && Math.abs(bot.x) < 4.6;
  return mask({
    left: error < -0.55, right: error > 0.55,
    brake: !boost && !bot.maxx && bot.speed > pace + 1.5, nitro: boost,
  });
}

/** @param {ReturnType<typeof cpuGrid>} cars */
export function advanceGrid(cars, road, untilTick) {
  cars.forEach((bot, i) => {
    const profile = profiles[i];
    while (!bot.ms && bot.ticks < untilTick) {
      if (bot.ticks % profile.reaction === 0) bot.bits = steer(bot, profile, road);
      drive(bot, road, bot.bits);
      bot.ticks++;
      if (bot.z >= road.roadEnd) {
        bot.ms = Math.round(1000 * finishTime(bot.ticks, bot, road.roadEnd));
        bot.speed = 0;
      }
    }
  });
}

/**
 * Simulate the remaining distance without moving cars during the finish animation.
 * @param {ReturnType<typeof cpuGrid>} cars
 */
export function cpuResults(cars, road) {
  const results = cars.map((car) => ({ ...car }));
  advanceGrid(results, road, 300 * HZ);
  return results;
}
