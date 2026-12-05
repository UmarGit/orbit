import { useMotionValueEvent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber, playSweep, useMotionMode, useSpringSeries } from "../../motion";
import { type InputValue, type LineNode, type Plot, sampleAt } from "../../spec";
import { axisNumber } from "./format";

const width = 320;
const height = 100;

export type Frame = { lo: number; hi: number };

export function frameOf(ys: readonly number[]): Frame {
  let lo = Math.min(0, ...ys);
  let hi = Math.max(0, ...ys);
  if (hi - lo < 1e-12) hi = lo + 1;
  const pad = (hi - lo) * 0.08;
  if (hi > 0) hi += pad;
  if (lo < 0) lo -= pad;
  return { lo, hi };
}

export function yOf(value: number, { lo, hi }: Frame): number {
  return height - ((value - lo) / (hi - lo)) * height;
}

export function linePath(ys: readonly number[], frame: Frame): string {
  return ys
    .map((value, i) => {
      const x = (i / (ys.length - 1)) * width;
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${yOf(value, frame).toFixed(2)}`;
    })
    .join(" ");
}

export function valueAt(ys: readonly number[], t: number): number {
  const at = Math.min(1, Math.max(0, t)) * (ys.length - 1);
  const i = Math.min(ys.length - 2, Math.floor(at));
  const a = ys[i] ?? 0;
  const b = ys[i + 1] ?? a;
  return a + (b - a) * (at - i);
}

export function positionOf(x: number, plot: Pick<Plot, "low" | "high" | "log">): number {
  const t = plot.log
    ? Math.log(x / plot.low) / Math.log(plot.high / plot.low)
    : (x - plot.low) / (plot.high - plot.low);
  return Math.min(1, Math.max(0, t));
}

export function snapTo(value: number, low: number, high: number, step: number): number {
  const snapped = step > 0 ? low + Math.round((value - low) / step) * step : value;
  return Number(Math.min(high, Math.max(low, snapped)).toPrecision(12));
}

type Scrub = (key: string, value: InputValue) => void;

function usePlay(plot: Plot, onScrub: Scrub) {
  const [playing, setPlaying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const written = useRef<number | null>(null);
  const scrub = useRef(onScrub);
  scrub.current = onScrub;
  const focus = plot.focus;

  const end = (restore: { input: string; value: number } | null) => {
    stop.current?.();
    stop.current = null;
    written.current = null;
    setPlaying(false);
    if (restore) scrub.current(restore.input, restore.value);
  };
  const ended = useRef(end);
  ended.current = end;

  const start = useRef<{ input: string; value: number } | null>(null);
  const toggle = () => {
    if (stop.current) return end(start.current);
    if (!focus) return;
    const { low, high, log } = plot;
    start.current = { input: focus.input, value: focus.x };
    setPlaying(true);
    stop.current = playSweep(
      (t) => {
        const value = snapTo(sampleAt(low, high, log, t), low, high, focus.step);
        if (value === written.current) return;
        written.current = value;
        scrub.current(focus.input, value);
      },
      () => end(start.current),
    );
  };

  const x = focus?.x;
  useEffect(() => {
    if (written.current !== null && x !== undefined && Math.abs(x - written.current) > 1e-9) {
      ended.current(null);
    }
  }, [x]);
  useEffect(() => () => stop.current?.(), []);

  return { playing, toggle };
}

function PlayButton({ playing, onPress }: { playing: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={playing ? "Stop" : "Play"}
      title={playing ? "Stop" : "Play through the range"}
      className="grid size-4 shrink-0 place-items-center self-center rounded-full text-label-tertiary transition-colors hover:text-label-primary"
    >
      <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
        {playing ? (
          <rect x="2" y="2" width="6" height="6" rx="1" fill="currentColor" />
        ) : (
          <path d="M3 1.8v6.4L8.4 5z" fill="currentColor" />
        )}
      </svg>
    </button>
  );
}

type Props = { node: LineNode; plot: Plot; tint: string; onScrub: Scrub };

export function LineChart({ node, plot, tint, onScrub }: Props) {
  const frame = frameOf(plot.ys);
  const focus = plot.focus;
  const reduced = useMotionMode() === "reduced";
  const { playing, toggle } = usePlay(plot, onScrub);
  const series = useSpringSeries([
    ...plot.ys,
    frame.lo,
    frame.hi,
    focus ? positionOf(focus.x, plot) : 0,
  ]);
  const line = useRef<SVGPathElement>(null);
  const area = useRef<SVGPathElement>(null);
  const zero = useRef<SVGPathElement>(null);
  const guide = useRef<SVGPathElement>(null);
  const dot = useRef<SVGPathElement>(null);

  const paths = (latest: readonly number[]) => {
    const n = latest.length - 3;
    const [lo = 0, hi = 1, t = 0] = latest.slice(n);
    const current = { lo, hi };
    const points = latest.slice(0, n);
    const stroke = linePath(points, current);
    const base = yOf(0, current).toFixed(2);
    const fx = (t * width).toFixed(2);
    const fy = yOf(valueAt(points, t), current).toFixed(2);
    return {
      stroke,
      fill: `${stroke} L${width},${base} L0,${base} Z`,
      zero: `M0,${base} L${width},${base}`,
      guide: `M${fx},0 L${fx},${height}`,
      dot: `M${fx},${fy} l0,0.01`,
    };
  };

  useMotionValueEvent(series, "change", (latest) => {
    const next = paths(latest);
    line.current?.setAttribute("d", next.stroke);
    area.current?.setAttribute("d", next.fill);
    zero.current?.setAttribute("d", next.zero);
    guide.current?.setAttribute("d", next.guide);
    dot.current?.setAttribute("d", next.dot);
  });

  const initial = paths(series.get());
  const ticks = plot.log
    ? { low: plot.low, middle: sampleAt(plot.low, plot.high, true, 0.5), high: plot.high }
    : { low: plot.low, high: plot.high };
  return (
    <figure className="flex h-full flex-col gap-2">
      <figcaption className="flex items-baseline justify-between gap-3 text-footnote">
        <span className="truncate text-label-secondary">{node.label}</span>
        {focus ? (
          <span className="flex shrink-0 items-baseline gap-2 tabular text-label-tertiary">
            {reduced ? null : <PlayButton playing={playing} onPress={toggle} />}
            <span>
              <AnimatedNumber value={focus.y} format={axisNumber} className="text-label-primary" />
              {" at "}
              <AnimatedNumber value={focus.x} format={axisNumber} />
            </span>
          </span>
        ) : null}
      </figcaption>
      <div className="flex min-h-0 flex-1 gap-2">
        <svg
          className="h-full min-w-0 flex-1 overflow-hidden"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={node.label}
        >
          <path
            ref={zero}
            d={initial.zero}
            stroke="var(--color-separator)"
            vectorEffect="non-scaling-stroke"
          />
          <path ref={area} d={initial.fill} fill={tint} opacity={0.1} />
          <path
            ref={line}
            d={initial.stroke}
            fill="none"
            stroke={tint}
            strokeWidth={1.75}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {focus ? (
            <>
              <path
                ref={guide}
                d={initial.guide}
                stroke={tint}
                strokeOpacity={0.35}
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
              />
              <path
                ref={dot}
                d={initial.dot}
                stroke={tint}
                strokeWidth={7}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </>
          ) : null}
        </svg>
        <div className="flex w-10 shrink-0 flex-col justify-between text-caption text-label-tertiary">
          <AnimatedNumber value={Math.max(0, ...plot.ys)} format={axisNumber} className="tabular" />
          <AnimatedNumber value={Math.min(0, ...plot.ys)} format={axisNumber} className="tabular" />
        </div>
      </div>
      <div className="flex justify-between pr-12 text-caption text-label-tertiary">
        {Object.entries(ticks).map(([name, tick]) => (
          <AnimatedNumber key={name} value={tick} format={axisNumber} className="tabular" />
        ))}
      </div>
    </figure>
  );
}
