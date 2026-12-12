import { describe, expect, it } from "vitest";
import { apply, courses, create, retired, snapshot, type Room } from "./rules";
import { HZ, mask } from "../../public/race/engine.js";

const now = 100_000;
const host = "12345" + "f".repeat(59);
const guest = "12345" + "e".repeat(59);
const open = () => create("NVDA", host, { action: "create", name: "Ace" }, now);
const join = (room: Room, id = guest) => apply(room, id, { action: "join", name: "Kai" }, now + 100);

describe("online race rules", () => {
  it("requires a second player and reserves starts for the host", () => {
    const room = open();
    expect(() => apply(room, host, { action: "start" }, now)).toThrow(/second/);
    join(room);
    join(room);
    expect(room.drivers).toHaveLength(2);
    expect(() => apply(room, guest, { action: "start" }, now + 200)).toThrow(/host/);
    apply(room, host, { action: "start" }, now + 300);
    expect(room.start).toBe(now + 6300);
    expect(() => join(room, "third")).toThrow(/already started/);
    const view = snapshot(room, "ABCDEFGH", guest, now + 300);
    expect(view.drivers.map((p) => p.you)).toEqual([false, true]);
    expect(JSON.stringify(view)).not.toContain(guest);
  });

  it("limits rooms to four distinct paints and hands off the lobby after a departure", () => {
    const room = open();
    for (const id of [guest, "3", "4"]) join(room, id);
    expect(new Set(room.drivers.map((p) => p.paint)).size).toBe(4);
    expect(() => join(room, "5")).toThrow(/four/);
    apply(room, host, { action: "leave" }, now + 500);
    apply(room, guest, { action: "start" }, now + 700);
    expect(retired(room.drivers[0], room, now + 30_000)).toBe(true);
  });

  it("rejects malformed names and unknown tracks", () => {
    expect(() => create("XXX", host, { action: "create", name: "Ace" }, now)).toThrow();
    expect(() => create("NVDA", host, { action: "ranked", name: "<html>" }, now)).toThrow();
    expect(mask({ left: true, right: false, brake: false, nitro: true })).toBe(9);
  });

  it("rejects skipped ticks, malformed data, premature input and client-supplied times", () => {
    const room = create("NVDA", host, { action: "ranked", name: "Ace" }, now);
    const submit = (from: number, inputs: string, t = room.start + 800) =>
      apply(room, host, { action: "sync", from, inputs }, t);
    expect(() => submit(0, "0", now)).toThrow();
    expect(() => submit(10, "0")).toThrow();
    expect(() => submit(0, "?")).toThrow();
    expect(() => submit(0, "0".repeat(2 * HZ))).toThrow(/clock/);
    const fake = { action: "sync", ms: 1, z: 9000 };
    apply(room, host, fake, room.start);
    expect(room.drivers[0].ms).toBeNull();
    submit(0, "8".repeat(90));
    const once = structuredClone(room.drivers[0]);
    submit(0, "8".repeat(90));
    expect(room.drivers[0]).toEqual(once);
    submit(70, "1".repeat(30));
    expect(room.drivers[0].ticks).toBe(100);
    expect(room.drivers[0].car.x).toBeLessThan(0);
  });

  it.each(courses)("computes one replayable finish on %s despite retries", (course) => {
    const room = create(course, host, { action: "ranked", name: "Ace" }, now);
    let finish;
    for (let i = 0; i < 300 && !finish; i++) {
      const cmd = { action: "sync", from: HZ * i, inputs: "0".repeat(HZ) };
      finish = apply(room, host, cmd, room.start + (i + 1) * 1000);
      expect(apply(room, host, cmd, room.start + (i + 1) * 1000)).toBeUndefined();
    }
    expect(finish?.ms).toBe(({ NVDA: 128710, TSLA: 172821, SNDK: 177222 } as Record<string, number>)[course]);
  });
});
