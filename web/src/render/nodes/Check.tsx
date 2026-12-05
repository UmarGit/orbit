import { AnimatedNumber } from "../../motion";
import type { CheckNode } from "../../spec";
import { formatNumber } from "./format";

type Sides = { left: number; right: number; holds: boolean };

export function marginOf(node: Pick<CheckNode, "operator">, sides: Sides) {
  const below = node.operator === "<" || node.operator === "<=";
  const above = node.operator === ">" || node.operator === ">=";
  if (!below && !above) return null;
  const gap = Math.abs(sides.left - sides.right);
  if (sides.holds) return { text: "to spare", gap, before: false };
  return { text: below ? "over by" : "short by", gap, before: true };
}

export function Check({ node, sides }: { node: CheckNode; sides: Sides | null }) {
  const margin = sides ? marginOf(node, sides) : null;
  const amount = margin ? (
    <>
      <AnimatedNumber value={margin.gap} format={(v) => formatNumber(v, node.digits ?? 1)} />
      {node.unit ? ` ${node.unit}` : ""}
    </>
  ) : null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-footnote text-label-secondary">{node.label}</span>
      {sides ? (
        <span className="flex items-baseline gap-1.5 text-body tabular">
          <span
            className={`text-headline ${sides.holds ? "text-label" : "text-critical"}`}
            aria-live="polite"
          >
            {sides.holds ? "Yes" : "No"}
          </span>
          {margin ? (
            <span className="text-label-tertiary">
              {margin.before ? (
                <>
                  {margin.text} {amount}
                </>
              ) : (
                <>
                  {amount} {margin.text}
                </>
              )}
            </span>
          ) : null}
        </span>
      ) : (
        <span className="text-headline text-label-tertiary">–</span>
      )}
    </div>
  );
}
