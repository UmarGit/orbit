import { budget60, budget120, type FrameSummary, summarize } from "./frames";

export type RunKind = "build" | "patch";

export type RunMeta = {
  kind: RunKind;
  toolId: string;
  prompt: string;
  provider: string;
};

export type FrameHistogram = { upTo8: number; upTo17: number; upTo33: number; over33: number };

export type RunRecord = RunMeta & {
  startedAt: string;
  status: "done" | "cancelled";
  ttftMs: number | null;
  ttfnMs: number | null;
  ttiMs: number | null;
  durationMs: number;
  tokens: number;
  tokensPerSecond: number | null;
  patch: { ops: number; firstOpMs: number | null; latencyMs: number | null } | null;
  reservationShift: number | null;
  layoutShift: number | null;
  longFrames: { count: number; totalMs: number; blockingMs: number } | null;
  frames: FrameSummary & { histogram: FrameHistogram };
  spec: { parseErrors: number; validationErrors: number } | null;
};

export type SpecHealth = {
  parseErrors: number;
  validationErrors: number;
  app?: string | null;
  source?: string;
};

export type RunSupport = { layoutShift: boolean; longFrames: boolean };

export class RunRecorder {
  readonly meta: RunMeta;
  readonly #now: () => number;
  readonly #start: number;
  readonly #startedAt: string;
  readonly #support: RunSupport;
  #firstToken: number | null = null;
  #lastToken: number | null = null;
  #tokens = 0;
  #header: number | null = null;
  #settled: number | null = null;
  #firstNode: number | null = null;
  #interactive: number | null = null;
  #firstOp: number | null = null;
  #lastOp: number | null = null;
  #ops = 0;
  #shift = 0;
  #reservationShift = 0;
  #longFrames = { count: 0, totalMs: 0, blockingMs: 0 };
  #frames: number[] = [];

  constructor(meta: RunMeta, support: RunSupport, now: () => number = () => performance.now()) {
    this.meta = meta;
    this.#support = support;
    this.#now = now;
    this.#start = now();
    this.#startedAt = new Date().toISOString();
  }

  token(): void {
    const at = this.#now();
    this.#firstToken ??= at;
    this.#lastToken = at;
    this.#tokens++;
  }

  header(): void {
    this.#header ??= this.#now();
  }

  settled(): void {
    this.#settled ??= this.#now();
  }

  nodeShown(): void {
    this.#firstNode ??= this.#now();
  }

  interactive(): void {
    this.#interactive ??= this.#now();
  }

  op(): void {
    const at = this.#now();
    this.#firstOp ??= at;
    this.#lastOp = at;
    this.#ops++;
  }

  shift(value: number, hadRecentInput: boolean): void {
    if (this.#header === null || hadRecentInput) return;
    if (this.#settled === null) this.#reservationShift += value;
    else this.#shift += value;
  }

  longFrame(durationMs: number, blockingMs: number): void {
    this.#longFrames.count++;
    this.#longFrames.totalMs += durationMs;
    this.#longFrames.blockingMs += blockingMs;
  }

  frame(deltaMs: number): void {
    this.#frames.push(deltaMs);
  }

  finish(status: RunRecord["status"], spec: SpecHealth | null): RunRecord {
    const since = (at: number | null) => (at === null ? null : round(at - this.#start));
    const streaming =
      this.#firstToken !== null && this.#lastToken !== null
        ? this.#lastToken - this.#firstToken
        : 0;
    return {
      ...this.meta,
      startedAt: this.#startedAt,
      status,
      ttftMs: since(this.#firstToken),
      ttfnMs: since(this.#firstNode),
      ttiMs: since(this.#interactive),
      durationMs: round(this.#now() - this.#start),
      tokens: this.#tokens,
      tokensPerSecond:
        this.#tokens > 1 && streaming > 0 ? round(((this.#tokens - 1) * 1000) / streaming) : null,
      patch:
        this.meta.kind === "patch"
          ? { ops: this.#ops, firstOpMs: since(this.#firstOp), latencyMs: since(this.#lastOp) }
          : null,
      reservationShift: this.#support.layoutShift ? round(this.#reservationShift, 4) : null,
      layoutShift: this.#support.layoutShift ? round(this.#shift, 4) : null,
      longFrames: this.#support.longFrames
        ? {
            count: this.#longFrames.count,
            totalMs: round(this.#longFrames.totalMs),
            blockingMs: round(this.#longFrames.blockingMs),
          }
        : null,
      frames: { ...roundSummary(summarize(this.#frames)), histogram: histogramOf(this.#frames) },
      spec,
    };
  }
}

export function histogramOf(deltas: readonly number[]): FrameHistogram {
  const histogram = { upTo8: 0, upTo17: 0, upTo33: 0, over33: 0 };
  for (const delta of deltas) {
    if (delta <= budget120) histogram.upTo8++;
    else if (delta <= budget60) histogram.upTo17++;
    else if (delta <= budget60 * 2) histogram.upTo33++;
    else histogram.over33++;
  }
  return histogram;
}

function roundSummary(summary: FrameSummary): FrameSummary {
  return {
    ...summary,
    fps: round(summary.fps),
    p50: round(summary.p50),
    p95: round(summary.p95),
    worst: round(summary.worst),
  };
}

function round(value: number, digits = 1): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}
