import { parseSpec, validate } from "../spec";
import type { SpecHealth } from "./run";

export function healthOf(source: string, extraParseErrors = 0): SpecHealth {
  const spec = parseSpec(source);
  const diagnostics = validate(spec);
  const parseErrors = diagnostics.filter((d) => d.code === "parse_error").length;
  return {
    parseErrors: parseErrors + extraParseErrors,
    validationErrors: diagnostics.length - parseErrors,
    app: spec.header?.id ?? null,
    source,
  };
}
