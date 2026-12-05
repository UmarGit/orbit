import type { BinaryOperator, Expr } from "./ast";
import { builtinOf, constantOf, ExprError, type Value } from "./builtins";

export type Env = (name: string) => Value;

export function evaluate(expr: Expr, env: Env): Value {
  switch (expr.type) {
    case "number":
    case "string":
      return expr.value;
    case "list":
      return expr.items.map((item) => {
        const value = evaluate(item, env);
        if (Array.isArray(value)) throw new ExprError("Lists cannot be nested");
        return value as number | string;
      });
    case "ident": {
      const constant = constantOf(expr.name);
      return constant !== undefined ? constant : env(expr.name);
    }
    case "unary":
      return elementwise("-", 0, evaluate(expr.operand, env));
    case "binary":
      return elementwise(expr.operator, evaluate(expr.left, env), evaluate(expr.right, env));
    case "call":
      return call(expr, env);
  }
}

function call(expr: Extract<Expr, { type: "call" }>, env: Env): Value {
  if (expr.name === "if") {
    const [condition, whenTrue, whenFalse] = expr.args;
    if (!condition || !whenTrue || !whenFalse) throw new ExprError("if expects three arguments");
    const test = evaluate(condition, env);
    if (typeof test !== "number") throw new ExprError("if expects a number condition");
    return evaluate(test !== 0 ? whenTrue : whenFalse, env);
  }
  const builtin = builtinOf(expr.name);
  if (!builtin) throw new ExprError(`Unknown function ${expr.name}`);
  return builtin.call(expr.args.map((arg) => evaluate(arg, env)));
}

function scalar(operator: BinaryOperator, a: number | string, b: number | string): number {
  if (typeof a === "string" || typeof b === "string") {
    if (operator === "==") return a === b ? 1 : 0;
    if (operator === "!=") return a !== b ? 1 : 0;
    throw new ExprError(`Cannot use ${operator} with text`);
  }
  switch (operator) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return a / b;
    case "^":
      return a ** b;
    case "<":
      return a < b ? 1 : 0;
    case "<=":
      return a <= b ? 1 : 0;
    case ">":
      return a > b ? 1 : 0;
    case ">=":
      return a >= b ? 1 : 0;
    case "==":
      return a === b ? 1 : 0;
    case "!=":
      return a !== b ? 1 : 0;
  }
}

function elementwise(operator: BinaryOperator, left: Value, right: Value): Value {
  const leftList = Array.isArray(left);
  const rightList = Array.isArray(right);
  if (!leftList && !rightList)
    return scalar(operator, left as number | string, right as number | string);
  if (leftList && rightList) {
    const a = left as readonly (number | string)[];
    const b = right as readonly (number | string)[];
    if (a.length !== b.length)
      throw new ExprError(`Lists differ in length (${a.length} and ${b.length})`);
    return a.map((item, i) => scalar(operator, item, b[i] ?? 0));
  }
  if (leftList)
    return (left as readonly (number | string)[]).map((item) =>
      scalar(operator, item, right as number),
    );
  return (right as readonly (number | string)[]).map((item) =>
    scalar(operator, left as number, item),
  );
}
