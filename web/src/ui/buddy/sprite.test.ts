import { describe, expect, it } from "vitest";
import { type Cell, type Mood, orbiCells } from "./sprite";

const moods: Mood[] = ["idle", "listening", "thinking", "talking", "happy", "confused", "sleeping"];
const key = (cells: Cell[]) =>
  cells
    .map((c) => c.join(","))
    .sort()
    .join(" ");

describe("Orbi", () => {
  it("has a different face for every mood", () => {
    const faces = new Set(moods.map((mood) => key(orbiCells(mood, 0))));
    expect(faces.size).toBe(moods.length);
  });

  it("blinks, looks around and hops now and then while idle", () => {
    const frames = Array.from({ length: 80 }, (_, t) => key(orbiCells("idle", t)));
    expect(new Set(frames).size).toBeGreaterThan(3);
    expect(frames[0]).toBe(key(orbiCells("idle", 80)));
  });

  it("shakes its head when confused", () => {
    const left = (t: number) => Math.min(...orbiCells("confused", t).map(([x]) => x));
    expect(left(1)).not.toBe(left(2));
  });

  it("moves by at most two pixels", () => {
    for (const mood of moods)
      for (let t = 0; t < 80; t++) {
        const body = orbiCells(mood, t).filter(([, , paint]) => paint === "B");
        const ys = body.map(([, y]) => y);
        expect(Math.min(...ys), `${mood} ${t}`).toBeGreaterThanOrEqual(1);
        expect(Math.min(...ys), `${mood} ${t}`).toBeLessThanOrEqual(5);
      }
  });

  it("moves its moon around while thinking, in the tool's tint", () => {
    const moonAt = (t: number) =>
      orbiCells("thinking", t)
        .filter(([, , paint]) => paint === "A")
        .map((c) => c.join(","))
        .join(" ");
    expect(moonAt(0)).not.toBe(moonAt(4));
  });

  it("holds one frame under reduced motion", () => {
    expect(key(orbiCells("happy", 2, true))).toBe(key(orbiCells("happy", 9, true)));
    expect(key(orbiCells("thinking", 3, true))).toBe(key(orbiCells("thinking", 11, true)));
  });
});
