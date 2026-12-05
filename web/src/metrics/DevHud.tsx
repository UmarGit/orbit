import { useEffect, useState } from "react";
import { modelSources, useModel } from "../model";
import { FrameGraph, Heading, Metric } from "./FrameGraph";
import type { RunRecord } from "./run";
import { downloadRuns, useRuns } from "./runs";

const speeds = [15, 60, 200] as const;

function useHudToggle(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (event.key === "`") setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return open;
}

export function DevHud() {
  const open = useHudToggle();
  return open ? <Hud /> : null;
}

const ms = (value: number | null | undefined) => (value == null ? "n/a" : `${Math.round(value)}`);

function Hud() {
  const runs = useRuns((state) => state.runs);
  const clear = useRuns((state) => state.clear);
  const last = runs.at(-1);

  return (
    <aside
      aria-label="Developer metrics"
      className="glass tabular fixed top-4 right-4 z-[60] flex w-[280px] flex-col gap-4 rounded-inner p-4 text-caption shadow-card"
    >
      <FrameGraph />
      {last ? <LastRun run={last} /> : null}
      <Source />
      <Speed />
      <div className="flex items-center justify-between border-separator border-t pt-3">
        <span className="text-label-secondary">
          {runs.length} {runs.length === 1 ? "run" : "runs"}
        </span>
        <div className="flex gap-1">
          <HudButton label="Clear" disabled={runs.length === 0} onClick={clear} />
          <HudButton
            label="Export JSON"
            disabled={runs.length === 0}
            onClick={() => downloadRuns(runs)}
          />
        </div>
      </div>
    </aside>
  );
}

function LastRun({ run }: { run: RunRecord }) {
  const errors = run.spec ? `${run.spec.parseErrors} / ${run.spec.validationErrors}` : "n/a";
  return (
    <section>
      <Heading
        title={run.kind === "build" ? "Last build" : "Last patch"}
        detail={run.status === "cancelled" ? "cancelled" : run.provider}
      />
      <dl className="mt-2 grid grid-cols-4 gap-x-1 gap-y-2">
        <Metric label="TTFT" value={ms(run.ttftMs)} />
        {run.patch ? (
          <>
            <Metric label="First op" value={ms(run.patch.firstOpMs)} />
            <Metric label="Patch" value={ms(run.patch.latencyMs)} />
            <Metric label="Ops" value={`${run.patch.ops}`} />
          </>
        ) : (
          <>
            <Metric label="TTFN" value={ms(run.ttfnMs)} />
            <Metric label="TTI" value={ms(run.ttiMs)} />
            <Metric label="Total" value={ms(run.durationMs)} />
          </>
        )}
        <Metric
          label="tok/s"
          value={run.tokensPerSecond == null ? "n/a" : `${Math.round(run.tokensPerSecond)}`}
        />
        <Metric
          label="Shift"
          value={run.layoutShift == null ? "n/a" : run.layoutShift.toFixed(3)}
        />
        <Metric label="LoAF" value={run.longFrames ? `${run.longFrames.count}` : "n/a"} />
        <Metric label="Errors" value={errors} />
      </dl>
    </section>
  );
}

function Choice<T extends string | number>({
  label,
  options,
  current,
  onPick,
}: {
  label: string;
  options: readonly T[];
  current: T;
  onPick: (value: T) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-label-secondary">{label}</span>
      <div className="flex rounded-control bg-fill-track p-0.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={current === option}
            onClick={() => onPick(option)}
            className={`h-5 min-w-9 rounded-[7px] px-1.5 transition-colors ${
              current === option ? "bg-surface text-label shadow-sm" : "text-label-secondary"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

function Speed() {
  const current = useModel((state) => state.timing.tokensPerSecond);
  const set = useModel((state) => state.setTokensPerSecond);
  return <Choice label="Mock speed, tok/s" options={speeds} current={current} onPick={set} />;
}

function Source() {
  const current = useModel((state) => state.source);
  const set = useModel((state) => state.setSource);
  const status = useModel((state) => state.status);
  const state =
    status.state === "loading"
      ? status.progress === null
        ? "starting"
        : `${Math.floor(status.progress * 100)}%`
      : status.state;
  return <Choice label={`Model, ${state}`} options={modelSources} current={current} onPick={set} />;
}

function HudButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-6 rounded-control px-2 font-medium text-label transition-colors hover:bg-glass-pressed disabled:text-label-tertiary"
    >
      {label}
    </button>
  );
}
