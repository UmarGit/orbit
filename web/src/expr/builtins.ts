export type Value = number | string | readonly (number | string)[];
export type NumberList = readonly number[];

export class ExprError extends Error {}

type Builtin = { arity: number | [number, number]; lazy?: boolean; call: (args: Value[]) => Value };

function numeric(value: Value, name: string): number | NumberList {
  if (typeof value === "string") throw new ExprError(`${name} expects numbers, got text`);
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item !== "number") throw new ExprError(`${name} expects a list of numbers`);
      return item;
    });
  }
  return value as number;
}

function list(value: Value, name: string): NumberList {
  const result = numeric(value, name);
  if (!Array.isArray(result)) throw new ExprError(`${name} expects a list`);
  return result;
}

function map(name: string, fn: (x: number) => number): Builtin {
  return {
    arity: 1,
    call: ([value]) => {
      const n = numeric(value ?? 0, name);
      return Array.isArray(n) ? n.map(fn) : fn(n as number);
    },
  };
}

function reduce(name: string, fn: (xs: NumberList) => number): Builtin {
  return {
    arity: [1, Number.POSITIVE_INFINITY],
    call: (args) => {
      if (args.length === 1) {
        const n = numeric(args[0] ?? 0, name);
        return Array.isArray(n) ? fn(n) : (n as number);
      }
      return fn(args.map((arg) => numeric(arg, name) as number));
    },
  };
}

export function softmax(xs: NumberList): number[] {
  const max = Math.max(...xs);
  const exps = xs.map((x) => Math.exp(x - max));
  const total = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / total);
}

export const builtins: Readonly<Record<string, Builtin>> = {
  exp: map("exp", Math.exp),
  log: map("log", Math.log),
  sqrt: map("sqrt", Math.sqrt),
  ceil: map("ceil", Math.ceil),
  floor: map("floor", Math.floor),
  round: map("round", Math.round),
  abs: map("abs", Math.abs),
  cos: map("cos", Math.cos),
  min: reduce("min", (xs) => Math.min(...xs)),
  max: reduce("max", (xs) => Math.max(...xs)),
  sum: reduce("sum", (xs) => xs.reduce((a, b) => a + b, 0)),
  mean: reduce("mean", (xs) => xs.reduce((a, b) => a + b, 0) / xs.length),
  softmax: { arity: 1, call: ([value]) => softmax(list(value ?? [], "softmax")) },
  range: {
    arity: 3,
    call: ([a, b, n]) => {
      const [start, end, count] = [a, b, n].map((v) => numeric(v ?? 0, "range"));
      if (typeof start !== "number" || typeof end !== "number" || typeof count !== "number") {
        throw new ExprError("range expects three numbers");
      }
      if (!Number.isInteger(count) || count < 1)
        throw new ExprError("range count must be a positive integer");
      if (count === 1) return [start];
      return Array.from({ length: count }, (_, i) => start + ((end - start) * i) / (count - 1));
    },
  },
  at: {
    arity: 2,
    call: ([value, index]) => {
      const xs = list(value ?? [], "at");
      const i = numeric(index ?? 0, "at");
      if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= xs.length) {
        throw new ExprError(`at index must be a whole number from 0 to ${xs.length - 1}`);
      }
      return xs[i] as number;
    },
  },
  if: { arity: 3, lazy: true, call: () => 0 },
};

export const constants: Readonly<Record<string, number>> = { pi: Math.PI };

export function builtinOf(name: string): Builtin | undefined {
  return Object.hasOwn(builtins, name) ? builtins[name] : undefined;
}

export function constantOf(name: string): number | undefined {
  return Object.hasOwn(constants, name) ? constants[name] : undefined;
}

export function acceptsArity(name: string, count: number): boolean {
  const builtin = builtinOf(name);
  if (!builtin) return false;
  const [min, max] = Array.isArray(builtin.arity) ? builtin.arity : [builtin.arity, builtin.arity];
  return count >= min && count <= max;
}
