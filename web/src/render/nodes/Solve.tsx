import { AnimatedNumber } from "../../motion";
import type { SolveNode } from "../../spec";
import { formatNumber } from "./format";

type Props = {
  node: SolveNode;
  value: number | null;
  current: number | null;
  onUse: (value: number) => void;
};

export function Solve({ node, value, current, onUse }: Props) {
  const found = value !== null && Number.isFinite(value);
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-footnote text-label-secondary">{node.label}</span>
      <span className="flex items-baseline gap-1">
        {found ? (
          <>
            <AnimatedNumber
              className="text-value"
              value={value}
              format={(v) => formatNumber(v, node.digits)}
            />
            {node.unit ? (
              <span className="text-footnote text-label-tertiary">{node.unit}</span>
            ) : null}
            {current !== value ? (
              <button
                type="button"
                onClick={() => onUse(value)}
                className="ml-2 self-center rounded-pill px-2 py-0.5 text-footnote text-label-secondary transition-colors hover:bg-fill-track hover:text-label"
              >
                Use
              </button>
            ) : null}
          </>
        ) : (
          <span className="text-body text-label-tertiary">None in range</span>
        )}
      </span>
    </div>
  );
}
