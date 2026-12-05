import { parseLine, SpecLineError } from "./line";

export type PatchOp =
  | { op: "add"; line: string }
  | { op: "remove"; id: string }
  | { op: "change"; id: string; attrs: [string, string][] }
  | { op: "replace"; line: string };

export class PatchError extends Error {}

export function parsePatchLine(raw: string): PatchOp | null {
  const source = raw.trim();
  if (source.length === 0) return null;
  const marker = source[0];
  const rest = source.slice(1).trim();
  switch (marker) {
    case "+":
      return { op: "add", line: rest };
    case "=":
      return { op: "replace", line: rest };
    case "-":
      if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(rest)) throw new PatchError("Expected an id after -");
      return { op: "remove", id: rest };
    case "~": {
      const [id, ...pairs] = rest.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
      if (!id) throw new PatchError("Expected an id after ~");
      const attrs = pairs.map((pair): [string, string] => {
        const at = pair.indexOf("=");
        if (at <= 0) throw new PatchError(`Expected key=value, got "${pair}"`);
        return [pair.slice(0, at), pair.slice(at + 1)];
      });
      return { op: "change", id, attrs };
    }
    default:
      throw new PatchError(`Unknown patch operation "${marker}"`);
  }
}

export function parsePatch(text: string): PatchOp[] {
  return text.split("\n").flatMap((line) => {
    const op = parsePatchLine(line);
    return op ? [op] : [];
  });
}

function idOf(line: string, index: number): string | null {
  try {
    return parseLine(line.trim(), index + 1, 0).id;
  } catch (error) {
    if (error instanceof SpecLineError) return null;
    throw error;
  }
}

function setAttr(line: string, key: string, value: string): string {
  const pattern = new RegExp(`(^|\\s)${key}=("[^"]*"|\\S+)`);
  if (pattern.test(line)) return line.replace(pattern, `$1${key}=${value}`);
  return `${line} ${key}=${value}`;
}

export function applyPatch(source: string, op: PatchOp): string {
  const lines = source.replace(/\n$/, "").split("\n");
  const indexOf = (id: string) => lines.findIndex((line, i) => idOf(line, i) === id);
  switch (op.op) {
    case "add": {
      const id = idOf(op.line, lines.length);
      if (id && indexOf(id) !== -1) throw new PatchError(`"${id}" already exists`);
      lines.push(op.line);
      break;
    }
    case "remove": {
      const at = indexOf(op.id);
      if (at === -1) throw new PatchError(`"${op.id}" does not exist`);
      lines.splice(at, 1);
      break;
    }
    case "replace": {
      const id = idOf(op.line, 0);
      const at = id ? indexOf(id) : -1;
      if (at === -1) throw new PatchError(`"${id ?? op.line}" does not exist`);
      lines[at] = op.line;
      break;
    }
    case "change": {
      const at = indexOf(op.id);
      if (at === -1) throw new PatchError(`"${op.id}" does not exist`);
      let line = lines[at] ?? "";
      for (const [key, value] of op.attrs) line = setAttr(line, key, value);
      lines[at] = line;
      break;
    }
  }
  return `${lines.join("\n")}\n`;
}
