import type { DotsNode } from "../../spec";

const cells = Array.from({ length: 100 }, (_, i) => i);

export function filledOf(value: number): number {
  return Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : 0;
}

export function Dots({ node, value, tint }: { node: DotsNode; value: number; tint: string }) {
  const filled = filledOf(value);
  return (
    <figure className="flex h-full flex-col gap-2">
      <figcaption className="flex items-baseline justify-between gap-3 text-footnote">
        <span className="truncate text-label-secondary">{node.label}</span>
        <span className="shrink-0 tabular text-label-tertiary">
          <span className="text-label">{filled}</span> of 100
        </span>
      </figcaption>
      <div className="grid w-fit grid-cols-10 gap-1" role="img" aria-label={`${filled} of 100`}>
        {cells.map((i) => (
          <span key={i} className="relative size-2.5 rounded-full bg-fill-track">
            <span
              className="absolute inset-0 rounded-full transition-opacity duration-300"
              style={{
                background: tint,
                opacity: i < filled ? 0.85 : 0,
                transitionDelay: `${(i % 10) * 6}ms`,
              }}
            />
          </span>
        ))}
      </div>
    </figure>
  );
}
