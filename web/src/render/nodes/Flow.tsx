import { useMotionValueEvent } from "motion/react";
import { Fragment, useRef } from "react";
import { AnimatedNumber, useSpringSeries } from "../../motion";
import type { FlowNode } from "../../spec";
import { formatNumber } from "./format";

export type FlowItem = { id: string; label: string; value: number; unit?: string; digits?: number };

export function Flow({ node, items, tint }: { node: FlowNode; items: FlowItem[]; tint: string }) {
  const values = items.map((item) => Math.max(0, item.value));
  const max = Math.max(1e-9, ...values);
  const series = useSpringSeries([...values, max]);
  const fills = useRef<(HTMLDivElement | null)[]>([]);

  const scale = (latest: readonly number[], i: number) =>
    Math.max(0.02, (latest[i] ?? 0) / (latest[latest.length - 1] || 1));
  useMotionValueEvent(series, "change", (latest) => {
    for (let i = 0; i < items.length; i++) {
      const fill = fills.current[i];
      if (fill) fill.style.transform = `scaleX(${scale(latest, i)})`;
    }
  });

  const initial = series.get();
  return (
    <figure className="flex h-full flex-col gap-2">
      <figcaption className="text-footnote text-label-secondary">{node.label}</figcaption>
      <div className="flex min-h-0 flex-1 items-stretch gap-1.5">
        {items.map((item, i) => (
          <Fragment key={item.id}>
            {i > 0 ? (
              <svg
                viewBox="0 0 8 12"
                className="w-2 shrink-0 self-center text-label-quaternary"
                aria-hidden="true"
              >
                <path d="M2 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            ) : null}
            <div className="relative flex min-w-0 flex-1 flex-col justify-end gap-0.5 overflow-hidden rounded-inner bg-fill-track px-2.5 py-2">
              <div
                ref={(el) => {
                  fills.current[i] = el;
                }}
                className="absolute inset-0 origin-left"
                style={{
                  background: tint,
                  opacity: 0.16,
                  transform: `scaleX(${scale(initial, i)})`,
                }}
              />
              <span className="relative truncate text-caption text-label-secondary">
                {item.label}
              </span>
              <span className="relative tabular text-footnote text-label">
                <AnimatedNumber value={item.value} format={(v) => formatNumber(v, item.digits)} />
                {item.unit ? <span className="ml-0.5 text-label-tertiary">{item.unit}</span> : null}
              </span>
            </div>
          </Fragment>
        ))}
      </div>
    </figure>
  );
}
