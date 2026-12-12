import { drive, finishTime, HZ, mask, newCar, padLane, read, roadW, step } from "./engine.js";

const drivers = [
  { name: "Delta", lane: -3.4 },
  { name: "Rally", lane: 3.4 },
  { name: "Pivot", lane: -1.7 },
  { name: "Apex", lane: 2.45 },
  { name: "Float", lane: -3.65 },
];

// The same five drivers move down the pace table together. The field stays
// staggered on each setting, with the sharpest two profiles exclusive to Hard.
// Reaction is in ticks, vision in metres and braking pace in metres per second.
const profiles = [
  { pace: 60, reaction: 10, vision: 76, reserve: 25 },
  { pace: 57, reaction: 13, vision: 67, reserve: 31 },
  { pace: 53, reaction: 16, vision: 54, reserve: 44 },
  { pace: 49, reaction: 19, vision: 45, reserve: 55 },
  { pace: 46, reaction: 23, vision: 36, reserve: 65 },
  { pace: 44, reaction: 24, vision: 32, reserve: 68 },
  { pace: 42, reaction: 25, vision: 29, reserve: 72 },
  { pace: 40, reaction: 26, vision: 26, reserve: 76 },
  { pace: 38, reaction: 27, vision: 23, reserve: 80 },
];

export function difficultyLevel(value) {
  return value === "easy" || value === "hard" ? value : "medium";
}

function opponent(driver, paint, x, z, difficulty) {
  const level = difficultyLevel(difficulty);
  return {
    ...newCar(),
    ...drivers[driver],
    cpu: true,
    skill: driver + (level === "easy" ? 4 : level === "hard" ? 0 : 2),
    paint,
    x,
    z,
    ticks: 0,
    bits: 0,
    ms: 0,
    passed: false,
  };
}

// Public fallback cars never make contact or contribute inputs to the API.
export function cpuGrid(playerPaint, difficulty = "medium") {
  return [0, 1, 2].map((id) => opponent(id, (playerPaint + id + 1) % 4, drivers[id].lane, 0, difficulty));
}

export function soloGrid(playerPaint, difficulty = "medium") {
  const paints = [0, 1, 2, 3, 4, 5].filter((paint) => paint !== playerPaint);
  return [
    opponent(4, paints[0], -3.65, 12, difficulty),
    opponent(3, paints[1], 3.65, 15, difficulty),
    opponent(2, paints[2], -2, 25, difficulty),
    opponent(1, paints[3], 2.45, 29, difficulty),
    opponent(0, paints[4], -0.7, 40, difficulty),
  ];
}

function racingLine(bot, profile, road, bend, sway) {
  const gate = road.gates[bot.runningGate];
  const line = bot.lane * 0.65 + sway + bend * 440;
  if (gate && gate.z - bot.z < profile.vision) {
    if (gate.green) return gate.x;
    if (Math.abs(line - gate.x) < 2.5) return gate.x ? 0 : Math.sign(bot.lane) * 3.5;
    return line;
  }
  // Look for a charge pad when there is room to return for the next gate.
  const tile = Math.floor(bot.z / step);
  const pad = tile + ((26 - (tile % 48) + 48) % 48);
  if (
    bot.skill === 0 &&
    bot.energy < 42 &&
    bot.lastPad !== pad &&
    pad * step - bot.z < 65 &&
    (!gate || gate.z - pad * step > 85)
  ) {
    return padLane(pad) * roadW;
  }
  return line;
}

function steer(bot, road, traffic) {
  const profile = profiles[bot.skill];
  const bend = read(road.curves, bot.z + 22);
  const turn = Math.abs(read(road.curves, bot.z + 48));
  const sway = Math.sin(bot.z / 87 + bot.lane);
  let target = racingLine(bot, profile, road, bend, sway);
  let crowded = false;
  if (traffic) {
    for (const other of traffic) {
      if (other === bot) continue;
      const gap = other.z - bot.z;
      const closing = bot.speed - other.speed;
      if (gap < -6 + Math.min(0, closing) * 0.5 || gap > 9 + Math.max(0, closing) * 0.55) continue;
      // Once alongside another driver, never cut across them for a pickup.
      const side = Math.sign(bot.x - other.x) || 1;
      if (gap < 6 && Math.abs(bot.x - other.x) > 1.6) {
        if ((target - other.x) * side < 3.1) target = other.x + 3.1 * side;
      } else if (Math.abs(target - other.x) < 2.55) {
        target = other.x + 3.1 * (Math.abs(other.x) > 2 ? -Math.sign(other.x) : side);
      }
      target = Math.max(-4.9, Math.min(4.9, target));
      if (gap > 0 && gap < 7 && Math.abs(bot.x - other.x) < 2 && bot.speed > other.speed) crowded = true;
    }
  }
  // Counter the sideways velocity already built up and lead the next bend.
  const error = target - bot.x - bot.vx * 0.28 + bend * bot.speed ** 2 * 0.17;
  const pace = profile.pace + sway * 2 - turn * 1850;
  const finish = road.roadEnd - bot.z < 185;
  // Build up a burst before engaging boost, then spend the reserve on the last straight.
  const reserve = finish ? 0 : profile.reserve + (bot.boosting ? 0 : 18);
  const boost =
    !crowded &&
    (bot.skill < 2 || bot.speed > 29) &&
    bot.energy > reserve &&
    Math.abs(bot.x) < 5 &&
    (finish || turn < Math.max(0.0004, 0.0023 - bot.skill * 0.0004));
  return mask({
    left: error < -0.55,
    right: error > 0.55,
    brake: crowded || (!boost && !bot.maxx && bot.speed > pace + 1.5),
    nitro: boost,
  });
}

function stepDriver(bot, road, traffic, drafting) {
  if (bot.ticks % profiles[bot.skill].reaction === 0) bot.bits = steer(bot, road, traffic);
  drive(bot, road, bot.bits, drafting);
  bot.ticks++;
}

export function inDraft(car, other) {
  const gap = other.z - car.z;
  return gap > 4.5 && gap < 31 && Math.abs(other.x - car.x) < 1.9;
}

export function stepSolo(bot, road, traffic) {
  if (bot.z >= road.roadEnd) {
    // Continue over the line so a later finisher cannot pass a parked car.
    bot.z += bot.speed / HZ;
    return;
  }
  stepDriver(
    bot,
    road,
    traffic,
    traffic.some((other) => inDraft(bot, other)),
  );
}

/** @param {ReturnType<typeof cpuGrid>} cars */
export function advanceGrid(cars, road, untilTick) {
  for (const bot of cars) {
    while (!bot.ms && bot.ticks < untilTick) {
      stepDriver(bot, road, null, false);
      if (bot.z >= road.roadEnd) {
        bot.ms = Math.round(1000 * finishTime(bot.ticks, bot, road.roadEnd));
        bot.speed = 0;
      }
    }
  }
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
