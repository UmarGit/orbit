import { describe, expect, it } from "vitest";
import { springs } from "../springs";
import { resample, SeriesSpring } from "./series";

describe("resample", () => {
  it("keeps endpoints and interpolates between them", () => {
    expect(resample([0, 10], 3)).toEqual([0, 5, 10]);
    expect(resample([1, 2, 3], 3)).toEqual([1, 2, 3]);
    expect(resample([4], 3)).toEqual([4, 4, 4]);
    expect(resample([], 2)).toEqual([0, 0]);
  });
});

describe("SeriesSpring", () => {
  const run = (spring: SeriesSpring, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) if (spring.step(1 / 60)) return true;
    return false;
  };

  it("settles exactly on the target", () => {
    const spring = new SeriesSpring([0, 0], springs.smooth);
    spring.setTarget([1, 2]);
    expect(run(spring, 3)).toBe(true);
    expect(spring.values).toEqual([1, 2]);
  });

  it("keeps moving in the same direction when retargeted mid-flight", () => {
    const spring = new SeriesSpring([0], springs.smooth);
    spring.setTarget([1]);
    for (let i = 0; i < 6; i++) spring.step(1 / 60);
    const before = spring.values[0] ?? 0;
    spring.setTarget([2]);
    spring.step(1 / 60);
    expect(spring.values[0]).toBeGreaterThan(before);
  });

  it("resamples position when the length changes", () => {
    const spring = new SeriesSpring([0, 10], springs.smooth);
    spring.setTarget([0, 5, 10]);
    expect(spring.values).toEqual([0, 5, 10]);
  });
});
