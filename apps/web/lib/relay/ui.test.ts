import { afterEach, expect, it, vi } from "vitest";
import { openRelay } from "../../public/race/relay.js";
import { PASS, VERSION, road, simulate } from "../../public/race/relay-core.js";
import type { newCar } from "../../public/race/engine.js";

type Car = ReturnType<typeof newCar>;
type ElementStub = {
  value: string; innerHTML: string; textContent: string;
  onclick?: () => void; focus(): void; querySelector(): null; setAttribute(): void;
};

// Run the real relay controller with a manual display clock. No WebGL, wallet,
// RPC, or public result store is involved in this test.
function harness() {
  const elements = new Map<string, ElementStub>();
  const el = (key: string) => {
    if (!elements.has(key)) elements.set(key, {
      value: "", innerHTML: "", textContent: "", focus() {}, querySelector: () => null, setAttribute() {},
    });
    return elements.get(key)!;
  };
  const saved = new Map<string, string>();
  let now = 0, frame: FrameRequestCallback | undefined;
  let pause: () => void;
  let car: Car;
  const controls = { left: false, right: false, nitro: false, brake: false };
  const history = vi.fn();
  vi.stubGlobal("document", { getElementById: el });
  vi.stubGlobal("location", { origin: "http://localhost" });
  vi.stubGlobal("history", { replaceState: history });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("sessionStorage", { setItem: (key: string, value: string) => saved.set(key, value) });
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const tick = (ms: number) => {
    now += ms;
    const next = frame;
    frame = undefined;
    next?.(now);
  };
  const ui = {
    ready: () => { controls.left = false; }, panel() {}, beep: vi.fn(), tell: vi.fn(), controls,
    onPause: (fn: () => void) => { pause = fn; },
    render: (v: Car) => { car = { ...v }; },
  };
  return { el, saved, tick, ui, history, car: () => car, pause: () => pause() };
}
afterEach(() => vi.unstubAllGlobals());

it("plays an opening, restores the approach, preserves steering through GO and retries the identical finish", async () => {
  const { ui, tick, el, saved, car, pause, history } = harness();
  await openRelay(new URLSearchParams("relay=start"), ui);
  el("openLeg").onclick!();
  tick(2999);
  expect(car().z).toBe(0);
  tick(315); // dropped frame at GO
  expect(car().z).toBe(0);
  expect(ui.beep).toHaveBeenLastCalledWith(0);
  tick(300000);
  const inputs = saved.get("tickertribes:relay:" + VERSION)!;
  const leg = simulate(inputs)!;
  expect(leg.car).toEqual(car());
  expect(leg.car.z).toBeGreaterThanOrEqual(PASS);
  expect(el("sheet").innerHTML).toContain("Verify and share");

  const pass = { id: "a".repeat(24), leg, inputs, proof: {
    version: VERSION, name: "Captain", wallet: "0x" + "a".repeat(40), block: "1000", valueUsdMicros: "1000000",
  } };
  const posted: string[] = [];
  const id = "b".repeat(24);
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    if (!options.body) return Response.json({ pass, result: null });
    posted.push(String(options.body));
    if (posted.length === 1) return Response.json({ error: "Connection interrupted" }, { status: 503 });
    const payload = JSON.parse(posted[1]!);
    const finish = simulate(payload.inputs, leg)!;
    return Response.json({ ...payload, id, ms: finish.ms, split: finish.ms - leg.ms });
  });
  await openRelay(new URLSearchParams("relay=" + pass.id), ui);
  expect(car().z).toBeLessThan(leg.car.z);
  tick(2200);
  expect(car()).toEqual(leg.car);
  expect(el("sheet").innerHTML).toContain("Stockholder proof");
  el("guest").value = "Guest";
  el("take").onclick!();
  ui.controls.left = true;
  tick(3001);
  expect(car()).toEqual(leg.car);
  tick(34);
  expect(car().z).toBeGreaterThan(leg.car.z);
  pause();
  const frozen = car();
  tick(3600000);
  el("resumeLeg").onclick!();
  tick(3000);
  expect(car()).toEqual(frozen);
  tick(300000);
  expect(car().z).toBeGreaterThanOrEqual(road.roadEnd);
  await vi.waitFor(() => expect(el("sheet").innerHTML).toContain("Finish pending"));
  await el("retryFinish").onclick!();
  expect(posted).toHaveLength(2);
  expect(posted[1]).toBe(posted[0]);
  expect(JSON.parse(posted[0]!).inputs).toMatch(/^1111/);
  expect(ui.tell).toHaveBeenCalledWith(expect.stringContaining("army points"), expect.any(Number));
  expect(history).toHaveBeenCalledWith(null, "", "/race?relay=" + pass.id + "&run=" + id);
  expect(el("relayUrl").value).toContain("&run=" + id);
  const finish = car();
  el("watch").onclick!();
  tick(100000);
  expect(car()).toEqual(finish);
  el("rematch").onclick!();
  expect(car()).toEqual(leg.car);
  expect(el("sheet").innerHTML).toContain("guest split");
});
