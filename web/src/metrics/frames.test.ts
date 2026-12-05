import { describe, expect, it } from "vitest";
import { FrameRing, summarize } from "./frames";

describe("frame stats", () => {
  it("counts frames over the 60 and 120 Hz budgets", () => {
    const summary = summarize([8, 8, 16, 16, 40]);
    expect(summary.over120).toBe(3);
    expect(summary.over60).toBe(1);
    expect(summary.worst).toBe(40);
  });

  it("keeps only the most recent frames, oldest first", () => {
    const ring = new FrameRing(3);
    for (const delta of [1, 2, 3, 4]) ring.push(delta);
    expect(ring.ordered()).toEqual([2, 3, 4]);
  });
});
