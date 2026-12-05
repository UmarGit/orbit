import type { RunRecorder, RunSupport } from "./run";

type ShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
type LongFrameEntry = PerformanceEntry & { blockingDuration: number };

const entryTypes = (): readonly string[] =>
  typeof PerformanceObserver === "undefined" ? [] : PerformanceObserver.supportedEntryTypes;

export function runSupport(): RunSupport {
  const types = entryTypes();
  return {
    layoutShift: types.includes("layout-shift"),
    longFrames: types.includes("long-animation-frame"),
  };
}

export function observeRun(recorder: RunRecorder): () => void {
  const support = runSupport();
  const observers: PerformanceObserver[] = [];

  if (support.layoutShift) {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as ShiftEntry[])
        recorder.shift(entry.value, entry.hadRecentInput);
    });
    observer.observe({ type: "layout-shift" });
    observers.push(observer);
  }

  if (support.longFrames) {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LongFrameEntry[])
        recorder.longFrame(entry.duration, entry.blockingDuration);
    });
    observer.observe({ type: "long-animation-frame" });
    observers.push(observer);
  }

  let last = performance.now();
  let handle = requestAnimationFrame(function tick(now) {
    recorder.frame(now - last);
    last = now;
    handle = requestAnimationFrame(tick);
  });

  return () => {
    cancelAnimationFrame(handle);
    for (const observer of observers) {
      for (const entry of observer.takeRecords()) {
        if (entry.entryType === "layout-shift") {
          const shift = entry as ShiftEntry;
          recorder.shift(shift.value, shift.hadRecentInput);
        } else recorder.longFrame(entry.duration, (entry as LongFrameEntry).blockingDuration);
      }
      observer.disconnect();
    }
  };
}
