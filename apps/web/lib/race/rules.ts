import { HZ, buildTrack, drive, finishTime, newCar, tracks } from "../../public/race/engine.js";
import { replayGrid } from "../../public/race/grid.js";

const roads = tracks.map((_, i) => buildTrack(i));
export const MAX_RACE = 300_000;
export const ROOM_TTL = 15 * 60_000;
const LOST = 25_000;
// A public grid waits long enough to see at least one more heartbeat from
// the first driver. Private lobbies retain their longer reconnect window.
const SEARCH_LOST = 6000;
const FILL_WINDOW = 7000;
const CPU_WAIT = 10_000;
export const courses = tracks.map((t) => t.stock);

export class RaceError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type Driver = {
  id: string;
  name: string;
  paint: number;
  seen: number;
  ticks: number;
  car: ReturnType<typeof newCar>;
  ms: number | null;
  left: boolean;
};
export type Room = {
  course: string;
  start: number;
  drivers: Driver[];
  match?: { code: string; closes: number; cpuAt?: number };
};
export type Command = { action: string; name?: string; paint?: number; from?: number; inputs?: string };

export function driver(id: string, cmd: Command, now: number, others: Driver[] = []): Driver {
  if (typeof cmd.name !== "string" || !/^[a-z0-9][a-z0-9_-]{1,13}$/i.test(cmd.name))
    throw new RaceError("Use 2–14 letters, numbers, underscores or dashes.");
  const paint = [0, 1, 2, 3].find((i) => i === cmd.paint && !others.some((p) => p.paint === i))
    ?? [0, 1, 2, 3].find((i) => !others.some((p) => p.paint === i)) ?? 0;
  return { id, name: cmd.name, paint, seen: now, car: newCar(), ticks: 0, ms: null, left: false };
}

export type GridAttempt = {
  course: string;
  difficulty: string;
  name: string;
  paint: number;
  start: number;
};

// The original, unqualified course keys remain the non-contact Online boards.
export function boardKey(course: string, difficulty: string | null) {
  if (!courses.includes(course)) throw new RaceError("Choose a valid track.");
  if (difficulty === null) return course;
  if (!["easy", "medium", "hard"].includes(difficulty)) throw new RaceError("Choose a valid difficulty.");
  return course + ":" + difficulty[0].toUpperCase();
}

export function startGrid(course: string, difficulty: string, id: string, cmd: Command, now: number): GridAttempt {
  if (!difficulty) throw new RaceError("Choose a valid difficulty.");
  boardKey(course, difficulty);
  const { name, paint } = driver(id, cmd, now);
  return { course, difficulty, name, paint, start: now };
}

export function verifyGrid(attempt: GridAttempt, inputs: string, now: number) {
  if (typeof inputs !== "string" || inputs.length > HZ * MAX_RACE / 1000)
    throw new RaceError("Invalid grid inputs.");
  if (inputs.length > Math.ceil((now - attempt.start + 350) * HZ / 1000))
    throw new RaceError("Wait for the race clock.", 425);
  const road = roads[courses.indexOf(attempt.course)];
  const ms = replayGrid(road, attempt.paint, attempt.difficulty, inputs);
  if (ms === null || ms < 40_000 || ms > MAX_RACE)
    throw new RaceError("Could not verify this finish.");
  return ms;
}

export function create(course: string, id: string, cmd: Command, now: number): Room {
  if (!courses.includes(course)) throw new RaceError("Choose a valid track.");
  return { course, start: cmd.action === "ranked" ? now + 4500 : 0, drivers: [driver(id, cmd, now)] };
}

export function retired(p: Driver, room: Room, now: number) {
  const timeout = room.match && !room.start ? SEARCH_LOST : LOST;
  return !p.ms && (p.left || now - p.seen > timeout || (room.start > 0 && now - room.start > MAX_RACE + 3000));
}

/** No host or invitation is needed. Only a public search can add a driver. */
function matchmake(room: Room, id: string, cmd: Command, now: number) {
  const match = room.match!;
  if (!["find", "sync", "leave"].includes(cmd.action))
    throw new RaceError("Public races start automatically.", 403);
  room.drivers = room.drivers.filter((p) => !retired(p, room, now));
  if (room.drivers.length < 2) match.closes = 0;
  const me = room.drivers.find((p) => p.id === id);
  if (cmd.action === "leave") {
    room.drivers = room.drivers.filter((p) => p !== me);
  } else if (me) {
    me.seen = now;
  } else if (cmd.action === "find") {
    room.drivers.push(driver(id, cmd, now, room.drivers));
  } else {
    throw new RaceError("Search expired. Find a new race.", 410);
  }
  // Only a continuously solo search can fall back. Joining and leaving are
  // resolved before the deadline, so an arriving opponent always takes priority.
  if (room.drivers.length < 2) {
    match.closes = 0;
    if (!room.drivers.length) match.cpuAt = 0;
    else if (!match.cpuAt) match.cpuAt = now + CPU_WAIT;
    else if (now >= match.cpuAt) {
      // The browser simulates the field. Only the human has a server slot.
      room.start = now + 4000;
      match.cpuAt = 0;
    }
    return;
  }
  match.cpuAt = 0;
  if (!match.closes) match.closes = now + FILL_WINDOW;
  if (room.drivers.length === 4 || (match.closes && now >= match.closes)) {
    room.start = now + 6000;
    match.closes = 0;
  }
}

/** Mutates only the deserialized room snapshot. The store commits it with a revision check. */
export function apply(room: Room, id: string, cmd: Command, now: number) {
  const { action } = cmd;
  if (room.match && !room.start) {
    matchmake(room, id, cmd, now);
    return;
  }
  if (action === "find") throw new RaceError("Find a new race.", 409);
  if (!room.start) room.drivers = room.drivers.filter((p) => !retired(p, room, now));
  let me = room.drivers.find((p) => p.id === id);
  if (!me && action === "join") {
    if (room.start) throw new RaceError("This race has already started.", 409);
    if (room.drivers.length >= 4) throw new RaceError("All four places are taken.", 409);
    me = driver(id, cmd, now, room.drivers);
    room.drivers.push(me);
  }
  if (!me) throw new RaceError("Rejoin the room to race.", 403);
  if (action === "leave") {
    if (room.start) me.left = true;
    else room.drivers = room.drivers.filter((p) => p !== me);
    return;
  }
  if (retired(me, room, now)) throw new RaceError("Your race timed out. Start a new one.", 410);
  if (action === "start" && !room.start) {
    if (room.drivers[0] !== me) throw new RaceError("Only the host can start.", 403);
    if (room.drivers.length < 2) throw new RaceError("Invite a second driver first.");
    room.start = now + 6000;
  }
  me.seen = now;
  if (action !== "sync" || !cmd.inputs || me.ms) return;
  const { inputs, from } = cmd;
  if (!room.start || now < room.start || typeof inputs !== "string" || inputs.length > 2048 ||
      !/^[0-9a-f]+$/.test(inputs) || typeof from !== "number" || !Number.isSafeInteger(from) ||
      from < 0 || from > me.ticks)
    throw new RaceError("Invalid race inputs.");
  // An interrupted response may cause the same prefix to be sent twice.
  const end = from + inputs.length;
  if (end > HZ * MAX_RACE / 1000 || end > Math.ceil((now - room.start + 350) * HZ / 1000))
    throw new RaceError("Wait for the race clock.", 425);
  const road = roads[courses.indexOf(room.course)];
  while (me.ticks < end) {
    drive(me.car, road, parseInt(inputs[me.ticks - from], 16));
    me.ticks++;
    if (me.car.z >= road.roadEnd) {
      me.ms = Math.round(1000 * finishTime(me.ticks, me.car, road.roadEnd));
      return me;
    }
  }
}

export function snapshot(room: Room, code: string, id: string, now: number) {
  return {
    code, course: room.course, start: room.start, now,
    ...(room.match && {
      public: true, closes: room.match.closes, cpuAt: room.match.cpuAt ?? 0,
      cpuRace: room.start > 0 && room.drivers.length === 1,
    }),
    drivers: room.drivers.map((p) => ({
      name: p.name, tag: p.id.slice(0, 5), you: id === p.id, paint: p.paint,
      ticks: p.ticks, ms: p.ms, out: retired(p, room, now),
      x: p.car.x, z: p.car.z, speed: p.car.speed, brake: p.car.brake,
    })),
  };
}
