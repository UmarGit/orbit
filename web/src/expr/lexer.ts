export type Token =
  | { type: "number"; value: number; raw: string; at: number }
  | { type: "string"; value: string; at: number }
  | { type: "ident"; value: string; at: number }
  | { type: "op"; value: Operator; at: number };

export type Operator =
  | "+"
  | "-"
  | "*"
  | "/"
  | "^"
  | "("
  | ")"
  | "["
  | "]"
  | ","
  | "<"
  | "<="
  | ">"
  | ">="
  | "=="
  | "!="
  | "="
  | ".."
  | "|";

export class LexError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}

const operators: readonly Operator[] = [
  "<=",
  ">=",
  "==",
  "!=",
  "..",
  "+",
  "-",
  "*",
  "/",
  "^",
  "(",
  ")",
  "[",
  "]",
  ",",
  "<",
  ">",
  "=",
  "|",
];

const numberPattern = /^(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?/;
const identPattern = /^[A-Za-z_][A-Za-z0-9_]*/;

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i] ?? "";
    if (char === " " || char === "\t") {
      i++;
      continue;
    }
    const rest = source.slice(i);
    const number = numberPattern.exec(rest);
    if (number) {
      tokens.push({ type: "number", value: Number(number[0]), raw: number[0], at: i });
      i += number[0].length;
      continue;
    }
    const ident = identPattern.exec(rest);
    if (ident) {
      tokens.push({ type: "ident", value: ident[0], at: i });
      i += ident[0].length;
      continue;
    }
    if (char === '"') {
      const { value, end } = readString(source, i);
      tokens.push({ type: "string", value, at: i });
      i = end;
      continue;
    }
    const op = operators.find((candidate) => rest.startsWith(candidate));
    if (op) {
      tokens.push({ type: "op", value: op, at: i });
      i += op.length;
      continue;
    }
    throw new LexError(`Unexpected character "${char}"`, i);
  }
  return tokens;
}

function readString(source: string, start: number): { value: string; end: number } {
  let value = "";
  let i = start + 1;
  while (i < source.length) {
    const char = source[i];
    if (char === "\\") {
      value += source[i + 1] ?? "";
      i += 2;
      continue;
    }
    if (char === '"') return { value, end: i + 1 };
    value += char;
    i++;
  }
  throw new LexError("Unterminated string", start);
}
