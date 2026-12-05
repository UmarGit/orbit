import { useId } from "react";
import type { SliderNode } from "../../spec";
import { digitsForStep, formatNumber } from "./format";

type Props = { node: SliderNode; value: number; tint: string; onChange: (value: number) => void };

export function Slider({ node, value, tint, onChange }: Props) {
  const id = useId();
  const fill = ((value - node.min) / (node.max - node.min)) * 100;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 text-footnote">
        <label htmlFor={id} className="truncate text-label-secondary">
          {node.label}
        </label>
        <span className="tabular text-label">
          {formatNumber(value, digitsForStep(node.step))}
          {node.unit ? <span className="ml-0.5 text-label-tertiary">{node.unit}</span> : null}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="range"
        min={node.min}
        max={node.max}
        step={node.step}
        value={value}
        style={{ "--fill": `${fill}%`, "--tint": tint } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
