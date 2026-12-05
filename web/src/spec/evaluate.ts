import { type Expr, ExprError, evaluate, identifiersOf, type Value } from "../expr";
import type {
  BodyNode,
  CheckNode,
  InputNode,
  LineNode,
  PresetNode,
  SliderNode,
  SolveNode,
} from "./types";

export type InputValue = number | string | boolean | number[];
export type InputValues = Readonly<Record<string, InputValue>>;

export type Result = { ok: true; value: Value } | { ok: false; error: string };

export type Plot = {
  low: number;
  high: number;
  log: boolean;
  ys: number[];
  focus: { x: number; y: number; input: string; step: number } | null;
};

export function isLogRange(low: number, high: number): boolean {
  return low > 0 && high / low >= 100;
}

export function sampleAt(low: number, high: number, log: boolean, t: number): number {
  return log ? low * (high / low) ** t : low + (high - low) * t;
}

export function defaultsOf(nodes: readonly BodyNode[], previous: InputValues = {}): InputValues {
  const values: Record<string, InputValue> = {};
  for (const node of nodes) {
    if (!isInputNode(node)) continue;
    const kept = previous[node.id];
    if (kept !== undefined && isCompatible(node, kept)) values[node.id] = kept;
    else values[node.id] = node.default;
  }
  return values;
}

function isInputNode(node: BodyNode): node is InputNode {
  return ["slider", "number", "select", "toggle", "list", "grid"].includes(node.kind);
}

export function presetInput(node: InputNode, raw: string | number | boolean): InputValue | null {
  const value =
    node.kind === "toggle" && (raw === "on" || raw === "off")
      ? raw === "on"
      : node.kind === "select" && typeof raw === "string" && node.options.includes(Number(raw))
        ? Number(raw)
        : raw;
  return isCompatible(node, value) ? value : null;
}

export function presetValues(
  preset: PresetNode,
  nodes: readonly BodyNode[],
): Record<string, InputValue> {
  const result: Record<string, InputValue> = {};
  for (const [key, raw] of Object.entries(preset.values)) {
    const node = nodes.find((candidate) => candidate.id === key);
    if (!node || !isInputNode(node)) continue;
    const value = presetInput(node, raw);
    if (value !== null) result[key] = value;
  }
  return result;
}

export function isCompatible(node: InputNode, value: InputValue): boolean {
  switch (node.kind) {
    case "slider":
      return typeof value === "number" && value >= node.min && value <= node.max;
    case "number":
      return typeof value === "number";
    case "select":
      return (
        (typeof value === "string" || typeof value === "number") && node.options.includes(value)
      );
    case "toggle":
      return typeof value === "boolean";
    case "list":
      return Array.isArray(value);
    case "grid":
      return (
        Array.isArray(value) &&
        value.length === node.default.length &&
        value.every((item) => typeof item === "number")
      );
  }
}

function asValue(value: InputValue): Value {
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

export class SpecEvaluator {
  readonly #byId = new Map<string, BodyNode>();
  readonly #cache = new Map<string, Result>();
  readonly #visiting = new Set<string>();
  readonly #values: InputValues;
  readonly #nodes: BodyNode[];

  constructor(spec: { readonly nodes: readonly BodyNode[] }, values: InputValues) {
    for (const node of spec.nodes) if (!this.#byId.has(node.id)) this.#byId.set(node.id, node);
    this.#nodes = [...spec.nodes];
    this.#values = { ...defaultsOf(spec.nodes), ...values };
  }

  get values(): InputValues {
    return this.#values;
  }

  sides(node: CheckNode): { left: number; right: number; holds: boolean } | null {
    const left = this.#attempt(() => this.#number(evaluate(node.left, (n) => this.#value(n))));
    const right = this.#attempt(() => this.#number(evaluate(node.right, (n) => this.#value(n))));
    const holds = this.get(node.id);
    if (!left.ok || !right.ok || !holds.ok) return null;
    return { left: left.value as number, right: right.value as number, holds: holds.value === 1 };
  }

  #holds(condition: SolveNode["condition"], input: string, value: number): boolean {
    const trial = new SpecEvaluator({ nodes: this.#nodes }, { ...this.#values, [input]: value });
    const result = trial.#attempt(() => evaluate(condition, (name) => trial.#value(name)));
    return result.ok && typeof result.value === "number" && result.value !== 0;
  }

  #solve(node: SolveNode): number {
    const slider = this.#byId.get(node.input);
    if (slider?.kind !== "slider") throw new ExprError(`"${node.input}" is not a slider`);
    const steps = Math.max(0, Math.round((slider.max - slider.min) / slider.step));
    const at = (i: number) =>
      Math.min(slider.max, Number((slider.min + i * slider.step).toPrecision(12)));
    const ok = (i: number) => this.#holds(node.condition, slider.id, at(i));
    const [first, last] = node.goal === "max" ? [steps, 0] : [0, steps];
    if (ok(first)) return at(first);
    if (!ok(last)) return Number.NaN;
    let pass = last;
    let fail = first;
    while (Math.abs(fail - pass) > 1) {
      const mid = Math.floor((pass + fail) / 2);
      if (ok(mid)) pass = mid;
      else fail = mid;
    }
    return at(pass);
  }

  node(id: string): BodyNode | undefined {
    return this.#byId.get(id);
  }

  get(id: string): Result {
    const cached = this.#cache.get(id);
    if (cached) return cached;
    let result: Result;
    try {
      result = { ok: true, value: this.#resolve(id) };
    } catch (error) {
      if (!(error instanceof ExprError)) throw error;
      result = { ok: false, error: error.message };
    }
    this.#cache.set(id, result);
    return result;
  }

  labels(id: string): Result | null {
    const node = this.#byId.get(id);
    if (node?.kind !== "bar" || !node.labels) return null;
    const labels = node.labels;
    return this.#attempt(() => evaluate(labels, (name) => this.#value(name)));
  }

  sampleLine(node: LineNode, samples = 64): Result & { xMax?: number } {
    return this.#attempt(() => {
      const low = this.#number(evaluate(node.xMin, (name) => this.#value(name)));
      const high = this.#number(evaluate(node.xMax, (name) => this.#value(name)));
      return Array.from({ length: samples }, (_, i) => {
        const x = low + ((high - low) * i) / (samples - 1);
        return this.#number(evaluate(node.y, (name) => (name === "x" ? x : this.#value(name))));
      });
    });
  }

  plot(node: LineNode, samples = 64): Plot | null {
    const range = this.range(node);
    if (!range.ok || !Array.isArray(range.value)) return null;
    const [low, high] = range.value as number[];
    if (low === undefined || high === undefined || !(high > low)) return null;
    const log = isLogRange(low, high);
    const ys: number[] = [];
    for (let i = 0; i < samples; i++) {
      const y = this.lineAt(node, sampleAt(low, high, log, i / (samples - 1)));
      if (!y.ok || typeof y.value !== "number" || !Number.isFinite(y.value)) return null;
      ys.push(y.value);
    }
    const slider = this.#sweptSlider(node, low, high);
    const x = slider ? Number(this.#values[slider.id]) : Number.NaN;
    const y = Number.isFinite(x) ? this.lineAt(node, x) : null;
    const focus =
      slider && y?.ok && typeof y.value === "number" && Number.isFinite(y.value)
        ? { x, y: y.value, input: slider.id, step: slider.step }
        : null;
    return { low, high, log, ys, focus };
  }

  #sweptSlider(node: LineNode, low: number, high: number): SliderNode | null {
    const used = identifiersOf(node.y);
    const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
    for (const candidate of this.#byId.values()) {
      if (candidate.kind !== "slider" || used.has(candidate.id)) continue;
      if (close(candidate.min, low) && close(candidate.max, high)) return candidate;
    }
    return null;
  }

  value(expr: Expr): Result {
    return this.#attempt(() => evaluate(expr, (name) => this.#value(name)));
  }

  lineAt(node: LineNode, x: number): Result {
    return this.#attempt(() => evaluate(node.y, (name) => (name === "x" ? x : this.#value(name))));
  }

  range(node: LineNode): Result {
    return this.#attempt(() => [
      this.#number(evaluate(node.xMin, (name) => this.#value(name))),
      this.#number(evaluate(node.xMax, (name) => this.#value(name))),
    ]);
  }

  #attempt(run: () => Value): Result {
    try {
      return { ok: true, value: run() };
    } catch (error) {
      if (!(error instanceof ExprError)) throw error;
      return { ok: false, error: error.message };
    }
  }

  #number(value: Value): number {
    if (typeof value !== "number") throw new ExprError("Expected a number");
    return value;
  }

  #value(name: string): Value {
    const result = this.get(name);
    if (!result.ok) throw new ExprError(result.error);
    return result.value;
  }

  #resolve(id: string): Value {
    const node = this.#byId.get(id);
    if (!node) throw new ExprError(`"${id}" is not defined`);
    if (isInputNode(node)) {
      const value = this.#values[id];
      if (value === undefined) throw new ExprError(`"${id}" has no value`);
      return asValue(value);
    }
    if (node.kind === "solve") return this.#solve(node);
    if (node.kind === "check") {
      const { left, operator, right } = node;
      const expr = { type: "binary", operator, left, right } as const;
      return evaluate(expr, (name) => this.#value(name));
    }
    if (
      node.kind !== "let" &&
      node.kind !== "stat" &&
      node.kind !== "bar" &&
      node.kind !== "heat" &&
      node.kind !== "dots"
    ) {
      throw new ExprError(`"${id}" cannot be used in an expression`);
    }
    if (this.#visiting.has(id)) throw new ExprError(`"${id}" depends on itself`);
    this.#visiting.add(id);
    try {
      return evaluate(node.expr, (name) => this.#value(name));
    } finally {
      this.#visiting.delete(id);
    }
  }
}
