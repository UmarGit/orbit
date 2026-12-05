import { describe, expect, it } from "vitest";
import { dampingRatio, springs } from "./springs";

describe("spring presets", () => {
  it("are close to critically damped, so nothing visibly bounces", () => {
    for (const spring of Object.values(springs)) {
      expect(dampingRatio(spring)).toBeGreaterThan(0.85);
      expect(dampingRatio(spring)).toBeLessThanOrEqual(1);
    }
  });
});
