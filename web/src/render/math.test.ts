import { describe, expect, it } from "vitest";
import { parse } from "../expr";
import { plainText, printExpr } from "./math";

const show = (source: string, values?: Record<string, unknown>) =>
  plainText(printExpr(parse(source), values ? (name) => values[name] as never : undefined));

describe("printExpr", () => {
  it("prints plain math", () => {
    expect(show("params * ratio")).toBe("params × ratio");
    expect(show("budget / data")).toBe("budget ÷ data");
    expect(show("(a + b) * c")).toBe("(a + b) × c");
    expect(show("a - (b - c)")).toBe("a - (b - c)");
    expect(show("a / (b * c)")).toBe("a ÷ (b × c)");
    expect(show("a * b / c")).toBe("a × b ÷ c");
    expect(show("scores / sqrt(d)")).toBe("scores ÷ √d");
    expect(show("sqrt(a * a)")).toBe("√(a × a)");
    expect(show("abs(1 - 2 * lr)^40")).toBe("|1 - 2 × lr|^40");
    expect(show("(1 + r)^n")).toBe("(1 + r)^n");
    expect(show("x * 1e9")).toBe("x × 10^9");
    expect(show("2 * pi")).toBe("2 × pi");
  });

  it("fills in values", () => {
    expect(show("params * ratio", { params: 7, ratio: 20 })).toBe("7 × 20");
    expect(show("max(p)", { p: [0.5, 0.25, 0.25] })).toBe("max([0.50, 0.25, 0.25])");
    expect(show("2 * pi * r", { r: 3 })).toBe("2 × pi × 3");
  });
});
