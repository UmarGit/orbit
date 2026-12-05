import type { Spring } from "../springs";

export function resample(values: readonly number[], length: number): number[] {
  if (length === 0) return [];
  if (values.length === 0) return new Array(length).fill(0);
  if (values.length === 1 || length === 1) return new Array(length).fill(values[0] ?? 0);
  const out = new Array<number>(length);
  const last = values.length - 1;
  for (let i = 0; i < length; i++) {
    const position = (i / (length - 1)) * last;
    const lower = Math.floor(position);
    const upper = Math.min(last, lower + 1);
    const t = position - lower;
    out[i] = (values[lower] ?? 0) * (1 - t) + (values[upper] ?? 0) * t;
  }
  return out;
}

export class SeriesSpring {
  #position: number[];
  #velocity: number[];
  #target: number[];
  readonly #spring: Spring;

  constructor(initial: readonly number[], spring: Spring) {
    this.#position = [...initial];
    this.#velocity = new Array(initial.length).fill(0);
    this.#target = [...initial];
    this.#spring = spring;
  }

  get values(): readonly number[] {
    return this.#position;
  }

  setTarget(target: readonly number[]): void {
    if (target.length !== this.#position.length) {
      this.#position = resample(this.#position, target.length);
      this.#velocity = resample(this.#velocity, target.length);
    }
    this.#target = [...target];
  }

  jump(target: readonly number[]): void {
    this.#position = [...target];
    this.#velocity = new Array(target.length).fill(0);
    this.#target = [...target];
  }

  step(seconds: number): boolean {
    const { stiffness, damping, mass } = this.#spring;
    const substeps = Math.max(1, Math.ceil(seconds / (1 / 240)));
    const dt = seconds / substeps;
    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < this.#position.length; i++) {
        const x = this.#position[i] ?? 0;
        const v = this.#velocity[i] ?? 0;
        const force = -stiffness * (x - (this.#target[i] ?? 0)) - damping * v;
        const nextV = v + (force / mass) * dt;
        this.#velocity[i] = nextV;
        this.#position[i] = x + nextV * dt;
      }
    }
    return this.settled;
  }

  get settled(): boolean {
    for (let i = 0; i < this.#position.length; i++) {
      const target = this.#target[i] ?? 0;
      const scale = Math.max(1e-9, Math.abs(target) * 1e-4);
      if (Math.abs((this.#position[i] ?? 0) - target) > scale) return false;
      if (Math.abs(this.#velocity[i] ?? 0) > scale * 10) return false;
    }
    if (this.#position.length > 0) this.#position = [...this.#target];
    return true;
  }
}
