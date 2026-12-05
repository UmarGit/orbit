import { type Outputs, reference } from "../../shared/golden/reference/index.ts";
import type { Value } from "../src/expr";
import { patchGrammar, specGrammar } from "../src/model/grammar";
import { normalizePaste } from "../src/model/paste";
import {
  applyPatch,
  defaultsOf,
  type InputNode,
  type InputValue,
  isInput,
  type ParsedSpec,
  parsePatch,
  parseSpec,
  SpecEvaluator,
  validate,
} from "../src/spec";
import { Grammar } from "./gbnf";

export type Pair = {
  task: "build" | "patch";
  family: string;
  input: string;
  output: string;
  chart?: boolean;
  raw?: string;
  want?: string;
  straight?: boolean;
};

const grammars = { build: new Grammar(specGrammar), patch: new Grammar(patchGrammar) };
export type Check = { ok: boolean; problems: string[] };

const finite = (value: Value): boolean =>
  Array.isArray(value)
    ? value.every((item) => typeof item !== "number" || Number.isFinite(item))
    : typeof value !== "number" || Number.isFinite(value);

export function checkSpec(source: string, family?: string): string[] {
  const spec = parseSpec(source);
  const problems = spec.errors.map((error) => `line ${error.line}: ${error.message}`);
  if (!spec.header) problems.push("missing header");
  for (const diagnostic of validate(spec))
    problems.push(`${diagnostic.code}: ${diagnostic.message}`);
  if (problems.length > 0) return problems;
  problems.push(...checkValues(spec));
  if (family) problems.push(...checkReference(spec, family));
  return problems;
}

function checkValues(spec: ParsedSpec): string[] {
  const evaluator = new SpecEvaluator(spec, {});
  const problems: string[] = [];
  for (const node of spec.nodes) {
    if (node.kind === "solve") {
      const result = evaluator.get(node.id);
      if (!result.ok) problems.push(`${node.id}: ${result.error}`);
    }
    if (node.kind === "say") {
      for (const part of node.parts) {
        if (!("expr" in part)) continue;
        const result = evaluator.value(part.expr);
        if (!result.ok) problems.push(`${node.id}: ${result.error}`);
        else if (!finite(result.value)) problems.push(`${node.id}: not finite`);
      }
    }
    if (["let", "stat", "bar", "heat", "check", "dots"].includes(node.kind)) {
      const result = evaluator.get(node.id);
      if (!result.ok) problems.push(`${node.id}: ${result.error}`);
      else if (!finite(result.value)) problems.push(`${node.id}: not finite`);
    }
    if (node.kind === "line") {
      const result = evaluator.sampleLine(node);
      if (!result.ok) problems.push(`${node.id}: ${result.error}`);
      else if (!finite(result.value)) problems.push(`${node.id}: not finite`);
    }
  }
  return problems;
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

function checkReference(spec: ParsedSpec, family: string): string[] {
  const compute = reference[family];
  if (!compute) return [];
  let expected: Outputs;
  try {
    expected = compute(defaultsOf(spec.nodes));
  } catch {
    return [];
  }
  const evaluator = new SpecEvaluator(spec, {});
  const problems: string[] = [];
  for (const [id, want] of Object.entries(expected)) {
    const wanted = Array.isArray(want) ? want : [want];
    if (!wanted.every(Number.isFinite)) continue;
    if (!spec.nodes.some((node) => node.id === id)) continue;
    const result = evaluator.get(id);
    if (!result.ok) continue;
    const got = Array.isArray(result.value) ? result.value : [result.value];
    if (got.length !== wanted.length) continue;
    const same = got.every((v, i) => typeof v === "number" && close(v, wanted[i] ?? Number.NaN));
    if (!same)
      problems.push(
        `${id}: reference ${JSON.stringify(want)}, spec ${JSON.stringify(result.value)}`,
      );
  }
  return problems;
}

function outputsOf(spec: ParsedSpec, values: Record<string, unknown>): string {
  const evaluator = new SpecEvaluator(spec, values as never);
  return JSON.stringify(
    spec.nodes.map((node) => {
      if (node.kind === "check") return evaluator.sides(node);
      if (["stat", "bar", "heat", "solve", "dots"].includes(node.kind))
        return evaluator.get(node.id);
      if (node.kind === "say")
        return node.parts.map((part) => ("expr" in part ? evaluator.value(part.expr) : null));
      if (node.kind === "line") return evaluator.sampleLine(node);
      return null;
    }),
  );
}

function nudged(node: InputNode): unknown {
  switch (node.kind) {
    case "slider":
      return node.default === node.max ? node.min : node.max;
    case "number":
      return node.default * 2 + 1;
    case "select":
      return node.options.find((option) => option !== node.default);
    case "toggle":
      return !node.default;
    case "list":
    case "grid":
      return node.default.map((value) => value * 2 + 1);
  }
}

export function qualityOf(source: string): { charts: number; unused: string[] } {
  const spec = parseSpec(source);
  const base = outputsOf(spec, {});
  const unused = spec.nodes
    .filter(isInput)
    .filter((node) => outputsOf(spec, { [node.id]: nudged(node) }) === base)
    .map((node) => node.id);
  const charts = spec.nodes.filter((node) =>
    ["bar", "line", "flow", "heat", "dots"].includes(node.kind),
  ).length;
  return { charts, unused };
}

export function straightLines(source: string): string[] {
  const spec = parseSpec(source);
  const evaluator = new SpecEvaluator(spec, {});
  const straight: string[] = [];
  for (const node of spec.nodes) {
    if (node.kind !== "line") continue;
    const result = evaluator.sampleLine(node);
    if (!result.ok || !Array.isArray(result.value)) continue;
    const ys = result.value as number[];
    const span = Math.max(...ys) - Math.min(...ys);
    let bend = 0;
    for (let i = 1; i < ys.length - 1; i++)
      bend = Math.max(bend, Math.abs((ys[i + 1] ?? 0) - 2 * (ys[i] ?? 0) + (ys[i - 1] ?? 0)));
    if (bend <= 1e-6 * span || span === 0) straight.push(node.id);
  }
  return straight;
}

function afterOf(pair: Pair, output: string): string {
  if (pair.task === "build") return output;
  const at = pair.input.lastIndexOf("\n---\n");
  let after = `${pair.input.slice(0, at)}\n`;
  for (const op of parsePatch(output)) after = applyPatch(after, op);
  return after;
}

export function checkPair(pair: Pair): Check {
  const grammarProblems = grammars[pair.task].matches(pair.output) ? [] : ["outside the grammar"];
  if (pair.raw !== undefined && normalizePaste(pair.raw) !== pair.input)
    grammarProblems.push("input is not the normal form of raw");
  if (pair.task === "build") {
    const problems = [...grammarProblems, ...checkSpec(pair.output, pair.family)];
    if (problems.length === 0) {
      const quality = qualityOf(pair.output);
      if (quality.charts === 0 && pair.chart !== false) problems.push("no chart");
      for (const id of quality.unused) problems.push(`input ${id} changes nothing`);
      if (pair.want === undefined && !pair.straight)
        for (const id of straightLines(pair.output)) problems.push(`${id}: straight line`);
    }
    return { ok: problems.length === 0, problems };
  }
  const at = pair.input.lastIndexOf("\n---\n");
  if (at === -1) return { ok: false, problems: ["patch input has no --- separator"] };
  const before = `${pair.input.slice(0, at)}\n`;
  const problems = [
    ...grammarProblems,
    ...checkSpec(before).map((problem) => `before: ${problem}`),
  ];
  let after = before;
  try {
    const ops = parsePatch(pair.output);
    if (ops.length === 0) problems.push("empty patch");
    for (const op of ops) after = applyPatch(after, op);
  } catch (error) {
    problems.push(`patch: ${(error as Error).message}`);
    return { ok: false, problems };
  }
  if (after === before) problems.push("patch changes nothing");
  problems.push(...checkSpec(after, pair.family).map((problem) => `after: ${problem}`));
  return { ok: problems.length === 0, problems };
}

export type Score = {
  exact: boolean;
  valid: boolean;
  routed: boolean | null;
  formula: boolean | null;
  values: boolean | null;
};

const appId = (source: string): string | null => parseSpec(source).header?.id ?? null;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawn(node: InputNode, next: () => number): InputValue {
  switch (node.kind) {
    case "slider": {
      const steps = Math.floor((node.max - node.min) / node.step);
      return node.min + Math.round(next() * steps) * node.step;
    }
    case "number":
      return node.default * (0.5 + 1.5 * next());
    case "select":
      return node.options[Math.floor(next() * node.options.length)] ?? node.default;
    case "toggle":
      return next() < 0.5;
    case "list":
    case "grid":
      return node.default.map((value) => value * (0.5 + 1.5 * next()));
  }
}

const scored = ["stat", "check", "solve", "dots"];

function resultsOf(source: string, values: Record<string, InputValue>): Map<string, Value> {
  const spec = parseSpec(source);
  const evaluator = new SpecEvaluator(spec, values);
  const out = new Map<string, Value>();
  for (const node of spec.nodes) {
    if (!scored.includes(node.kind)) continue;
    const result = evaluator.get(node.id);
    if (result.ok) out.set(node.id, result.value);
  }
  return out;
}

function differs(a: Map<string, Value>, b: Map<string, Value>): boolean | null {
  let shared = 0;
  for (const [id, value] of a) {
    if (!b.has(id)) continue;
    shared += 1;
    const other = b.get(id);
    if (typeof value !== "number" || typeof other !== "number") continue;
    if (!(Number.isFinite(value) && Number.isFinite(other))) continue;
    if (Math.abs(value - other) > 1e-6 * Math.max(1, Math.abs(value), Math.abs(other))) return true;
  }
  return shared === 0 ? null : false;
}

export function scorePrediction(pair: Pair & { want: string }, points = 8): Score {
  const exact = pair.output.trim() === pair.want.trim();
  const valid = checkPair({
    task: pair.task,
    family: pair.family,
    input: pair.input,
    output: pair.output,
    want: pair.want,
  }).ok;
  const routed = pair.task === "build" ? appId(pair.output) === appId(pair.want) : null;
  if (!valid || exact || routed === false)
    return { exact, valid, routed, formula: exact ? false : null, values: exact ? false : null };
  const want = afterOf(pair, pair.want);
  const got = afterOf(pair, pair.output);
  const values = differs(resultsOf(want, {}), resultsOf(got, {}));
  const inputs = parseSpec(want).nodes.filter(isInput);
  const next = random(7);
  let formula: boolean | null = false;
  for (let i = 0; i < points && formula === false; i++) {
    const point: Record<string, InputValue> = {};
    for (const node of inputs) point[node.id] = drawn(node, next);
    formula = differs(resultsOf(want, point), resultsOf(got, point));
  }
  return { exact, valid, routed, formula, values };
}
