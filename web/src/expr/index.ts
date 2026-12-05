export { callsOf, type Expr, identifiersOf } from "./ast";
export {
  acceptsArity,
  builtinOf,
  constantOf,
  ExprError,
  softmax,
  type Value,
} from "./builtins";
export { type Env, evaluate } from "./evaluate";
export { LexError, type Token, tokenize } from "./lexer";
export { ParseError, parseExpression, TokenCursor } from "./parse";

import type { Expr } from "./ast";
import { tokenize } from "./lexer";
import { ParseError, parseExpression, TokenCursor } from "./parse";

export function parse(source: string): Expr {
  const cursor = new TokenCursor(tokenize(source));
  const expr = parseExpression(cursor);
  const extra = cursor.peek();
  if (extra) throw new ParseError("Unexpected input after expression", extra.at);
  return expr;
}
