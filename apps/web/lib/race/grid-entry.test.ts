import { expect, it, vi } from "vitest";

import { HZ } from "../../public/race/engine.js";
import { recordGrid } from "../../public/race/grid-entry.js";
import { boardKey, courses, startGrid, verifyGrid } from "./rules";

const options = { name: "Driver_42", paint: 2, course: "NVDA", difficulty: "easy" };
const cmd = { ...options, action: "gridStart" };

it("keeps Grid divisions separate from Online and rejects unqualified starts", () => {
  const keys = courses.flatMap((course) => [null, "easy", "medium", "hard"].map((level) => boardKey(course, level)));
  expect(new Set(keys).size).toBe(4 * courses.length);
  expect(keys.every((key) => key.length <= 8)).toBe(true);
  expect(boardKey("NVDA", null)).toBe("NVDA");
  expect(() => boardKey("NVDA:E", null)).toThrow(/track/);
  for (const level of ["", "normal", "online", "E"]) {
    expect(() => startGrid("NVDA", level, "me", cmd, 0)).toThrow(/difficulty/);
  }
  expect(() => startGrid("NVDA", "hard", "me", { ...cmd, name: "_!" }, 0)).toThrow(/letters/);
});

it("binds the selected field to the ticket and enforces the server clock before replay", () => {
  const ticket = startGrid("NVDA", "easy", "me", cmd, 1000);
  expect(ticket).toEqual({ ...options, start: 1000 });
  const inputs = "0".repeat(5000);
  expect(() => verifyGrid(ticket, inputs, 1200)).toThrow(/clock/);
  expect(() => verifyGrid(ticket, inputs, 61000)).toThrow(/verify/);
  expect(() => verifyGrid(ticket, "0".repeat(300 * HZ + 1), 401000)).toThrow(/inputs/);
});

it("logs controls from tick one, submits once and retries only the same ticket and inputs", async () => {
  const result = { ms: 65001, bestMs: 63530, place: 8 };
  const send = vi.fn()
    .mockResolvedValueOnce({ code: "_ABCDEFG" })
    .mockRejectedValueOnce(new Error("Lost response"))
    .mockResolvedValueOnce(result);
  const run = recordGrid(send, options);
  for (const bits of [0, 3, 10, 15]) run.input(bits);
  expect(send).toHaveBeenCalledWith(cmd);
  expect(run.finish()).toBe(run.finish());
  expect(await run.finish()).toMatchObject({ retry: true });
  expect(await run.retry()).toEqual({ result });
  expect(send.mock.calls).toHaveLength(3);
  expect(send.mock.calls[1]).toEqual([{ action: "gridFinish", code: "_ABCDEFG", inputs: "03af" }]);
  expect(send.mock.calls[2]).toEqual(send.mock.calls[1]);
});

it("keeps offline or over-limit runs local and never uploads a truncated log", async () => {
  const offline = vi.fn().mockRejectedValue(new Error("offline"));
  const short = recordGrid(offline, options);
  short.input(8);
  expect((await short.finish()).message).toMatch(/Local only/);
  expect(offline).toHaveBeenCalledTimes(1);
  const send = vi.fn().mockResolvedValue({ code: "_ABCDEFG" });
  const long = recordGrid(send, options);
  for (let i = 0; i <= 300 * HZ; i++) long.input(0);
  expect((await long.finish()).message).toMatch(/five minutes/);
  expect(send).toHaveBeenCalledTimes(1);
});
