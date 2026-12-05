export type FrameSummary = {
  count: number;
  fps: number;
  p50: number;
  p95: number;
  worst: number;
  over60: number;
  over120: number;
};

export const budget60 = 1000 / 60;
export const budget120 = 1000 / 120;
const tolerance = 1.5;

export class FrameRing {
  readonly #deltas: Float64Array;
  #size = 0;
  #next = 0;

  constructor(capacity = 240) {
    this.#deltas = new Float64Array(capacity);
  }

  push(delta: number): void {
    this.#deltas[this.#next] = delta;
    this.#next = (this.#next + 1) % this.#deltas.length;
    this.#size = Math.min(this.#size + 1, this.#deltas.length);
  }

  ordered(): number[] {
    const out: number[] = [];
    const start = this.#size < this.#deltas.length ? 0 : this.#next;
    for (let i = 0; i < this.#size; i++)
      out.push(this.#deltas[(start + i) % this.#deltas.length] ?? 0);
    return out;
  }

  summary(): FrameSummary {
    return summarize(this.ordered());
  }
}

export function summarize(deltas: readonly number[]): FrameSummary {
  if (deltas.length === 0)
    return { count: 0, fps: 0, p50: 0, p95: 0, worst: 0, over60: 0, over120: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const total = deltas.reduce((a, b) => a + b, 0);
  return {
    count: deltas.length,
    fps: (deltas.length * 1000) / total,
    p50: at(0.5),
    p95: at(0.95),
    worst: sorted[sorted.length - 1] ?? 0,
    over60: deltas.filter((d) => d > budget60 * tolerance).length,
    over120: deltas.filter((d) => d > budget120 * tolerance).length,
  };
}
