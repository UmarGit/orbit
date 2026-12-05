import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Inputs, type Outputs, reference } from "../../../shared/golden/reference/index.ts";
import {
  applyPatch,
  type InputValues,
  type LineNode,
  parsePatch,
  parseSpec,
  SpecEvaluator,
  validate,
} from "../spec";
import { goldenIds, goldenPatches, goldenSpecs, pickGolden } from ".";

const golden = join(import.meta.dirname, "../../../shared/golden");
type Case = { name: string; inputs: Inputs; expected: Outputs };

const read = (path: string) => readFileSync(join(golden, path), "utf8");
const close = (actual: number, expected: number) =>
  Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));

function evaluateCase(source: string, inputs: Inputs): Outputs {
  const spec = parseSpec(source);
  const evaluator = new SpecEvaluator(spec, inputs as InputValues);
  const outputs: Outputs = {};
  for (const key of Object.keys(reference[spec.header?.id ?? ""]?.(inputs) ?? {})) {
    const [id, at] = key.split("@");
    const node = spec.nodes.find((n) => n.id === id);
    if (!node) throw new Error(`Spec has no node ${id}`);
    const result =
      node.kind === "line"
        ? evaluator.lineAt(node as LineNode, Number(at))
        : evaluator.get(node.id);
    if (!result.ok) throw new Error(`${key}: ${result.error}`);
    outputs[key] = result.value as number | number[];
  }
  return outputs;
}

function expectClose(actual: Outputs, expected: Outputs) {
  for (const [key, value] of Object.entries(expected)) {
    const got = actual[key];
    if (Array.isArray(value)) {
      expect(Array.isArray(got), key).toBe(true);
      for (const [i, v] of (value as number[]).entries()) {
        expect(close((got as number[])[i] ?? Number.NaN, v), `${key}[${i}]`).toBe(true);
      }
    } else {
      expect(close(got as number, value), `${key}: ${got} vs ${value}`).toBe(true);
    }
  }
}

describe("golden tools", () => {
  it("has the eight tools with vectors, patches and a reference each", () => {
    expect(goldenIds).toEqual([
      "cost",
      "kvcache",
      "lora",
      "metrics",
      "schedule",
      "softmax",
      "training",
      "weights",
    ]);
    for (const id of goldenIds) {
      expect(reference[id], id).toBeTypeOf("function");
      expect(goldenPatches[id], id).toBeTypeOf("string");
    }
  });

  describe.each(goldenIds)("%s", (id) => {
    const source = goldenSpecs[id] ?? "";
    const cases = JSON.parse(read(`vectors/${id}.json`)) as Case[];

    it("parses and validates cleanly, with the file name as app id", () => {
      const spec = parseSpec(source);
      expect(validate(spec)).toEqual([]);
      expect(spec.header?.id).toBe(id);
    });

    it.each(cases.map((c) => [c.name, c] as const))(
      "matches the reference on %s",
      (_, testCase) => {
        expectClose(reference[id]?.(testCase.inputs) ?? {}, testCase.expected);
        expectClose(evaluateCase(source, testCase.inputs), testCase.expected);
      },
    );

    it("its sample patch applies and still validates", () => {
      let next = source;
      for (const op of parsePatch(goldenPatches[id] ?? "")) next = applyPatch(next, op);
      expect(next).not.toBe(source);
      expect(validate(parseSpec(next))).toEqual([]);
    });
  });

  it("matches values checked by hand", () => {
    const value = (id: string, node: string, inputs: Inputs = {}) => {
      const spec = parseSpec(goldenSpecs[id] ?? "");
      const result = new SpecEvaluator(spec, inputs as InputValues).get(node);
      return result.ok ? (result.value as number) : Number.NaN;
    };
    expect(value("weights", "memory")).toBe(14);
    expect(value("weights", "memory", { precision: "int4" })).toBe(3.5);
    expect(value("lora", "params")).toBe(16_777_216);
    expect(value("kvcache", "gib")).toBe(1);
    expect(value("kvcache", "per_token")).toBe(128);
    expect(value("training", "steps")).toBe(4689);
    expect(value("training", "hours")).toBeCloseTo(1.95375, 10);
    expect(value("metrics", "precision")).toBe(0.8);
    expect(value("metrics", "accuracy")).toBe(0.97);
    expect(value("cost", "total")).toBeCloseTo(1.8, 10);
    expect(value("softmax", "top")).toBeCloseTo(
      Math.exp(2) / [2, 1, 0.5, 0, -1].reduce((s, l) => s + Math.exp(l), 0),
      12,
    );
  });

  it("pairs.jsonl has 10 English and 10 Russian prompts per tool, each with its spec", () => {
    const rows = read("pairs.jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(rows).toHaveLength(160);
    for (const id of goldenIds) {
      const mine = rows.filter((row) => row.tool === id);
      expect(mine.filter((row) => row.lang === "en")).toHaveLength(10);
      expect(mine.filter((row) => row.lang === "ru")).toHaveLength(10);
      for (const row of mine) expect(row.spec).toBe(goldenSpecs[id]);
    }
  });

  it("routes every golden prompt to its own tool in the mock", () => {
    const rows = read("pairs.jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const misses = rows
      .filter((row) => pickGolden(row.prompt) !== row.tool)
      .map((row) => `${row.id}: ${row.prompt}`);
    expect(misses).toEqual([]);
  });
});
