import { constantOf, type Expr, type Value } from "../expr";
import { axisNumber } from "./nodes/format";

export type Part =
  | { kind: "text"; text: string }
  | { kind: "name"; name: string }
  | { kind: "value"; value: number }
  | { kind: "sup"; parts: Part[] };

export type Lookup = (name: string) => Value | undefined;

const symbols: Record<string, string> = {
  "*": "×",
  "/": "÷",
  "<=": "≤",
  ">=": "≥",
  "!=": "≠",
  "==": "=",
};

function precedence(expr: Expr): number {
  if (expr.type === "binary") {
    if (expr.operator === "^") return 4;
    if (expr.operator === "*" || expr.operator === "/") return 2;
    if (expr.operator === "+" || expr.operator === "-") return 1;
    return 0;
  }
  if (expr.type === "unary") return 3;
  return 5;
}

const text = (value: string): Part => ({ kind: "text", text: value });

export function literal(value: number): Part[] {
  const size = Math.abs(value);
  const power = size >= 1e4 ? Math.log10(size) : Number.NaN;
  if (Number.isInteger(power)) {
    return [text(value < 0 ? "-10" : "10"), { kind: "sup", parts: [text(String(power))] }];
  }
  return [text(value.toLocaleString("en-US", { maximumFractionDigits: 6 }))];
}

function listText(items: readonly (number | string)[]): string {
  const shown = items
    .slice(0, 6)
    .map((item) => (typeof item === "number" ? axisNumber(item) : item));
  return `[${shown.join(", ")}${items.length > 6 ? ", …" : ""}]`;
}

function resolved(name: string, lookup?: Lookup): Part[] {
  if (!lookup || constantOf(name) !== undefined) return [{ kind: "name", name }];
  const value = lookup(name);
  if (typeof value === "number") return [{ kind: "value", value }];
  if (typeof value === "string") return [text(`"${value}"`)];
  if (Array.isArray(value)) return [text(listText(value))];
  return [{ kind: "name", name }];
}

export function printExpr(expr: Expr, lookup?: Lookup): Part[] {
  const wrap = (child: Expr, parens: boolean) => {
    const inner = printExpr(child, lookup);
    return parens ? [text("("), ...inner, text(")")] : inner;
  };
  switch (expr.type) {
    case "number":
      return literal(expr.value);
    case "string":
      return [text(`"${expr.value}"`)];
    case "ident":
      return resolved(expr.name, lookup);
    case "list":
      return [
        text("["),
        ...expr.items.flatMap((item, i) => [
          ...(i ? [text(", ")] : []),
          ...printExpr(item, lookup),
        ]),
        text("]"),
      ];
    case "unary":
      return [text("-"), ...wrap(expr.operand, precedence(expr.operand) < 3)];
    case "binary": {
      const own = precedence(expr);
      if (expr.operator === "^") {
        return [
          ...wrap(expr.left, precedence(expr.left) <= own),
          { kind: "sup", parts: printExpr(expr.right, lookup) },
        ];
      }
      const tight = expr.operator === "-" || expr.operator === "/";
      return [
        ...wrap(expr.left, precedence(expr.left) < own),
        text(` ${symbols[expr.operator] ?? expr.operator} `),
        ...wrap(expr.right, tight ? precedence(expr.right) <= own : precedence(expr.right) < own),
      ];
    }
    case "call": {
      const [first] = expr.args;
      if (expr.name === "sqrt" && first && expr.args.length === 1) {
        return [text("√"), ...wrap(first, precedence(first) < 5 || first.type === "call")];
      }
      if (expr.name === "abs" && first && expr.args.length === 1) {
        return [text("|"), ...printExpr(first, lookup), text("|")];
      }
      return [
        text(`${expr.name}(`),
        ...expr.args.flatMap((arg, i) => [...(i ? [text(", ")] : []), ...printExpr(arg, lookup)]),
        text(")"),
      ];
    }
  }
}

function partText(part: Part): string {
  if (part.kind === "text") return part.text;
  if (part.kind === "name") return part.name;
  if (part.kind === "value") return axisNumber(part.value);
  return `^${plainText(part.parts)}`;
}

export function plainText(parts: readonly Part[]): string {
  return parts.map(partText).join("");
}

export function hasNames(expr: Expr): boolean {
  switch (expr.type) {
    case "ident":
      return constantOf(expr.name) === undefined;
    case "list":
      return expr.items.some(hasNames);
    case "unary":
      return hasNames(expr.operand);
    case "binary":
      return hasNames(expr.left) || hasNames(expr.right);
    case "call":
      return expr.args.some(hasNames);
    default:
      return false;
  }
}
