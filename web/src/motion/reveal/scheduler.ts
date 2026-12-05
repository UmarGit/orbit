export type FrameClock = {
  now(): number;
  request(callback: () => void): number;
  cancel(handle: number): void;
};

export type RevealOptions = {
  minSpacing: number;
  floorSpacing: number;
  pressure: number;
};

export const defaultRevealOptions: RevealOptions = {
  minSpacing: 56,
  floorSpacing: 16,
  pressure: 4,
};
export const reducedRevealOptions: RevealOptions = { minSpacing: 0, floorSpacing: 0, pressure: 1 };

export const animationFrameClock: FrameClock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export function spacingFor(queueLength: number, options: RevealOptions): number {
  if (queueLength <= options.pressure) return options.minSpacing;
  return Math.max(options.floorSpacing, (options.minSpacing * options.pressure) / queueLength);
}

export class RevealScheduler<T> {
  readonly #queue: T[] = [];
  readonly #onReveal: (item: T) => void;
  readonly #clock: FrameClock;
  #options: RevealOptions;
  #lastReveal = Number.NEGATIVE_INFINITY;
  #handle: number | null = null;
  #idleListeners = new Set<() => void>();

  constructor(
    onReveal: (item: T) => void,
    clock: FrameClock = animationFrameClock,
    options: RevealOptions = defaultRevealOptions,
  ) {
    this.#onReveal = onReveal;
    this.#clock = clock;
    this.#options = options;
  }

  get pending(): number {
    return this.#queue.length;
  }

  setOptions(options: RevealOptions): void {
    this.#options = options;
  }

  push(item: T): void {
    this.#queue.push(item);
    this.#schedule();
  }

  flush(): void {
    while (this.#queue.length > 0) this.#reveal();
    this.#notifyIdle();
  }

  clear(): void {
    this.#queue.length = 0;
    if (this.#handle !== null) this.#clock.cancel(this.#handle);
    this.#handle = null;
  }

  whenIdle(listener: () => void): () => void {
    if (this.#queue.length === 0) {
      listener();
      return () => {};
    }
    this.#idleListeners.add(listener);
    return () => this.#idleListeners.delete(listener);
  }

  #schedule(): void {
    if (this.#handle === null && this.#queue.length > 0) {
      this.#handle = this.#clock.request(this.#tick);
    }
  }

  #tick = (): void => {
    this.#handle = null;
    const now = this.#clock.now();
    if (now - this.#lastReveal >= spacingFor(this.#queue.length, this.#options)) {
      this.#lastReveal = now;
      this.#reveal();
      if (this.#queue.length === 0) this.#notifyIdle();
    }
    this.#schedule();
  };

  #reveal(): void {
    const item = this.#queue.shift();
    if (item !== undefined) this.#onReveal(item);
  }

  #notifyIdle(): void {
    const listeners = [...this.#idleListeners];
    this.#idleListeners.clear();
    for (const listener of listeners) listener();
  }
}
