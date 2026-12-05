import { describe, expect, it } from "vitest";
import { defaultRevealOptions, type FrameClock, RevealScheduler, spacingFor } from "./scheduler";

function fakeClock() {
  let time = 0;
  let pending: (() => void) | null = null;
  const clock: FrameClock = {
    now: () => time,
    request: (callback) => {
      pending = callback;
      return 1;
    },
    cancel: () => {
      pending = null;
    },
  };
  const advance = (ms: number, frame = 8) => {
    for (let t = 0; t < ms; t += frame) {
      time += frame;
      const run = pending;
      pending = null;
      run?.();
    }
  };
  return { clock, advance };
}

describe("spacingFor", () => {
  it("keeps the base spacing for short queues and shrinks it under pressure", () => {
    expect(spacingFor(1, defaultRevealOptions)).toBe(56);
    expect(spacingFor(4, defaultRevealOptions)).toBe(56);
    expect(spacingFor(8, defaultRevealOptions)).toBe(28);
    expect(spacingFor(100, defaultRevealOptions)).toBe(16);
  });
});

describe("RevealScheduler", () => {
  it("reveals a burst at a calm cadence, in order", () => {
    const { clock, advance } = fakeClock();
    const revealed: [number, string][] = [];
    let now = 0;
    const scheduler = new RevealScheduler<string>((item) => revealed.push([now, item]), {
      ...clock,
      now: () => {
        now = clock.now();
        return now;
      },
    });
    for (const item of ["a", "b", "c"]) scheduler.push(item);
    advance(400);
    expect(revealed.map(([, item]) => item)).toEqual(["a", "b", "c"]);
    const gaps = revealed.slice(1).map(([t], i) => t - (revealed[i]?.[0] ?? 0));
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(56);
  });

  it("drains a long queue faster than the base spacing", () => {
    const { clock, advance } = fakeClock();
    let count = 0;
    const scheduler = new RevealScheduler<number>(() => count++, clock);
    for (let i = 0; i < 20; i++) scheduler.push(i);
    advance(20 * 56 * 0.6);
    expect(count).toBe(20);
  });

  it("notifies idle listeners once the queue drains", () => {
    const { clock, advance } = fakeClock();
    const scheduler = new RevealScheduler<number>(() => {}, clock);
    let idle = 0;
    scheduler.push(1);
    scheduler.push(2);
    scheduler.whenIdle(() => idle++);
    expect(idle).toBe(0);
    advance(200);
    expect(idle).toBe(1);
    scheduler.whenIdle(() => idle++);
    expect(idle).toBe(2);
  });

  it("clear drops pending items", () => {
    const { clock, advance } = fakeClock();
    const seen: number[] = [];
    const scheduler = new RevealScheduler<number>((n) => seen.push(n), clock);
    scheduler.push(1);
    scheduler.push(2);
    scheduler.clear();
    advance(200);
    expect(seen).toEqual([]);
  });
});
