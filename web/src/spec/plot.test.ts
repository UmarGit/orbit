import { describe, expect, it } from "vitest";
import { frameOf, positionOf, valueAt } from "../render/nodes/LineChart";
import { type LineNode, parseSpec, SpecEvaluator } from ".";

function plotOf(source: string, values = {}) {
  const spec = parseSpec(source, { complete: true });
  const line = spec.nodes.find((node): node is LineNode => node.kind === "line");
  if (!line) throw new Error("no line");
  return new SpecEvaluator(spec, values).plot(line);
}

const chinchilla = `app c "C" icon=chart tint=purple size=m
slider params "Parameters" 0.1..200 step=0.1 = 7
slider ratio "Ratio" 1..500 step=1 = 20
line by_params "Tokens" x=0.1..200 y=x * ratio
`;

describe("plot", () => {
  it("follows the slider the line sweeps", () => {
    const plot = plotOf(chinchilla);
    expect(plot?.focus).toEqual({ x: 7, y: 140, input: "params", step: 0.1 });
    expect(plotOf(chinchilla, { params: 50 })?.focus).toMatchObject({ x: 50, y: 1000 });
  });

  it("uses a log axis for ranges over two decades", () => {
    const plot = plotOf(chinchilla);
    expect(plot?.log).toBe(true);
    expect(plot?.ys[0]).toBeCloseTo(2);
    expect(plot?.ys.at(-1)).toBeCloseTo(4000);
    expect(positionOf(Math.sqrt(0.1 * 200), plot as NonNullable<typeof plot>)).toBeCloseTo(0.5);
  });

  it("has no focus when no slider matches the range", () => {
    const plot = plotOf(`app d "D" icon=chart tint=green size=m
slider lr "LR" 0.01..1.2 step=0.01 = 0.9
line loss "Loss" x=0..30 y=abs(1 - 2 * lr)^(2 * x)
`);
    expect(plot?.log).toBe(false);
    expect(plot?.focus).toBeNull();
  });

  it("frames negative values", () => {
    const frame = frameOf([-1, 0.5, 1]);
    expect(frame.lo).toBeLessThan(-1);
    expect(frame.hi).toBeGreaterThan(1);
    expect(frameOf([2, 3])).toEqual({ lo: 0, hi: 3 * 1.08 });
  });
});

describe("valueAt", () => {
  it("interpolates between samples", () => {
    expect(valueAt([0, 10, 20], 0)).toBe(0);
    expect(valueAt([0, 10, 20], 0.25)).toBe(5);
    expect(valueAt([0, 10, 20], 1)).toBe(20);
  });
});
