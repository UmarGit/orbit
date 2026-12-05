export type BinaryOperator = "+" | "-" | "*" | "/" | "^" | "<" | "<=" | ">" | ">=" | "==" | "!=";

export type Expr =
  | { type: "number"; value: number }
  | { type: "string"; value: string }
  | { type: "list"; items: Expr[] }
  | { type: "ident"; name: string }
  | { type: "unary"; operator: "-"; operand: Expr }
  | { type: "binary"; operator: BinaryOperator; left: Expr; right: Expr }
  | { type: "call"; name: string; args: Expr[] };

export function identifiersOf(expr: Expr, out = new Set<string>()): Set<string> {
  switch (expr.type) {
    case "ident":
      out.add(expr.name);
      break;
    case "list":
      for (const item of expr.items) identifiersOf(item, out);
      break;
    case "unary":
      identifiersOf(expr.operand, out);
      break;
    case "binary":
      identifiersOf(expr.left, out);
      identifiersOf(expr.right, out);
      break;
    case "call":
      for (const arg of expr.args) identifiersOf(arg, out);
      break;
  }
  return out;
}

export function callsOf(expr: Expr, out: { name: string; arity: number }[] = []) {
  switch (expr.type) {
    case "list":
      for (const item of expr.items) callsOf(item, out);
      break;
    case "unary":
      callsOf(expr.operand, out);
      break;
    case "binary":
      callsOf(expr.left, out);
      callsOf(expr.right, out);
      break;
    case "call":
      out.push({ name: expr.name, arity: expr.args.length });
      for (const arg of expr.args) callsOf(arg, out);
      break;
  }
  return out;
}
