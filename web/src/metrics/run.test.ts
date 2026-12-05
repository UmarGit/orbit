import { describe, expect, it } from "vitest";
import { histogramOf, RunRecorder } from "./run";

const meta = { kind: "build", toolId: "t", prompt: "p", provider: "mock" } as const;
const support = { layoutShift: true, longFrames: true };

function clock() {
  let now = 0;
  return { now: () => now, at: (ms: number) => (now = ms) };
}

describe("run recorder", () => {
  it("measures TTFT, TTFN, TTI and throughput from the start of the run", () => {
    const time = clock();
    const run = new RunRecorder(meta, support, time.now);
    time.at(300);
    run.token();
    time.at(350);
    run.header();
    time.at(400);
    run.token();
    run.nodeShown();
    time.at(500);
    run.token();
    run.nodeShown();
    time.at(900);
    run.interactive();
    run.interactive();
    time.at(1000);
    const record = run.finish("done", { parseErrors: 0, validationErrors: 0 });
    expect(record).toMatchObject({
      ttftMs: 300,
      ttfnMs: 400,
      ttiMs: 900,
      durationMs: 1000,
      tokens: 3,
      tokensPerSecond: 10,
      patch: null,
    });
  });

  it("splits layout shift into the header's reservation step and everything after it", () => {
    const run = new RunRecorder(meta, support, () => 0);
    run.shift(0.2, false);
    run.header();
    run.shift(0.03, false);
    run.settled();
    run.shift(0.01, false);
    run.shift(0.5, true);
    const record = run.finish("done", null);
    expect(record.reservationShift).toBe(0.03);
    expect(record.layoutShift).toBe(0.01);
  });

  it("reports null for APIs the browser does not have", () => {
    const run = new RunRecorder(meta, { layoutShift: false, longFrames: false }, () => 0);
    const record = run.finish("done", null);
    expect(record.layoutShift).toBeNull();
    expect(record.longFrames).toBeNull();
  });

  it("measures patch latency to the last applied operation", () => {
    const time = clock();
    const run = new RunRecorder({ ...meta, kind: "patch" }, support, time.now);
    time.at(200);
    run.op();
    time.at(450);
    run.op();
    expect(run.finish("done", null).patch).toEqual({ ops: 2, firstOpMs: 200, latencyMs: 450 });
  });

  it("buckets frame times against the 120 and 60 Hz budgets", () => {
    expect(histogramOf([8, 8.4, 16, 20, 40])).toEqual({
      upTo8: 1,
      upTo17: 2,
      upTo33: 1,
      over33: 1,
    });
  });
});
