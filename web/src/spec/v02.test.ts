import { describe, expect, it } from "vitest";
import { type CheckNode, parseSpec, presetValues, SpecEvaluator, validate } from ".";

const memory = `app weights "Memory" icon=memory tint=blue size=m
slider params "Parameters" 0.1..70 step=0.1 = 7 unit=B
select precision "Precision" fp32|bf16|int4 = bf16
slider vram "GPU memory" 4..80 step=4 = 24 unit=GB
toggle cache "Cache" = off
let bits = if(precision == "fp32", 32, if(precision == "int4", 4, 16))
stat memory "Weight memory" = params * bits / 8 unit=GB format=0.0
check fits "Fits on the GPU" = memory <= vram unit=GB format=0.0
solve largest "Largest model that fits" = max params for memory <= vram unit=B format=0.0
solve smallest "Smallest GPU that fits" = min vram for memory <= vram unit=GB
preset small "Llama 3 8B" params=8 precision=bf16 cache=on
preset big "70B in int4" params=70 precision=int4
flow parts "Where memory goes" = memory, vram
`;

function evaluatorOf(source: string, values = {}) {
  const spec = parseSpec(source, { complete: true });
  return { spec, evaluator: new SpecEvaluator(spec, values) };
}

describe("grammar v0.2", () => {
  it("parses and validates every new kind", () => {
    const spec = parseSpec(memory, { complete: true });
    expect(spec.errors).toEqual([]);
    expect(validate(spec)).toEqual([]);
    expect(spec.nodes.map((node) => node.kind)).toContain("preset");
  });

  it("checks a comparison with its margin", () => {
    const { spec, evaluator } = evaluatorOf(memory);
    const fits = spec.nodes.find((node): node is CheckNode => node.kind === "check");
    expect(evaluator.get("fits")).toEqual({ ok: true, value: 1 });
    expect(fits && evaluator.sides(fits)).toEqual({ left: 14, right: 24, holds: true });
    const big = evaluatorOf(memory, { params: 20 });
    expect(big.evaluator.get("fits")).toEqual({ ok: true, value: 0 });
  });

  it("solves for the largest and smallest input that satisfy the condition", () => {
    const { evaluator } = evaluatorOf(memory);
    expect(evaluator.get("largest")).toEqual({ ok: true, value: 12 });
    expect(evaluatorOf(memory, { precision: "int4" }).evaluator.get("largest")).toEqual({
      ok: true,
      value: 48,
    });
    expect(evaluator.get("smallest")).toEqual({ ok: true, value: 16 });
    const none = evaluatorOf(memory, { params: 70, precision: "fp32" }).evaluator.get("smallest");
    expect(none.ok && Number.isNaN(none.value)).toBe(true);
  });

  it("resolves preset values against their inputs", () => {
    const spec = parseSpec(memory, { complete: true });
    const small = spec.nodes.find((node) => node.id === "small");
    expect(small?.kind === "preset" && presetValues(small, spec.nodes)).toEqual({
      params: 8,
      precision: "bf16",
      cache: true,
    });
  });

  it("reads grids by index and draws heat from expressions", () => {
    const { spec, evaluator } = evaluatorOf(`app m "M" icon=target tint=pink size=m
grid cm "Confusion matrix" rows="Actual yes"|"Actual no" cols="Predicted yes"|"Predicted no" = [80, 10, 20, 890]
stat precision "Precision" = at(cm, 0) / (at(cm, 0) + at(cm, 2)) format=0.000
heat shares "Share of examples" = cm / sum(cm) cols=2 format=0.00
`);
    expect(validate(spec)).toEqual([]);
    expect(evaluator.get("precision")).toEqual({ ok: true, value: 0.8 });
    expect(evaluator.get("shares")).toEqual({ ok: true, value: [0.08, 0.01, 0.02, 0.89] });
  });

  it("fills live numbers into say and counts dots", () => {
    const { spec, evaluator } = evaluatorOf(`app s "S" icon=target tint=pink size=m
slider accuracy "Accuracy" 0..1 step=0.01 = 0.9
say line "Out of 100 answers, {round(accuracy * 100)} are right." format=0
dots right "Right answers, out of 100" = accuracy * 100
suggest "add precision"
suggest "show errors too"
`);
    expect(validate(spec)).toEqual([]);
    const say = spec.nodes.find((node) => node.kind === "say");
    expect(
      say?.kind === "say" && say.parts.map((part) => ("text" in part ? part.text : "#")),
    ).toEqual(["Out of 100 answers, ", "#", " are right."]);
    const values =
      say?.kind === "say"
        ? say.parts.flatMap((part) => ("expr" in part ? [evaluator.value(part.expr)] : []))
        : [];
    expect(values).toEqual([{ ok: true, value: 90 }]);
    expect(evaluator.get("right")).toEqual({ ok: true, value: 90 });
    expect(spec.nodes.filter((node) => node.kind === "suggest").map((node) => node.id)).toEqual([
      "suggest-1",
      "suggest-2",
    ]);
  });

  it("reports broken links", () => {
    const codes = (source: string) =>
      validate(
        parseSpec(`app t "T" icon=chart tint=blue size=m\n${source}`, { complete: true }),
      ).map((d) => d.code);
    expect(codes('slider a "A" 0..10 step=1 = 5\npreset p "P" a=50')).toEqual([
      "default_out_of_range",
    ]);
    expect(codes('slider a "A" 0..10 step=1 = 5\npreset p "P" b=1')).toEqual([
      "undefined_reference",
    ]);
    expect(codes('number a "A" = 5\nsolve s "S" = max a for a <= 3')).toEqual([
      "undefined_reference",
    ]);
    expect(codes('note "x"\nflow f "F" = nothing')).toEqual(["undefined_reference"]);
    expect(codes('say s "Hello {missing}"')).toEqual(["undefined_reference"]);
    expect(codes('grid g "G" rows=a|b cols=c|d = [1, 2, 3]')).toEqual(["default_out_of_range"]);
    expect(codes('slider a "A" 0..10 step=1 = 5\ncheck c "C" = a <= 3\nstat s "S" = c')).toEqual([
      "undefined_reference",
    ]);
  });

  it("rejects malformed lines", () => {
    const errors = (line: string) =>
      parseSpec(`app t "T" icon=chart tint=blue size=m\n${line}`, { complete: true }).errors.length;
    expect(errors('check c "C" = a + b')).toBe(1);
    expect(errors('solve s "S" = biggest a for a <= 3')).toBe(1);
    expect(errors('solve s "S" = max a when a <= 3')).toBe(1);
    expect(errors('preset p "P"')).toBe(1);
    expect(errors('heat h "H" = [1, 2]')).toBe(1);
    expect(errors('grid g "G" = [1, 2]')).toBe(1);
    expect(errors('say s "Unclosed {round(x"')).toBe(1);
    expect(errors('say s "Stray } brace"')).toBe(1);
    expect(errors('say s "Bad {1 +}"')).toBe(1);
  });
});
