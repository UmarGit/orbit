import { isKind, parseLine, SpecLineError } from "./line";
import type { AppNode, BodyNode, Kind, LineError, ParsedSpec, SpecNode } from "./types";

type Parsed = { ok: true; node: SpecNode } | { ok: false; error: LineError };

export class SpecStream {
  #buffer = "";
  #lineNumber = 0;
  #implicit = { note: 0, suggest: 0 };
  readonly #parsed: Parsed[] = [];

  push(chunk: string): void {
    this.#buffer += chunk;
    let newline = this.#buffer.indexOf("\n");
    while (newline !== -1) {
      this.#consume(this.#buffer.slice(0, newline));
      this.#buffer = this.#buffer.slice(newline + 1);
      newline = this.#buffer.indexOf("\n");
    }
  }

  end(): void {
    if (this.#buffer.length > 0) this.#consume(this.#buffer);
    this.#buffer = "";
  }

  snapshot(): ParsedSpec {
    let header: AppNode | null = null;
    const nodes: BodyNode[] = [];
    const errors: LineError[] = [];
    for (const entry of this.#parsed) {
      if (!entry.ok) {
        errors.push(entry.error);
        continue;
      }
      const { node } = entry;
      if (node.kind === "app") {
        if (header === null && nodes.length === 0) header = node;
        else errors.push({ line: node.line, message: "The app line must come first, once" });
        continue;
      }
      nodes.push(node);
    }
    return { header, nodes, errors, partial: partialKind(this.#buffer) };
  }

  #consume(raw: string): void {
    this.#lineNumber++;
    const source = raw.trim();
    if (source.length === 0) return;
    const first = source.split(/\s/, 1)[0];
    const implicit = first === "note" || first === "suggest" ? first : null;
    try {
      const node = parseLine(source, this.#lineNumber, implicit ? this.#implicit[implicit] + 1 : 0);
      if (implicit && node.kind === implicit) this.#implicit[implicit]++;
      this.#parsed.push({ ok: true, node });
    } catch (error) {
      if (!(error instanceof SpecLineError)) throw error;
      this.#parsed.push({ ok: false, error: { line: this.#lineNumber, message: error.message } });
    }
  }
}

function partialKind(buffer: string): Kind | null {
  const match = /^\s*([a-z]+)\s/.exec(buffer);
  const word = match?.[1];
  return word && isKind(word) ? word : null;
}

export function parseSpec(source: string, options: { complete?: boolean } = {}): ParsedSpec {
  const stream = new SpecStream();
  stream.push(source);
  if (options.complete ?? true) stream.end();
  return stream.snapshot();
}
