import {
  type Expr,
  evaluate,
  LexError,
  ParseError,
  parse,
  parseExpression,
  type Token,
  TokenCursor,
  tokenize,
} from "../expr";
import {
  type Comparison,
  type Kind,
  kinds,
  type PresetValue,
  type SayPart,
  type Size,
  type SpecNode,
  sizes,
} from "./types";

export class SpecLineError extends Error {}

type Attr = {
  key: string;
  token: Token;
  expr?: Expr;
  range?: [Expr, Expr];
  options?: (string | number)[];
};

const attrRules: Record<Kind, readonly string[]> = {
  app: ["icon", "tint", "size"],
  slider: ["step", "unit"],
  number: ["unit"],
  select: [],
  toggle: [],
  list: [],
  let: [],
  stat: ["unit", "format"],
  bar: ["labels", "unit", "format"],
  line: ["x", "y"],
  note: [],
  preset: [],
  flow: [],
  check: ["unit", "format"],
  solve: ["unit", "format"],
  grid: ["rows", "cols"],
  heat: ["cols", "format"],
  say: ["format"],
  dots: [],
  suggest: [],
};

export function sayParts(template: string): SayPart[] {
  const parts: SayPart[] = [];
  let rest = template;
  while (rest.length > 0) {
    const open = rest.indexOf("{");
    const close = rest.indexOf("}");
    if (close !== -1 && (open === -1 || close < open)) throw new SpecLineError('Unmatched "}"');
    if (open === -1) {
      parts.push({ text: rest });
      break;
    }
    if (open > 0) parts.push({ text: rest.slice(0, open) });
    const end = rest.indexOf("}", open);
    if (end === -1) throw new SpecLineError('Unmatched "{"');
    const source = rest.slice(open + 1, end);
    try {
      parts.push({ expr: parse(source) });
    } catch (error) {
      if (error instanceof ParseError || error instanceof LexError) {
        throw new SpecLineError(`Bad number in {${source}}: ${error.message}`);
      }
      throw error;
    }
    rest = rest.slice(end + 1);
  }
  return parts;
}

const exprAttrs = new Set(["labels", "y"]);
const rangeAttrs = new Set(["x"]);
const comparisons = new Set<string>(["<", "<=", ">", ">=", "==", "!="]);

function comparison(expr: Expr, what: string): { left: Expr; operator: Comparison; right: Expr } {
  if (expr.type !== "binary" || !comparisons.has(expr.operator)) {
    throw new SpecLineError(`${what} needs a comparison, like memory <= vram`);
  }
  return { left: expr.left, operator: expr.operator as Comparison, right: expr.right };
}

function options(cursor: TokenCursor): (string | number)[] {
  const result = [option(cursor)];
  while (cursor.isOp("|")) {
    cursor.next();
    result.push(option(cursor));
  }
  return result;
}

function constantList(cursor: TokenCursor, what: string): number[] {
  const result = evaluate(parseExpression(cursor), (name) => {
    throw new SpecLineError(`${what} must be constant, found "${name}"`);
  });
  if (!Array.isArray(result) || result.some((item) => typeof item !== "number")) {
    throw new SpecLineError(`${what} must be a list of numbers`);
  }
  return result as number[];
}

function presetValue(cursor: TokenCursor): PresetValue {
  if (cursor.isOp("-")) return signedNumber(cursor, "a number");
  const token = cursor.next();
  if (token.type === "number" || token.type === "string" || token.type === "ident") {
    return token.value;
  }
  throw new SpecLineError("Expected a value");
}

export function isKind(word: string): word is Kind {
  return (kinds as readonly string[]).includes(word);
}

export function parseLine(source: string, line: number, noteIndex: number): SpecNode {
  let tokens: Token[];
  try {
    tokens = tokenize(source);
  } catch (error) {
    if (error instanceof LexError) throw new SpecLineError(error.message);
    throw error;
  }
  try {
    return parseTokens(new TokenCursor(tokens, 0, source.length), line, noteIndex);
  } catch (error) {
    if (error instanceof ParseError) throw new SpecLineError(error.message);
    throw error;
  }
}

function word(cursor: TokenCursor, what: string): string {
  const token = cursor.next();
  if (token.type !== "ident") throw new SpecLineError(`Expected ${what}`);
  return token.value;
}

function text(cursor: TokenCursor, what: string): string {
  const token = cursor.next();
  if (token.type !== "string") throw new SpecLineError(`Expected ${what} in quotes`);
  return token.value;
}

function signedNumber(cursor: TokenCursor, what: string): number {
  const negative = cursor.isOp("-");
  if (negative) cursor.next();
  const token = cursor.next();
  if (token.type !== "number") throw new SpecLineError(`Expected ${what}`);
  return negative ? -token.value : token.value;
}

function bound(cursor: TokenCursor): Expr {
  const negative = cursor.isOp("-");
  if (negative) cursor.next();
  const token = cursor.next();
  if (token.type === "number")
    return { type: "number", value: negative ? -token.value : token.value };
  if (token.type === "ident" && !negative) return { type: "ident", name: token.value };
  throw new SpecLineError("Expected a number or a name in the range");
}

function option(cursor: TokenCursor): string | number {
  const token = cursor.next();
  if (token.type === "ident" || token.type === "string") return token.value;
  if (token.type === "number") return token.value;
  throw new SpecLineError("Expected an option");
}

function readAttr(cursor: TokenCursor, kind: Kind): Attr {
  const key = word(cursor, "an attribute");
  if (!attrRules[kind].includes(key))
    throw new SpecLineError(`Unknown attribute "${key}" on ${kind}`);
  cursor.expectOp("=");
  if ((key === "rows" || key === "cols") && kind === "grid") {
    const at = cursor.peek();
    if (!at) throw new SpecLineError(`Missing value for ${key}`);
    return { key, token: at, options: options(cursor) };
  }
  if (exprAttrs.has(key)) {
    const at = cursor.peek();
    if (!at) throw new SpecLineError(`Missing value for ${key}`);
    return { key, token: at, expr: parseExpression(cursor) };
  }
  if (rangeAttrs.has(key)) {
    const at = cursor.peek();
    if (!at) throw new SpecLineError(`Missing value for ${key}`);
    const low = bound(cursor);
    cursor.expectOp("..");
    return { key, token: at, range: [low, bound(cursor)] };
  }
  return { key, token: cursor.next() };
}

function isAttrStart(cursor: TokenCursor): boolean {
  return cursor.peek()?.type === "ident" && cursor.isOp("=", 1);
}

function readTail(
  cursor: TokenCursor,
  kind: Kind,
  readValue: (() => void) | null,
): Map<string, Attr> {
  const attrs = new Map<string, Attr>();
  let valueRead = readValue === null;
  while (!cursor.done) {
    if (isAttrStart(cursor)) {
      const attr = readAttr(cursor, kind);
      if (attrs.has(attr.key)) throw new SpecLineError(`Attribute "${attr.key}" is repeated`);
      attrs.set(attr.key, attr);
      continue;
    }
    if (!valueRead && cursor.isOp("=") && readValue) {
      cursor.next();
      readValue();
      valueRead = true;
      continue;
    }
    const token = cursor.peek();
    throw new SpecLineError(`Unexpected ${token?.type === "op" ? `"${token.value}"` : "input"}`);
  }
  if (!valueRead) throw new SpecLineError(`Missing "= value" on ${kind}`);
  return attrs;
}

function attrText(attr: Attr | undefined): string | undefined {
  if (!attr) return undefined;
  const { token } = attr;
  if (token.type === "string" || token.type === "ident") return token.value;
  if (token.type === "number") return token.raw;
  if (token.type === "op" && token.value === "|") return undefined;
  throw new SpecLineError(`Invalid value for ${attr.key}`);
}

function attrNumber(attr: Attr | undefined): number | undefined {
  if (!attr) return undefined;
  if (attr.token.type !== "number") throw new SpecLineError(`${attr.key} must be a number`);
  return attr.token.value;
}

function digitsOf(attr: Attr | undefined): number | undefined {
  if (!attr) return undefined;
  if (attr.token.type !== "number") throw new SpecLineError("format must look like 0.00");
  const [, decimals = ""] = attr.token.raw.split(".");
  return decimals.length;
}

function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}

function parseTokens(cursor: TokenCursor, line: number, noteIndex: number): SpecNode {
  const kind = word(cursor, "a kind");
  if (!isKind(kind)) throw new SpecLineError(`Unknown kind "${kind}"`);

  if (kind === "note" || kind === "suggest") {
    const value = text(cursor, `${kind} text`);
    if (!cursor.done) throw new SpecLineError(`Unexpected input after ${kind}`);
    return { kind, id: `${kind}-${noteIndex}`, line, text: value };
  }

  const id = word(cursor, "an id");

  if (kind === "let") {
    cursor.expectOp("=");
    const expr = parseExpression(cursor);
    if (!cursor.done) throw new SpecLineError("Unexpected input after expression");
    return { kind, id, line, expr };
  }

  if (kind === "say") {
    const template = text(cursor, "a sentence");
    const attrs = readTail(cursor, kind, null);
    return {
      kind,
      id,
      line,
      parts: sayParts(template),
      ...optional("digits", digitsOf(attrs.get("format"))),
    };
  }

  const label = text(cursor, kind === "app" ? "a title" : "a label");

  switch (kind) {
    case "app": {
      const attrs = readTail(cursor, kind, null);
      const size = attrText(attrs.get("size")) ?? "m";
      if (!(sizes as readonly string[]).includes(size))
        throw new SpecLineError("size must be s, m or l");
      return {
        kind,
        id,
        line,
        title: label,
        icon: attrText(attrs.get("icon")) ?? "chart",
        tint: attrText(attrs.get("tint")) ?? "graphite",
        size: size as Size,
      };
    }
    case "slider": {
      const min = signedNumber(cursor, "a minimum");
      cursor.expectOp("..");
      const max = signedNumber(cursor, "a maximum");
      let value = Number.NaN;
      const attrs = readTail(cursor, kind, () => {
        value = signedNumber(cursor, "a default");
      });
      return {
        kind,
        id,
        line,
        label,
        min,
        max,
        step: attrNumber(attrs.get("step")) ?? (max - min) / 100,
        default: value,
        ...optional("unit", attrText(attrs.get("unit"))),
      };
    }
    case "number": {
      let value = Number.NaN;
      const attrs = readTail(cursor, kind, () => {
        value = signedNumber(cursor, "a default");
      });
      return {
        kind,
        id,
        line,
        label,
        default: value,
        ...optional("unit", attrText(attrs.get("unit"))),
      };
    }
    case "select": {
      const options = [option(cursor)];
      while (cursor.isOp("|")) {
        cursor.next();
        options.push(option(cursor));
      }
      let value: string | number = "";
      readTail(cursor, kind, () => {
        value = option(cursor);
      });
      return { kind, id, line, label, options, default: value };
    }
    case "toggle": {
      let value = false;
      readTail(cursor, kind, () => {
        const state = word(cursor, "on or off");
        if (state !== "on" && state !== "off") throw new SpecLineError("Expected on or off");
        value = state === "on";
      });
      return { kind, id, line, label, default: value };
    }
    case "list": {
      let value: number[] = [];
      readTail(cursor, kind, () => {
        value = constantList(cursor, "A list default");
      });
      return { kind, id, line, label, default: value };
    }
    case "stat":
    case "bar": {
      let expr: Expr | null = null;
      const attrs = readTail(cursor, kind, () => {
        expr = parseExpression(cursor);
      });
      if (!expr) throw new SpecLineError("Missing expression");
      const common = {
        id,
        line,
        label,
        expr,
        ...optional("unit", attrText(attrs.get("unit"))),
        ...optional("digits", digitsOf(attrs.get("format"))),
      };
      if (kind === "stat") return { kind, ...common };
      const labels = attrs.get("labels")?.expr;
      return { kind, ...common, ...optional("labels", labels) };
    }
    case "preset": {
      const values: Record<string, PresetValue> = {};
      while (!cursor.done) {
        const key = word(cursor, "an input id");
        cursor.expectOp("=");
        if (Object.hasOwn(values, key)) throw new SpecLineError(`"${key}" is set twice`);
        values[key] = presetValue(cursor);
      }
      if (Object.keys(values).length === 0)
        throw new SpecLineError("A preset sets at least one input");
      return { kind, id, line, label, values };
    }
    case "flow": {
      const items: string[] = [];
      readTail(cursor, kind, () => {
        items.push(word(cursor, "an id"));
        while (cursor.isOp(",")) {
          cursor.next();
          items.push(word(cursor, "an id"));
        }
      });
      return { kind, id, line, label, items };
    }
    case "check": {
      let expr: Expr | null = null;
      const attrs = readTail(cursor, kind, () => {
        expr = parseExpression(cursor);
      });
      if (!expr) throw new SpecLineError("Missing comparison");
      return {
        kind,
        id,
        line,
        label,
        ...comparison(expr, "check"),
        ...optional("unit", attrText(attrs.get("unit"))),
        ...optional("digits", digitsOf(attrs.get("format"))),
      };
    }
    case "solve": {
      let goal: "max" | "min" = "max";
      let input = "";
      let condition: Expr | null = null;
      const attrs = readTail(cursor, kind, () => {
        const which = word(cursor, "max or min");
        if (which !== "max" && which !== "min") throw new SpecLineError("Expected max or min");
        goal = which;
        input = word(cursor, "an input id");
        if (word(cursor, "for") !== "for") throw new SpecLineError('Expected "for"');
        condition = parseExpression(cursor);
        comparison(condition, "solve");
      });
      if (!condition) throw new SpecLineError("Missing condition");
      return {
        kind,
        id,
        line,
        label,
        goal,
        input,
        condition,
        ...optional("unit", attrText(attrs.get("unit"))),
        ...optional("digits", digitsOf(attrs.get("format"))),
      };
    }
    case "grid": {
      let value: number[] = [];
      const attrs = readTail(cursor, kind, () => {
        value = constantList(cursor, "A grid default");
      });
      const rows = attrs.get("rows")?.options;
      const cols = attrs.get("cols")?.options;
      if (!rows || !cols) throw new SpecLineError("grid needs rows= and cols=");
      return { kind, id, line, label, rows, cols, default: value };
    }
    case "dots": {
      let expr: Expr | null = null;
      readTail(cursor, kind, () => {
        expr = parseExpression(cursor);
      });
      if (!expr) throw new SpecLineError("Missing expression");
      return { kind, id, line, label, expr };
    }
    case "heat": {
      let expr: Expr | null = null;
      const attrs = readTail(cursor, kind, () => {
        expr = parseExpression(cursor);
      });
      if (!expr) throw new SpecLineError("Missing expression");
      const cols = attrNumber(attrs.get("cols"));
      if (cols === undefined || !Number.isInteger(cols) || cols < 1) {
        throw new SpecLineError("heat needs cols=<whole number>");
      }
      return {
        kind,
        id,
        line,
        label,
        expr,
        cols,
        ...optional("digits", digitsOf(attrs.get("format"))),
      };
    }
    case "line": {
      const attrs = readTail(cursor, kind, null);
      const x = attrs.get("x")?.range;
      const y = attrs.get("y")?.expr;
      if (!x) throw new SpecLineError("line needs x=<min>..<max>");
      if (!y) throw new SpecLineError("line needs y=<expression>");
      return { kind, id, line, label, xMin: x[0], xMax: x[1], y };
    }
  }
}
