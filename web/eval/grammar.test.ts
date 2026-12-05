import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { goldenPatches, goldenSpecs } from "../src/golden";
import { patchGrammar, specGrammar, toolGrammar, toolIds } from "../src/model/grammar";
import { Grammar } from "./gbnf";

const spec = new Grammar(specGrammar);
const patch = new Grammar(patchGrammar);
const data = join(import.meta.dirname, "../../research/data/orbit_v1/train.jsonl");

describe("constrained decoding grammar", () => {
  it("accepts every golden spec and patch", () => {
    for (const [id, source] of Object.entries(goldenSpecs))
      expect(spec.matches(source), id).toBe(true);
    for (const [id, source] of Object.entries(goldenPatches))
      expect(patch.matches(source), id).toBe(true);
  });

  it("accepts every training row", { timeout: 60_000 }, () => {
    const rows = readFileSync(data, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const rejected = rows.filter(
      (row) => !(row.task === "build" ? spec : patch).matches(row.output),
    );
    expect(rejected.map((row) => row.output)).toEqual([]);
  });

  it("rejects the syntax the v1 model invented", () => {
    const header = 'app t "T" icon=chart tint=green size=m\n';
    for (const line of [
      'stat hits "Hits" = 2 * dice * times = 48',
      'stat c "C" = a unit=%',
      'plot curve "Curve" x=x y=45 * x',
      'stat total "Area" = integral(45 * x, 0, 10)',
      'stat t "T" = a unit=s unit=area',
      'select s "Solvent" liquid=gold|water = water',
      "let $price = a / b",
    ])
      expect(spec.matches(`${header}${line}\n`), line).toBe(false);
    expect(spec.matches('app gold "Gold" icon=coin tint=gold size=m\n')).toBe(false);
    expect(spec.matches('app d "D" icon=mappin tint=green size=m\n')).toBe(false);
  });

  it("allows an empty patch, so the model can decline", () => {
    expect(patch.matches("")).toBe(true);
  });
});

describe("tool grammar", () => {
  const tool = new Grammar(toolGrammar);
  const v3 = join(import.meta.dirname, "../../research/data/orbit_v3_checked/train.jsonl");

  it("accepts every v3 training build", () => {
    const rows = readFileSync(v3, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .filter((row) => row.task === "build");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => !tool.matches(row.output)).map((row) => row.output)).toEqual([]);
  }, 60_000);

  it("allows only the 48 tool ids", () => {
    expect(toolIds).toHaveLength(48);
    for (const id of ["wd", "adamw", "shard_mem", "law", "alert_stats"])
      expect(tool.matches(`app ${id} "T" icon=chart tint=green size=m\n`), id).toBe(false);
    expect(tool.matches('app decay "T" icon=chart tint=green size=m\n')).toBe(true);
  });
});

describe("grammar limits", () => {
  const header = 'app t "T" icon=chart tint=green size=m\n';
  it("allows comparisons only in if, check and solve", () => {
    expect(spec.matches(`${header}stat a "A" = if(x < 2, 1, 0)\n`)).toBe(true);
    expect(spec.matches(`${header}stat a "A" = x == 48\n`)).toBe(false);
    expect(spec.matches(`${header}check c "Fits" = memory <= vram unit=GB format=0.0\n`)).toBe(
      true,
    );
    expect(spec.matches(`${header}check c "Fits" = memory + vram\n`)).toBe(false);
  });

  it("accepts the v0.2 lines", () => {
    for (const line of [
      'solve s "Largest batch" = max batch for total <= vram unit=GB',
      'preset t4 "T4" gpu=16 batch=4 precision=int4 label="x"',
      'flow f "Where memory goes" = weights, kv, activations',
      'grid cm "Confusion" rows="Actual yes"|"Actual no" cols="Predicted yes"|"Predicted no" = [80, 10, 20, 890]',
      'heat h "Shares" = cm / sum(cm) cols=2 format=0.00',
      'stat p "Precision" = at(cm, 0) / (at(cm, 0) + at(cm, 2))',
      'say s "Out of 100 answers, {round(accuracy * 100)} are right." format=0',
      'dots right "Right answers, out of 100" = accuracy * 100',
      'suggest "add an fp8 option"',
    ]) {
      expect(spec.matches(`${header}${line}\n`), line).toBe(true);
    }
    expect(spec.matches(`${header}solve s "S" = biggest a for a <= 3\n`)).toBe(false);
    expect(spec.matches(`${header}heat h "H" = x cols=0\n`)).toBe(false);
  });

  it("bounds formats and units", () => {
    expect(spec.matches(`${header}stat a "A" = x format=0.0000\n`)).toBe(true);
    expect(spec.matches(`${header}stat a "A" = x format=0.00000\n`)).toBe(false);
    expect(spec.matches(`${header}stat a "A" = x unit=0.00\n`)).toBe(false);
  });
});
