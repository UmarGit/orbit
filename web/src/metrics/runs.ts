import { create } from "zustand";
import { observeRun, runSupport } from "./observe";
import { type RunMeta, type RunRecord, RunRecorder, type SpecHealth } from "./run";

export type ActiveRun = { recorder: RunRecorder; stop: () => void };

type RunsState = {
  runs: RunRecord[];
  clear: () => void;
};

export const useRuns = create<RunsState>((set) => ({
  runs: [],
  clear: () => set({ runs: [] }),
}));

let active: ActiveRun | null = null;

export function startRun(meta: RunMeta): RunRecorder {
  if (active) finishRun(active.recorder, "cancelled", null);
  const recorder = new RunRecorder(meta, runSupport());
  active = { recorder, stop: observeRun(recorder) };
  return recorder;
}

export function activeRun(): RunRecorder | null {
  return active?.recorder ?? null;
}

export function finishRun(
  recorder: RunRecorder,
  status: RunRecord["status"],
  spec: SpecHealth | null,
): void {
  if (active?.recorder !== recorder) return;
  active.stop();
  active = null;
  const record = recorder.finish(status, spec);
  if (status === "cancelled" && record.tokens === 0) return;
  useRuns.setState((state) => ({ runs: [...state.runs, record] }));
}

export function exportRuns(runs: readonly RunRecord[]): string {
  return JSON.stringify(
    {
      app: "orbit",
      exportedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      support: runSupport(),
      runs,
    },
    null,
    2,
  );
}

export function downloadRuns(runs: readonly RunRecord[]): void {
  const url = URL.createObjectURL(new Blob([exportRuns(runs)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `orbit-runs-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
