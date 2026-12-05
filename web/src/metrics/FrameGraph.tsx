import { useEffect, useRef, useState } from "react";
import { budget60, budget120, FrameRing, type FrameSummary } from "./frames";

const width = 248;
const height = 44;
const ceiling = 50;

export function FrameGraph() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [summary, setSummary] = useState<FrameSummary | null>(null);
  const ratio = window.devicePixelRatio;

  useEffect(() => {
    const ratio = window.devicePixelRatio;
    const ring = new FrameRing(width);
    const context = canvas.current?.getContext("2d");
    let last = performance.now();
    let handle = 0;
    let frames = 0;

    const draw = () => {
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const y = (ms: number) => height - (Math.min(ms, ceiling) / ceiling) * height;
      context.fillStyle = "rgb(0 0 0 / 0.08)";
      for (const ms of [budget60, budget120]) context.fillRect(0, y(ms), width, 1);
      ring.ordered().forEach((ms, i) => {
        context.fillStyle = ms > budget60 * 1.5 ? "rgb(196 84 64)" : "rgb(0 0 0 / 0.55)";
        context.fillRect(i, y(ms), 1, height - y(ms));
      });
    };

    const tick = (now: number) => {
      ring.push(now - last);
      last = now;
      draw();
      if (++frames % 15 === 0) setSummary(ring.summary());
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, []);

  return (
    <section>
      <Heading title="Frames" detail={summary ? `${summary.fps.toFixed(0)} fps` : ""} />
      <canvas
        ref={canvas}
        width={width * ratio}
        height={height * ratio}
        style={{ width, height }}
        className="mt-2"
      />
      <dl className="mt-2 grid grid-cols-4 gap-1">
        <Metric label="p50" value={summary ? summary.p50.toFixed(1) : ""} />
        <Metric label="p95" value={summary ? summary.p95.toFixed(1) : ""} />
        <Metric label="> 60 Hz" value={summary ? `${summary.over60}` : ""} />
        <Metric label="> 120 Hz" value={summary ? `${summary.over120}` : ""} />
      </dl>
    </section>
  );
}

export function Heading({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex justify-between">
      <span className="font-medium text-label">{title}</span>
      <span className="text-label-secondary">{detail}</span>
    </div>
  );
}

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-label-tertiary">{label}</dt>
      <dd className="truncate text-label" data-metric={label}>
        {value}
      </dd>
    </div>
  );
}
