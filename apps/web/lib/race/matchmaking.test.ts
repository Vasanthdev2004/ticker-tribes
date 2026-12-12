import { describe, expect, it } from "vitest";
import { apply, create, snapshot, type Room } from "./rules";

const now = 100_000;
const waiting = (): Room => ({
  course: "TSLA",
  match: { code: "ABCDEFGH", closes: 0 },
  drivers: [],
  start: 0,
});
function search(room: Room, id: string, t = now) {
  apply(room, id, { action: "find", name: "Player" + id, paint: 0 }, t);
}
function poll(room: Room, id: string, t: number) {
  apply(room, id, { action: "sync" }, t);
}

describe("public matchmaking", () => {
  it("locks a CPU race only after ten seconds alone, keeping one real driver on the server", () => {
    const room = waiting();
    search(room, "1");
    search(room, "1", now + 5000);
    poll(room, "1", now + 9999);
    expect(snapshot(room, "ABCDEFGH", "1", now + 9999)).toMatchObject({
      start: 0, cpuAt: now + 10_000, cpuRace: false,
    });
    poll(room, "1", now + 10_000);
    const view = snapshot(room, "ABCDEFGH", "1", now + 10_000);
    expect(view).toMatchObject({ public: true, start: now + 14_000, cpuAt: 0, cpuRace: true });
    expect(view.drivers).toHaveLength(1);
    expect(view.drivers[0].you).toBe(true);
    expect(() => search(room, "2", now + 10_001)).toThrow();
  });

  it.each([9999, 10_000])("gives a real arrival at %i ms priority over the fallback", (ms) => {
    const room = waiting();
    search(room, "1");
    poll(room, "1", now + 5000);
    search(room, "2", now + ms);
    expect(room.match).toMatchObject({ cpuAt: 0, closes: now + ms + 7000 });
    poll(room, "1", now + 10_000);
    expect(room.start).toBe(0);
    for (const id of ["1", "2"]) poll(room, id, now + 14_000);
    poll(room, "1", now + ms + 7000);
    expect(room.start).toBeGreaterThan(now + ms + 7000);
    expect(snapshot(room, "ABCDEFGH", "1", room.start)).toMatchObject({ cpuRace: false });
  });

  it("discards a cancelled driver's countdown before the next search", () => {
    const room = waiting();
    search(room, "1");
    poll(room, "1", now + 5000);
    apply(room, "1", { action: "leave" }, now + 10_000);
    expect(room.start).toBe(0);
    expect(room.match?.cpuAt).toBe(0);
    search(room, "2", now + 11_000);
    expect(room.match?.cpuAt).toBe(now + 21_000);
  });

  it("waits for another identity and starts without a host after the grid fills", () => {
    const room = waiting();
    search(room, "1");
    search(room, "1", now + 500);
    expect(room.drivers).toHaveLength(1);
    expect(room.match?.closes).toBe(0);
    search(room, "2", now + 1000);
    const deadline = room.match!.closes;
    expect(deadline).toBeGreaterThan(now + 1000);
    poll(room, "1", now + 4500);
    poll(room, "2", now + 4600);
    expect(room.start).toBe(0);
    poll(room, "2", deadline);
    const start = room.start;
    expect(start).toBeGreaterThan(deadline);
    poll(room, "1", deadline + 500);
    expect(room.start).toBe(start);
    expect(room.drivers.map((p) => p.paint)).toEqual([0, 1]);
    expect(snapshot(room, "ABCDEFGH", "1", deadline + 500)).toMatchObject({ public: true, start, closes: 0 });
  });

  it("starts a full race early and locks out further arrivals", () => {
    const room = waiting();
    for (const id of ["1", "2", "3", "4"]) search(room, id);
    expect(room.start).toBeGreaterThan(now);
    expect(room.drivers).toHaveLength(4);
    expect(() => search(room, "5")).toThrow();
    expect(() => apply(room, "5", { action: "join", name: "Fifth" }, now)).toThrow();
  });

  it("resets the timer when the other player cancels or stops polling", () => {
    const room = waiting();
    search(room, "1");
    search(room, "2");
    apply(room, "2", { action: "leave" }, now + 1000);
    expect(room.match?.closes).toBe(0);
    expect(room.match?.cpuAt).toBe(now + 11_000);
    search(room, "3", now + 2000);
    const until = room.match!.closes;
    poll(room, "1", now + 4500);
    poll(room, "1", until);
    expect(room.start).toBe(0);
    expect(room.drivers.map((d) => d.id)).toEqual(["1"]);
    expect(room.match?.closes).toBe(0);
    expect(room.match?.cpuAt).toBe(until + 10_000);
    search(room, "4", until + 1);
    expect(room.match!.closes).toBeGreaterThan(until);
    expect(() => poll(room, "3", until + 500)).toThrow(/expired/);
  });

  it("keeps private lobbies out of matchmaking and forbids invite joins or forced public starts", () => {
    const room = waiting();
    search(room, "1");
    search(room, "2");
    expect(() => apply(room, "1", { action: "start" }, now)).toThrow(/automatically/);
    expect(() => apply(room, "3", { action: "join", name: "Third" }, now)).toThrow(/automatically/);
    const privateRoom = create("NVDA", "1", { action: "create", name: "Host" }, now);
    expect(() => search(privateRoom, "2")).toThrow();
    expect(snapshot(privateRoom, "ABCDEFGH", "1", now)).not.toHaveProperty("public");
    expect(snapshot(privateRoom, "ABCDEFGH", "1", now)).not.toHaveProperty("cpuAt");
    const solo = create("NVDA", "1", { action: "ranked", name: "Solo" }, now);
    expect(snapshot(solo, "ABCDEFGH", "1", solo.start)).not.toHaveProperty("cpuRace");
    expect(privateRoom.drivers).toHaveLength(1);
  });
});
