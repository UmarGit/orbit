import { describe, expect, it } from "vitest";
import { ExprError, evaluate, LexError, ParseError, parse, type Value } from ".";

const run = (source: string, env: Record<string, Value> = {}) =>
  evaluate(parse(source), (name) => {
    const value = Object.hasOwn(env, name) ? env[name] : undefined;
    if (value === undefined) throw new ExprError(`${name} is not defined`);
    return value;
  });

describe("expressions", () => {
  it("respects precedence and associativity", () => {
    expect(run("1 + 2 * 3")).toBe(7);
    expect(run("(1 + 2) * 3")).toBe(9);
    expect(run("2 ^ 3 ^ 2")).toBe(512);
    expect(run("-2 ^ 2")).toBe(-4);
    expect(run("10 - 4 - 3")).toBe(3);
    expect(run("1e6 / 4")).toBe(250000);
  });

  it("compares numbers and text, returning 1 or 0", () => {
    expect(run("3 > 2")).toBe(1);
    expect(run("3 <= 2")).toBe(0);
    expect(run('p == "int4"', { p: "int4" })).toBe(1);
    expect(run('p != "int4"', { p: "fp16" })).toBe(1);
  });

  it("does list math element by element", () => {
    expect(run("[1, 2, 3] * 2")).toEqual([2, 4, 6]);
    expect(run("10 - [1, 2]")).toEqual([9, 8]);
    expect(run("[1, 2] + [10, 20]")).toEqual([11, 22]);
    expect(() => run("[1, 2] + [1]")).toThrow(ExprError);
  });

  it("supports the builtin functions", () => {
    expect(run("sum([1, 2, 3])")).toBe(6);
    expect(run("mean([1, 2, 3])")).toBe(2);
    expect(run("max(1, 5, 3)")).toBe(5);
    expect(run("min([4, 2, 8])")).toBe(2);
    expect(run("ceil(1.2) + floor(1.8) + round(1.5) + abs(-2)")).toBe(7);
    expect(run("sqrt([4, 9])")).toEqual([2, 3]);
    expect(run("range(0, 1, 5)")).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(run("cos(pi)")).toBeCloseTo(-1);
    expect(run("sum(softmax([1, 2, 3]))")).toBeCloseTo(1);
    expect(run("log(exp(2))")).toBeCloseTo(2);
  });

  it("evaluates only the taken branch of if", () => {
    expect(run("if(1, 2, missing)")).toBe(2);
    expect(run("if(0, missing, 3)")).toBe(3);
  });

  it("rejects malformed input", () => {
    expect(() => parse("1 +")).toThrow(ParseError);
    expect(() => parse("(1 + 2")).toThrow(ParseError);
    expect(() => parse("1 < 2 < 3")).toThrow(ParseError);
    expect(() => parse("2 $ 3")).toThrow(LexError);
    expect(() => parse("1 2")).toThrow(ParseError);
  });

  it("never reaches JavaScript globals", () => {
    expect(() => run("constructor")).toThrow(ExprError);
    expect(() => run("toString(1)")).toThrow(ExprError);
    expect(() => run("alert(1)")).toThrow(ExprError);
  });
});
