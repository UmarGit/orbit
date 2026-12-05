import { acceptsArity, builtinOf, callsOf, constantOf, type Expr, identifiersOf } from "../expr";
import { presetInput } from "./evaluate";
import { type BodyNode, isInput, type ParsedSpec } from "./types";

export type DiagnosticCode =
  | "parse_error"
  | "missing_header"
  | "duplicate_id"
  | "undefined_reference"
  | "unknown_function"
  | "wrong_arity"
  | "bad_range"
  | "default_out_of_range"
  | "cycle";

export type Diagnostic = { code: DiagnosticCode; line: number; message: string };

const referenceable = new Set([
  "slider",
  "number",
  "select",
  "toggle",
  "list",
  "let",
  "stat",
  "bar",
  "grid",
  "heat",
]);

const numeric = new Set(["slider", "number", "let", "stat"]);

export function expressionsOf(node: BodyNode): { exprs: Expr[]; locals: string[] } {
  switch (node.kind) {
    case "let":
    case "stat":
      return { exprs: [node.expr], locals: [] };
    case "bar":
      return { exprs: node.labels ? [node.expr, node.labels] : [node.expr], locals: [] };
    case "line":
      return { exprs: [node.xMin, node.xMax], locals: [] };
    case "check":
      return { exprs: [node.left, node.right], locals: [] };
    case "solve":
      return { exprs: [node.condition], locals: [] };
    case "heat":
    case "dots":
      return { exprs: [node.expr], locals: [] };
    case "say":
      return {
        exprs: node.parts.flatMap((part) => ("expr" in part ? [part.expr] : [])),
        locals: [],
      };
    default:
      return { exprs: [], locals: [] };
  }
}

function lineExpressions(node: BodyNode): { expr: Expr; locals: string[] }[] {
  if (node.kind === "line") {
    return [
      { expr: node.xMin, locals: [] },
      { expr: node.xMax, locals: [] },
      { expr: node.y, locals: ["x"] },
    ];
  }
  return expressionsOf(node).exprs.map((expr) => ({ expr, locals: [] }));
}

export function dependenciesOf(node: BodyNode): Set<string> {
  const deps = new Set<string>();
  for (const { expr, locals } of lineExpressions(node)) {
    for (const name of identifiersOf(expr)) {
      if (!locals.includes(name) && constantOf(name) === undefined) deps.add(name);
    }
  }
  return deps;
}

export function validate(spec: ParsedSpec): Diagnostic[] {
  const diagnostics: Diagnostic[] = spec.errors.map((error) => ({
    code: "parse_error",
    line: error.line,
    message: error.message,
  }));
  if (!spec.header)
    diagnostics.push({
      code: "missing_header",
      line: 1,
      message: "The first line must be an app line",
    });

  const byId = new Map<string, BodyNode>();
  for (const node of spec.nodes) {
    if (byId.has(node.id) || spec.header?.id === node.id) {
      diagnostics.push({
        code: "duplicate_id",
        line: node.line,
        message: `The id "${node.id}" is used twice`,
      });
      continue;
    }
    byId.set(node.id, node);
  }

  for (const node of spec.nodes) {
    diagnostics.push(...checkDefaults(node));
    diagnostics.push(...checkLinks(node, byId));
    for (const { expr, locals } of lineExpressions(node)) {
      for (const name of identifiersOf(expr)) {
        if (locals.includes(name) || constantOf(name) !== undefined) continue;
        const target = byId.get(name);
        if (!target || !referenceable.has(target.kind)) {
          diagnostics.push({
            code: "undefined_reference",
            line: node.line,
            message: `"${name}" is not defined`,
          });
        }
      }
      for (const { name, arity } of callsOf(expr)) {
        if (!builtinOf(name)) {
          diagnostics.push({
            code: "unknown_function",
            line: node.line,
            message: `Unknown function "${name}"`,
          });
        } else if (!acceptsArity(name, arity)) {
          diagnostics.push({
            code: "wrong_arity",
            line: node.line,
            message: `${name} does not take ${arity} arguments`,
          });
        }
      }
    }
  }

  diagnostics.push(...findCycles(spec.nodes, byId));
  return diagnostics.sort((a, b) => a.line - b.line);
}

function checkDefaults(node: BodyNode): Diagnostic[] {
  const at = (code: DiagnosticCode, message: string): Diagnostic[] => [
    { code, line: node.line, message },
  ];
  switch (node.kind) {
    case "slider":
      if (!(node.min < node.max))
        return at("bad_range", "The slider minimum must be below its maximum");
      if (!(node.step > 0)) return at("bad_range", "The slider step must be positive");
      if (node.default < node.min || node.default > node.max) {
        return at(
          "default_out_of_range",
          `The default ${node.default} is outside ${node.min}..${node.max}`,
        );
      }
      return [];
    case "select":
      if (!node.options.includes(node.default)) {
        return at(
          "default_out_of_range",
          `The default "${node.default}" is not one of the options`,
        );
      }
      return [];
    default:
      return [];
  }
}

function checkLinks(node: BodyNode, byId: Map<string, BodyNode>): Diagnostic[] {
  const at = (code: DiagnosticCode, message: string): Diagnostic => ({
    code,
    line: node.line,
    message,
  });
  const found: Diagnostic[] = [];
  switch (node.kind) {
    case "preset":
      for (const [key, raw] of Object.entries(node.values)) {
        const target = byId.get(key);
        if (!target || !isInput(target)) {
          found.push(at("undefined_reference", `"${key}" is not an input`));
        } else if (presetInput(target, raw) === null) {
          found.push(at("default_out_of_range", `${raw} does not fit the input "${key}"`));
        }
      }
      break;
    case "flow":
      for (const id of node.items) {
        const target = byId.get(id);
        if (!target || !numeric.has(target.kind)) {
          found.push(at("undefined_reference", `"${id}" is not a number the flow can show`));
        }
      }
      break;
    case "solve":
      if (byId.get(node.input)?.kind !== "slider") {
        found.push(at("undefined_reference", `"${node.input}" is not a slider`));
      }
      break;
    case "grid":
      if (node.rows.length * node.cols.length !== node.default.length) {
        found.push(
          at(
            "default_out_of_range",
            `The grid needs ${node.rows.length * node.cols.length} values, one per cell`,
          ),
        );
      }
      break;
    default:
      break;
  }
  return found;
}

function findCycles(nodes: readonly BodyNode[], byId: Map<string, BodyNode>): Diagnostic[] {
  const state = new Map<string, "visiting" | "done">();
  const reported = new Set<string>();
  const diagnostics: Diagnostic[] = [];

  const visit = (id: string, path: string[]) => {
    const node = byId.get(id);
    if (!node) return;
    const current = state.get(id);
    if (current === "done") return;
    if (current === "visiting") {
      const cycle = path.slice(path.indexOf(id));
      const key = [...cycle].sort().join(",");
      if (!reported.has(key)) {
        reported.add(key);
        diagnostics.push({
          code: "cycle",
          line: node.line,
          message: `Circular definition: ${[...cycle, id].join(" -> ")}`,
        });
      }
      return;
    }
    state.set(id, "visiting");
    for (const dep of dependenciesOf(node)) visit(dep, [...path, id]);
    state.set(id, "done");
  };

  for (const node of nodes) visit(node.id, []);
  return diagnostics;
}
