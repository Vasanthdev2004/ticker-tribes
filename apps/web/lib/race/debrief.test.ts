import { expect, it } from "vitest";

import { advice, createDebrief } from "../../public/race/debrief.js";
import { buildTrack, drive, HZ, newCar, tracks } from "../../public/race/engine.js";

// JS infers only the default undefined for drive's optional fifth argument.
const driveWithFeedback = drive as (
  car: ReturnType<typeof newCar>,
  route: ReturnType<typeof buildTrack>,
  input: number,
  draft: boolean,
  effect?: (event: string) => void,
) => void;

it.each(tracks.map((track, index) => [track.stock, index] as const))(
  "captures every %s gate once without changing the simulated lap",
  (_, index) => {
    const route = buildTrack(index);
    const lap = createDebrief();
    lap.reset(tracks[index], route.gates);
    const player = newCar(),
      control = newCar();
    for (let tick = 1; player.z < route.roadEnd && tick < 300 * HZ; tick++) {
      const input = tick % 400 < 180 ? 8 : 0;
      drive(control, route, input);
      driveWithFeedback(player, route, input, false, lap.effect);
      lap.sample(player, tick / HZ);
    }
    expect(player).toEqual(control);
    const report = lap.report()!;
    expect(report.events.map((e) => e.gate)).toEqual(route.gates);
    expect(report.caught).toBe(player.caught);
    expect(report.surges).toBe(player.maxxes);
    expect(report.reds + report.greens).toBe(route.gates.length);
    for (const event of report.events) {
      const hit = Math.abs(event.x - event.gate.x) < 1.57;
      expect(["red", "green", "surge"].includes(event.result)).toBe(hit);
    }
  },
);

it("distinguishes dodges from impacts and highlights a missed third green", () => {
  const route = buildTrack(0);
  const lap = createDebrief();
  const car = newCar();
  lap.reset(tracks[0], route.gates);
  route.gates.forEach((gate, i) => {
    // Drive the exact crossing tick, dodging all reds except the first.
    car.z = gate.z - 1;
    car.x = i === 3 || (!gate.green && i > 0) ? (gate.x ? 0 : -3.84) : gate.x;
    driveWithFeedback(car, route, 0, false, lap.effect);
    lap.sample(car, i + 1);
    if (i === 3) expect(lap.report()).toBeNull();
  });
  const report = lap.report()!;
  expect(report.events.slice(0, 6).map((e) => e.result)).toEqual([
    "red",
    "green",
    "green",
    "miss",
    "dodge",
    "surge",
  ]);
  expect(report.dodged).toBe(report.reds - 1);
  expect(report.selected).toBe(3);
  expect(advice(report.events[3])).toMatch(/right lane before 864 m to trigger a surge/);
  expect(advice(report.events[0])).toMatch(/right lane before 216 m/);
  lap.reset(tracks[0], route.gates);
  expect(lap.report()).toBeNull();
});
