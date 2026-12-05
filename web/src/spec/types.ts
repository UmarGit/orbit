import type { Expr } from "../expr";

export const kinds = [
  "app",
  "slider",
  "number",
  "select",
  "toggle",
  "list",
  "let",
  "stat",
  "bar",
  "line",
  "note",
  "preset",
  "flow",
  "check",
  "solve",
  "grid",
  "heat",
  "say",
  "dots",
  "suggest",
] as const;
export type Kind = (typeof kinds)[number];

export const sizes = ["s", "m", "l"] as const;
export type Size = (typeof sizes)[number];

type Base = { id: string; line: number };

export type AppNode = Base & {
  kind: "app";
  title: string;
  icon: string;
  tint: string;
  size: Size;
};
export type SliderNode = Base & {
  kind: "slider";
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
};
export type NumberNode = Base & { kind: "number"; label: string; default: number; unit?: string };
export type SelectNode = Base & {
  kind: "select";
  label: string;
  options: (string | number)[];
  default: string | number;
};
export type ToggleNode = Base & { kind: "toggle"; label: string; default: boolean };
export type ListNode = Base & { kind: "list"; label: string; default: number[] };
export type LetNode = Base & { kind: "let"; expr: Expr };
export type StatNode = Base & {
  kind: "stat";
  label: string;
  expr: Expr;
  unit?: string;
  digits?: number;
};
export type BarNode = Base & {
  kind: "bar";
  label: string;
  expr: Expr;
  labels?: Expr;
  unit?: string;
  digits?: number;
};
export type LineNode = Base & {
  kind: "line";
  label: string;
  xMin: Expr;
  xMax: Expr;
  y: Expr;
};
export type NoteNode = Base & { kind: "note"; text: string };
export type PresetValue = number | string | boolean;
export type PresetNode = Base & {
  kind: "preset";
  label: string;
  values: Readonly<Record<string, PresetValue>>;
};
export type FlowNode = Base & { kind: "flow"; label: string; items: string[] };
export type Comparison = "<" | "<=" | ">" | ">=" | "==" | "!=";
export type CheckNode = Base & {
  kind: "check";
  label: string;
  left: Expr;
  operator: Comparison;
  right: Expr;
  unit?: string;
  digits?: number;
};
export type SolveNode = Base & {
  kind: "solve";
  label: string;
  goal: "max" | "min";
  input: string;
  condition: Expr;
  unit?: string;
  digits?: number;
};
export type GridNode = Base & {
  kind: "grid";
  label: string;
  rows: (string | number)[];
  cols: (string | number)[];
  default: number[];
};
export type HeatNode = Base & {
  kind: "heat";
  label: string;
  expr: Expr;
  cols: number;
  digits?: number;
};

export type SayPart = { text: string } | { expr: Expr };
export type SayNode = Base & { kind: "say"; parts: SayPart[]; digits?: number };
export type DotsNode = Base & { kind: "dots"; label: string; expr: Expr };
export type SuggestNode = Base & { kind: "suggest"; text: string };

export type InputNode = SliderNode | NumberNode | SelectNode | ToggleNode | ListNode | GridNode;
export type OutputNode =
  | StatNode
  | BarNode
  | LineNode
  | NoteNode
  | FlowNode
  | CheckNode
  | SolveNode
  | HeatNode
  | SayNode
  | DotsNode
  | SuggestNode;
export type BodyNode = InputNode | LetNode | OutputNode | PresetNode;
export type SpecNode = AppNode | BodyNode;

export type LineError = { line: number; message: string };

export type ParsedSpec = {
  header: AppNode | null;
  nodes: BodyNode[];
  errors: LineError[];
  partial: Kind | null;
};

export function isInput(node: SpecNode): node is InputNode {
  return (
    node.kind === "slider" ||
    node.kind === "number" ||
    node.kind === "select" ||
    node.kind === "toggle" ||
    node.kind === "list" ||
    node.kind === "grid"
  );
}

export function isVisible(node: BodyNode): boolean {
  return node.kind !== "let";
}
