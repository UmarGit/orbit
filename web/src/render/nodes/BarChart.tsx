import { useMotionValueEvent } from "motion/react";
import { useRef } from "react";
import { useSpringSeries } from "../../motion";
import type { BarNode } from "../../spec";
import { formatNumber } from "./format";

type Props = { node: BarNode; labels: string[]; values: number[]; tint: string };

export function BarChart({ node, labels, values, tint }: Props) {
  const max = Math.max(1e-9, ...values);
  const series = useSpringSeries([...values, max]);
  const bars = useRef<(HTMLDivElement | null)[]>([]);
  const texts = useRef<(HTMLSpanElement | null)[]>([]);

  useMotionValueEvent(series, "change", (latest) => {
    const top = latest[latest.length - 1] ?? 1;
    for (let i = 0; i < labels.length; i++) {
      const value = latest[i] ?? 0;
      const bar = bars.current[i];
      const text = texts.current[i];
      if (bar) bar.style.transform = `scaleY(${Math.max(0, value / top)})`;
      if (text) text.textContent = formatNumber(value, node.digits);
    }
  });

  const initial = series.get();
  const initialTop = initial[initial.length - 1] ?? max;
  return (
    <figure className="flex h-full flex-col gap-2">
      <figcaption className="text-footnote text-label-secondary">{node.label}</figcaption>
      <div className="flex flex-1 items-end gap-2">
        {labels.map((label, i) => (
          <div key={label} className="flex h-full flex-1 flex-col items-center gap-1">
            <span
              ref={(el) => {
                texts.current[i] = el;
              }}
              className="tabular text-caption text-label-secondary"
            >
              {formatNumber(initial[i] ?? values[i] ?? 0, node.digits)}
            </span>
            <div className="relative w-full max-w-7 flex-1 overflow-hidden rounded-[6px] bg-fill-track">
              <div
                ref={(el) => {
                  bars.current[i] = el;
                }}
                className="absolute inset-0 origin-bottom rounded-[6px]"
                style={{
                  background: tint,
                  opacity: 0.7,
                  transform: `scaleY(${Math.max(0, (initial[i] ?? 0) / initialTop)})`,
                }}
              />
            </div>
            <span className="tabular text-caption text-label-tertiary">{label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
