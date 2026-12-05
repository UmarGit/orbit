import { AnimatedNumber } from "../../motion";
import type { HeatNode } from "../../spec";
import { formatNumber } from "./format";

export function shadeOf(value: number, low: number, high: number): number {
  const t = high > low ? (value - low) / (high - low) : 1;
  return 0.08 + 0.52 * Math.min(1, Math.max(0, t));
}

export function Heat({ node, values, tint }: { node: HeatNode; values: number[]; tint: string }) {
  const low = Math.min(0, ...values);
  const high = Math.max(...values);
  return (
    <figure className="flex h-full flex-col gap-2">
      <figcaption className="text-footnote text-label-secondary">{node.label}</figcaption>
      <div
        className="grid min-h-0 flex-1 gap-1"
        style={{ gridTemplateColumns: `repeat(${node.cols}, minmax(0, 1fr))` }}
      >
        {values.map((value, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional
          <div key={i} className="relative grid place-items-center overflow-hidden rounded-[6px]">
            <div
              className="absolute inset-0 transition-opacity duration-300"
              style={{ background: tint, opacity: shadeOf(value, low, high) }}
            />
            <AnimatedNumber
              className="relative tabular text-footnote text-label"
              value={value}
              format={(v) => formatNumber(v, node.digits)}
            />
          </div>
        ))}
      </div>
    </figure>
  );
}
