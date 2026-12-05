import { describe, expect, it } from "vitest";
import {
  applyPatch,
  parseLine,
  parsePatch,
  parseSpec,
  SpecEvaluator,
  SpecLineError,
  validate,
} from ".";

describe("line parser", () => {
  it("parses every kind", () => {
    expect(parseLine('app a "A" icon=flame tint=orange size=l', 1, 0)).toMatchObject({
      kind: "app",
      id: "a",
      title: "A",
      icon: "flame",
      tint: "orange",
      size: "l",
    });
    expect(parseLine('slider T "Temp" 0.1..5 step=0.1 = 1 unit="x"', 1, 0)).toMatchObject({
      kind: "slider",
      min: 0.1,
      max: 5,
      step: 0.1,
      default: 1,
      unit: "x",
    });
    expect(parseLine('slider s "S" -1..1 = -0.5', 1, 0)).toMatchObject({ min: -1, default: -0.5 });
    expect(parseLine('number n "N" = 4096 unit=B', 1, 0)).toMatchObject({
      default: 4096,
      unit: "B",
    });
    expect(parseLine('select p "P" fp32|bf16 = bf16', 1, 0)).toMatchObject({
      options: ["fp32", "bf16"],
      default: "bf16",
    });
    expect(parseLine('select d "D" 64|128 = 128', 1, 0)).toMatchObject({
      options: [64, 128],
      default: 128,
    });
    expect(parseLine('toggle t "T" = on', 1, 0)).toMatchObject({ default: true });
    expect(parseLine('list l "L" = [2, -1, 0.5]', 1, 0)).toMatchObject({ default: [2, -1, 0.5] });
    expect(parseLine("let x = a * 2", 1, 0)).toMatchObject({ kind: "let", id: "x" });
    expect(parseLine('stat s "S" = a / 2 unit=GB format=0.00', 1, 0)).toMatchObject({
      unit: "GB",
      digits: 2,
    });
    expect(parseLine('bar b "B" = [1, 2] labels=["a", "b"] format=0', 1, 0)).toMatchObject({
      digits: 0,
    });
    expect(parseLine('line l "L" x=0..total y=x * 2', 1, 0)).toMatchObject({ kind: "line" });
    expect(parseLine('note "Hello"', 1, 2)).toMatchObject({
      kind: "note",
      id: "note-2",
      text: "Hello",
    });
  });

  it("reports clear errors", () => {
    const fails = (line: string, message: RegExp) =>
      expect(() => parseLine(line, 1, 0)).toThrow(
        expect.objectContaining({ message: expect.stringMatching(message) }),
      );
    fails('widget w "W"', /Unknown kind/);
    fails('slider s "S" 0..1', /Missing "= value"/);
    fails('slider s "S" 0..1 = 1 color=red', /Unknown attribute/);
    fails("stat s = 1", /label in quotes/);
    fails('toggle t "T" = maybe', /on or off/);
    fails('list l "L" = [a]', /constant/);
    fails('line l "L" y=x', /x=/);
    fails('app a "A" size=xl', /size/);
    expect(() => parseLine('stat s "S" = (1', 1, 0)).toThrow(SpecLineError);
  });
});

describe("incremental parsing", () => {
  const source = [
    'app demo "Demo" icon=flame tint=orange size=m',
    'slider a "A" 0..10 step=1 = 4',
    "let b = a * 2",
    'stat c "C" = b + 1',
    'note "Done"',
  ].join("\n");

  it("renders every prefix with stable nodes and a skeleton for the partial line", () => {
    const final = parseSpec(source).nodes.map((n) => n.id);
    for (let i = 0; i <= source.length; i++) {
      const prefix = parseSpec(source.slice(0, i), { complete: false });
      const ids = prefix.nodes.map((n) => n.id);
      expect(final.slice(0, ids.length)).toEqual(ids);
      expect(prefix.errors).toEqual([]);
    }
  });

  it("shows a partial kind only once the kind keyword is complete", () => {
    const base = 'app demo "Demo"\n';
    expect(parseSpec(`${base}sli`, { complete: false }).partial).toBeNull();
    expect(parseSpec(`${base}slider`, { complete: false }).partial).toBeNull();
    expect(parseSpec(`${base}slider a "A`, { complete: false }).partial).toBe("slider");
  });
});

describe("validator", () => {
  const codes = (source: string) => validate(parseSpec(source)).map((d) => d.code);

  it("accepts a well formed spec", () => {
    expect(codes('app a "A"\nslider x "X" 0..1 step=0.1 = 0.5\nstat y "Y" = x * 2')).toEqual([]);
  });

  it("reports each class of problem", () => {
    expect(codes('slider x "X" 0..1 = 0.5')).toContain("missing_header");
    expect(codes('app a "A"\nlet x = 1\nlet x = 2')).toContain("duplicate_id");
    expect(codes('app a "A"\nstat s "S" = nope * 2')).toContain("undefined_reference");
    expect(codes('app a "A"\nstat s "S" = tanh(1)')).toContain("unknown_function");
    expect(codes('app a "A"\nstat s "S" = toString(1)')).toContain("unknown_function");
    expect(codes('app a "A"\nstat s "S" = constructor')).toContain("undefined_reference");
    expect(codes('app a "A"\nstat s "S" = sqrt(1, 2)')).toContain("wrong_arity");
    expect(codes('app a "A"\nslider x "X" 0..1 = 2')).toContain("default_out_of_range");
    expect(codes('app a "A"\nslider x "X" 5..1 = 2')).toContain("bad_range");
    expect(codes('app a "A"\nselect p "P" a|b = c')).toContain("default_out_of_range");
    expect(codes('app a "A"\nlet x = y + 1\nlet y = x + 1')).toContain("cycle");
    expect(codes('app a "A"\nwidget w "W"')).toContain("parse_error");
    expect(codes('app a "A"\nnote "n"\nstat s "S" = note-1')).toContain("undefined_reference");
  });

  it("allows x inside a line but nowhere else", () => {
    expect(codes('app a "A"\nline l "L" x=0..10 y=x ^ 2')).toEqual([]);
    expect(codes('app a "A"\nstat s "S" = x')).toContain("undefined_reference");
  });
});

describe("evaluator", () => {
  const spec = parseSpec(
    [
      'app a "A"',
      'slider n "N" 1..10 step=1 = 2',
      'select mode "Mode" double|triple = double',
      'toggle on "On" = on',
      'let factor = if(mode == "double", 2, 3)',
      'stat out "Out" = n * factor * on',
      'stat bad "Bad" = loop',
      "let loop = bad + 1",
    ].join("\n"),
  );

  it("uses defaults, then the values it is given", () => {
    expect(new SpecEvaluator(spec, {}).get("out")).toEqual({ ok: true, value: 4 });
    expect(new SpecEvaluator(spec, { n: 5, mode: "triple" }).get("out")).toEqual({
      ok: true,
      value: 15,
    });
    expect(new SpecEvaluator(spec, { on: false }).get("out")).toEqual({ ok: true, value: 0 });
  });

  it("turns cycles into errors instead of hanging", () => {
    expect(new SpecEvaluator(spec, {}).get("bad").ok).toBe(false);
  });
});

describe("patches", () => {
  const source = 'app a "A"\nslider n "N" 0..10 step=1 = 2\nstat s "S" = n * 2\n';

  it("adds, removes, changes and replaces by id", () => {
    const ops = parsePatch(
      [
        '+ stat t "T" = n * 3',
        "- s",
        "~ n step=2 unit=GB",
        '= slider n "N" 0..20 step=2 = 4 unit=GB',
      ].join("\n"),
    );
    const [add, remove, change, replace] = ops;
    if (!add || !remove || !change || !replace) throw new Error("expected four ops");
    let next = applyPatch(source, add);
    expect(next).toContain('stat t "T" = n * 3');
    next = applyPatch(next, remove);
    expect(next).not.toContain('stat s "S"');
    next = applyPatch(next, change);
    expect(next).toContain('slider n "N" 0..10 step=2 = 2 unit=GB');
    next = applyPatch(next, replace);
    expect(next).toContain('slider n "N" 0..20 step=2 = 4 unit=GB');
    expect(validate(parseSpec(next))).toEqual([]);
  });

  it("refuses to touch ids that do not exist or to add duplicates", () => {
    expect(() => applyPatch(source, { op: "remove", id: "nope" })).toThrow();
    expect(() => applyPatch(source, { op: "add", line: 'stat s "S" = 1' })).toThrow();
    expect(() => parsePatch("* s")).toThrow();
  });
});
