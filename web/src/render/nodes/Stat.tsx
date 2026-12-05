import { AnimatePresence } from "motion/react";
import { AnimatedNumber, BlurIn } from "../../motion";
import type { SpecEvaluator, StatNode } from "../../spec";
import { Formula } from "./Formula";
import { formatNumber } from "./format";

type Props = {
  node: StatNode;
  value: number | null;
  error?: string;
  evaluator: SpecEvaluator;
  open: boolean;
  onToggle: () => void;
  onMeasure: (height: number) => void;
};

export function Stat({ node, value, error, evaluator, open, onToggle, onMeasure }: Props) {
  const size = "text-value";
  return (
    <div className="flex flex-col">
      <button
        type="button"
        className="group flex flex-col gap-0.5 text-left"
        aria-expanded={open}
        title={open ? "Hide the math" : "Show the math"}
        onClick={onToggle}
      >
        <span className="flex items-center gap-1 text-footnote text-label-secondary">
          {node.label}
          <svg
            viewBox="0 0 8 8"
            className={`size-2 opacity-0 transition-[opacity,transform] group-hover:opacity-60 group-focus-visible:opacity-60 ${
              open ? "rotate-90 opacity-60" : ""
            }`}
            aria-hidden="true"
          >
            <path d="M2.5 1.5 5.5 4l-3 2.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </span>
        <span className="flex items-baseline gap-1">
          {value === null ? (
            <span className={`${size} text-label-tertiary`} title={error}>
              –
            </span>
          ) : (
            <AnimatedNumber
              className={size}
              value={value}
              format={(v) => formatNumber(v, node.digits)}
            />
          )}
          {node.unit ? (
            <span className="text-footnote text-label-tertiary">{node.unit}</span>
          ) : null}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <BlurIn key="math">
            <Formula expr={node.expr} evaluator={evaluator} onMeasure={onMeasure} />
          </BlurIn>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
