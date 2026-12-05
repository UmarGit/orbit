import type { BinaryOperator, Expr } from "./ast";
import type { Operator, Token } from "./lexer";

export class ParseError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}

const infix: Partial<Record<Operator, { power: number; right?: boolean }>> = {
  "<": { power: 10 },
  "<=": { power: 10 },
  ">": { power: 10 },
  ">=": { power: 10 },
  "==": { power: 10 },
  "!=": { power: 10 },
  "+": { power: 20 },
  "-": { power: 20 },
  "*": { power: 30 },
  "/": { power: 30 },
  "^": { power: 50, right: true },
};

const prefixPower = 40;

export class TokenCursor {
  constructor(
    readonly tokens: readonly Token[],
    public index = 0,
    readonly end = Number.POSITIVE_INFINITY,
  ) {}

  peek(offset = 0): Token | undefined {
    return this.tokens[this.index + offset];
  }

  next(): Token {
    const token = this.tokens[this.index];
    if (!token) throw new ParseError("Unexpected end of line", this.end);
    this.index++;
    return token;
  }

  isOp(value: Operator, offset = 0): boolean {
    const token = this.peek(offset);
    return token?.type === "op" && token.value === value;
  }

  expectOp(value: Operator): Token {
    const token = this.next();
    if (token.type !== "op" || token.value !== value) {
      throw new ParseError(`Expected "${value}"`, token.at);
    }
    return token;
  }

  get done(): boolean {
    return this.index >= this.tokens.length;
  }
}

export function parseExpression(cursor: TokenCursor, minPower = 0): Expr {
  let left = parsePrefix(cursor);
  for (;;) {
    const token = cursor.peek();
    if (token?.type !== "op") break;
    const rule = infix[token.value];
    if (!rule || rule.power <= minPower) break;
    if (rule.power === 10 && isComparison(left)) {
      throw new ParseError("Comparisons cannot be chained", token.at);
    }
    cursor.next();
    const right = parseExpression(cursor, rule.right ? rule.power - 1 : rule.power);
    left = { type: "binary", operator: token.value as BinaryOperator, left, right };
  }
  return left;
}

function parsePrefix(cursor: TokenCursor): Expr {
  const token = cursor.next();
  switch (token.type) {
    case "number":
      return { type: "number", value: token.value };
    case "string":
      return { type: "string", value: token.value };
    case "ident":
      if (cursor.isOp("(")) return parseCall(cursor, token.value);
      return { type: "ident", name: token.value };
    case "op":
      if (token.value === "-") {
        return { type: "unary", operator: "-", operand: parseExpression(cursor, prefixPower) };
      }
      if (token.value === "(") {
        const inner = parseExpression(cursor);
        cursor.expectOp(")");
        return inner;
      }
      if (token.value === "[") return { type: "list", items: parseItems(cursor, "]") };
      throw new ParseError(`Unexpected "${token.value}"`, token.at);
  }
}

function parseCall(cursor: TokenCursor, name: string): Expr {
  cursor.expectOp("(");
  return { type: "call", name, args: parseItems(cursor, ")") };
}

function parseItems(cursor: TokenCursor, close: "]" | ")"): Expr[] {
  const items: Expr[] = [];
  if (cursor.isOp(close)) {
    cursor.next();
    return items;
  }
  for (;;) {
    items.push(parseExpression(cursor));
    if (cursor.isOp(",")) {
      cursor.next();
      continue;
    }
    cursor.expectOp(close);
    return items;
  }
}

function isComparison(expr: Expr): boolean {
  return expr.type === "binary" && infix[expr.operator]?.power === 10;
}
