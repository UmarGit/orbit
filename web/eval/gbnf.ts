type Item =
  | { kind: "literal"; text: string }
  | { kind: "class"; negated: boolean; ranges: [string, string][] }
  | { kind: "ref"; name: string }
  | { kind: "group"; alternatives: Repeated[][] };
type Repeated = { item: Item; min: number; max: number };
type Rules = Map<string, Repeated[][]>;

function escaped(char: string): string {
  return char === "n" ? "\n" : char === "t" ? "\t" : char;
}

function parseRules(source: string): Rules {
  const rules: Rules = new Map();
  let name = "";
  let body = "";
  const flush = () => {
    if (name) rules.set(name, new Reader(body).alternatives(false));
  };
  for (const raw of source.split("\n")) {
    const line = raw.replace(/^\s*#.*$/, "");
    const head = /^([a-z][a-z0-9-]*)\s*::=(.*)$/.exec(line);
    if (head) {
      flush();
      name = head[1] ?? "";
      body = head[2] ?? "";
    } else if (line.trim()) body += ` ${line}`;
  }
  flush();
  return rules;
}

class Reader {
  at = 0;
  constructor(readonly text: string) {}

  skip() {
    while (/\s/.test(this.text[this.at] ?? "")) this.at++;
  }

  alternatives(inGroup: boolean): Repeated[][] {
    const result: Repeated[][] = [[]];
    while (true) {
      this.skip();
      const char = this.text[this.at];
      if (char === undefined || (inGroup && char === ")")) return result;
      if (char === "|") {
        this.at++;
        result.push([]);
        continue;
      }
      const item = this.item();
      result.at(-1)?.push({ item, ...this.repeat() });
    }
  }

  item(): Item {
    const char = this.text[this.at];
    if (char === '"') return { kind: "literal", text: this.quoted() };
    if (char === "[") return this.charClass();
    if (char === "(") {
      this.at++;
      const alternatives = this.alternatives(true);
      this.at++;
      return { kind: "group", alternatives };
    }
    const name = /^[a-z][a-z0-9-]*/.exec(this.text.slice(this.at))?.[0];
    if (!name) throw new Error(`Unexpected "${char}" in grammar at ${this.at}`);
    this.at += name.length;
    return { kind: "ref", name };
  }

  repeat(): { min: number; max: number } {
    const next = this.text[this.at];
    const simple = { "*": [0, Infinity], "+": [1, Infinity], "?": [0, 1] }[next ?? ""];
    if (simple) {
      this.at++;
      return { min: simple[0] ?? 0, max: simple[1] ?? 0 };
    }
    const braces = /^\{(\d+)(,(\d*))?\}/.exec(this.text.slice(this.at));
    if (!braces) return { min: 1, max: 1 };
    this.at += braces[0].length;
    const min = Number(braces[1]);
    const max = braces[2] === undefined ? min : braces[3] ? Number(braces[3]) : Infinity;
    return { min, max };
  }

  quoted(): string {
    let out = "";
    this.at++;
    while (this.text[this.at] !== '"') {
      if (this.text[this.at] === "\\") this.at++;
      const char =
        this.text[this.at - 1] === "\\" ? escaped(this.text[this.at] ?? "") : this.text[this.at];
      out += char;
      this.at++;
    }
    this.at++;
    return out;
  }

  charClass(): Item {
    this.at++;
    const negated = this.text[this.at] === "^";
    if (negated) this.at++;
    const ranges: [string, string][] = [];
    const read = () => {
      let char = this.text[this.at++] ?? "";
      if (char === "\\") char = escaped(this.text[this.at++] ?? "");
      return char;
    };
    while (this.text[this.at] !== "]") {
      const low = read();
      if (this.text[this.at] === "-" && this.text[this.at + 1] !== "]") {
        this.at++;
        ranges.push([low, read()]);
      } else ranges.push([low, low]);
    }
    this.at++;
    return { kind: "class", negated, ranges };
  }
}

export class Grammar {
  readonly #rules: Rules;
  #memo = new Map<string, Set<number>>();
  #text = "";

  constructor(source: string) {
    this.#rules = parseRules(source);
  }

  matches(text: string, root = "root"): boolean {
    this.#text = text;
    this.#memo = new Map();
    return this.#rule(root, 0).has(text.length);
  }

  #rule(name: string, at: number): Set<number> {
    const key = `${name}@${at}`;
    const cached = this.#memo.get(key);
    if (cached) return cached;
    const alternatives = this.#rules.get(name);
    if (!alternatives) throw new Error(`Unknown rule "${name}"`);
    const result = new Set<number>();
    this.#memo.set(key, result);
    for (const sequence of alternatives)
      for (const end of this.#sequence(sequence, at)) result.add(end);
    return result;
  }

  #sequence(sequence: Repeated[], at: number): Set<number> {
    let positions = new Set([at]);
    for (const step of sequence) {
      const next = new Set<number>();
      for (const position of positions)
        for (const end of this.#repeated(step, position)) next.add(end);
      positions = next;
      if (positions.size === 0) break;
    }
    return positions;
  }

  #repeated({ item, min, max }: Repeated, at: number): Set<number> {
    let frontier = new Set([at]);
    const result = new Set<number>(min === 0 ? [at] : []);
    for (let count = 1; count <= max && frontier.size > 0; count++) {
      const next = new Set<number>();
      for (const position of frontier)
        for (const end of this.#item(item, position))
          if (end !== position || count <= min) next.add(end);
      frontier = next;
      if (count >= min) for (const position of frontier) result.add(position);
    }
    return result;
  }

  #item(item: Item, at: number): Set<number> {
    switch (item.kind) {
      case "literal":
        return this.#text.startsWith(item.text, at) ? new Set([at + item.text.length]) : new Set();
      case "class": {
        const char = this.#text[at];
        if (char === undefined) return new Set();
        const inside = item.ranges.some(([low, high]) => char >= low && char <= high);
        return inside !== item.negated ? new Set([at + 1]) : new Set();
      }
      case "ref":
        return this.#rule(item.name, at);
      case "group": {
        const result = new Set<number>();
        for (const sequence of item.alternatives)
          for (const end of this.#sequence(sequence, at)) result.add(end);
        return result;
      }
    }
  }
}
