import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

// Exercise the exact scripts shipped to visitors with a manual animation clock.
const scripts = ["vendor/lenis.min.js", "v2.js"].map(file => readFileSync("public/" + file, "utf8")).join("\n");

function page(fine = true, reduced = false) {
  const listeners = new Map<string, (event: unknown) => void>();
  const addEventListener = (name: string, handler: (event: unknown) => void) => listeners.set(name, handler);
  const frames: FrameRequestCallback[] = [];
  class Element {
    className = "rt";
    classList = { contains: (name: string) => name === "rt", add() {} };
    nodeType = 1;
    scrollHeight = 5400;
    scrollWidth = 1440;
    scrollIntoView = vi.fn();
    getBoundingClientRect = () => ({ top: 900 - ctx.scrollY });
  }
  const root = new Element();
  const target = new Element();
  const ctx = {
    window: {} as unknown, Window: { [Symbol.hasInstance]: (obj: object) => "innerHeight" in obj },
    HTMLElement: Element, CustomEvent: class {},
    ResizeObserver: class { observe() {} disconnect() {} }, IntersectionObserver: class {},
    innerHeight: 900, innerWidth: 1440, scrollX: 0, scrollY: 0,
    scrollTo({ top }: { top: number }) { ctx.scrollY = top; },
    location: { hash: "" }, history: { pushState: vi.fn() },
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    addEventListener, removeEventListener() {}, dispatchEvent() {},
    matchMedia: (query: string) => ({ matches: query.includes("reduce") ? reduced : fine, addEventListener() {} }),
    document: { documentElement: root, querySelector: () => null, querySelectorAll: () => [],
      getElementById: () => target, addEventListener },
  };
  ctx.window = ctx;
  runInNewContext(scripts, ctx);
  let time = 0;
  const advance = (count: number) => {
    for (let i = 0; i < count; i++) {
      time += 16;
      for (const callback of frames.splice(0)) callback(time);
    }
  };
  const jump = (detail: number) => {
    const preventDefault = vi.fn();
    listeners.get("click")?.({ detail, target: { closest: () => ({ hash: "#armies" }) }, preventDefault });
    return preventDefault;
  };
  return { listeners, root, ctx, advance, jump, target };
}

it("eases wheel input over multiple frames and stops inertia when Tab takes over", () => {
  const { listeners, ctx, advance, root } = page();
  const preventDefault = vi.fn();
  listeners.get("wheel")!({ type: "wheel", deltaX: 0, deltaY: 400, deltaMode: 0, preventDefault, composedPath: () => [root] });
  advance(4);
  expect(preventDefault).toHaveBeenCalled();
  expect(ctx.scrollY).toBeGreaterThan(0);
  expect(ctx.scrollY).toBeLessThan(400);
  const before = ctx.scrollY;
  listeners.get("keydown")!({ key: "Tab" });
  advance(90);
  expect(ctx.scrollY).toBeCloseTo(before, 0);
});

it("animates pointer links to the requested section and leaves keyboard jumps native", () => {
  const { ctx, advance, jump } = page();
  expect(jump(0)).not.toHaveBeenCalled();
  expect(jump(1)).toHaveBeenCalled();
  expect(ctx.history.pushState).toHaveBeenCalledWith(null, "", "#armies");
  advance(5);
  expect(ctx.scrollY).toBeGreaterThan(0);
  expect(ctx.scrollY).toBeLessThan(900);
  advance(95);
  expect(ctx.scrollY).toBe(900);
});

it("keeps touch panning native and respects reduced motion", () => {
  const touch = page(false);
  touch.jump(1);
  expect(touch.listeners.has("wheel")).toBe(false);
  expect(touch.target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth" });
  const still = page(true, true);
  expect(still.listeners.has("wheel")).toBe(false);
  expect(still.jump(1)).not.toHaveBeenCalled();
});

it("switches the visible score history by click and wraps with the arrow keys", () => {
  const histories = [{ hidden: false }, { hidden: true }];
  const picks = histories.map((_, i) => {
    const actions = new Map<string, (event?: unknown) => void>();
    return {
      actions, focus: vi.fn(), setAttribute: vi.fn(),
      getAttribute: (name: string) => name === "aria-controls" ? String(i) : null,
      addEventListener: actions.set.bind(actions),
    };
  });
  const leaders = { querySelectorAll: () => picks, appendChild() {}, classList: { add() {} } };
  runInNewContext(readFileSync("public/tribes/landing.js", "utf8"), {
    document: {
      querySelector: (name: string) => name === ".rt-leaders" ? leaders : null,
      querySelectorAll: () => [],
      getElementById: (key: string) => histories[Number(key)],
      createElement: () => ({ style: { setProperty() {} }, setAttribute() {} }),
    },
  });
  picks[1]!.actions.get("click")!();
  expect(histories.map(h => h.hidden)).toEqual([true, false]);
  expect(picks[1]!.setAttribute).toHaveBeenCalledWith("aria-pressed", "true");
  const preventDefault = vi.fn();
  picks[1]!.actions.get("keydown")!({ key: "ArrowDown", preventDefault });
  expect(preventDefault).toHaveBeenCalled();
  expect(picks[0]!.focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(histories.map(h => h.hidden)).toEqual([false, true]);
  expect(picks[1]!.setAttribute).toHaveBeenLastCalledWith("aria-pressed", "false");
});
