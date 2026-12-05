import { useEffect, useRef } from "react";
import { playSweep, useMotionMode } from "../../motion";
import {
  type BodyNode,
  type InputValue,
  type InputValues,
  type PresetNode,
  presetValues,
} from "../../spec";
import { formatNumber } from "./format";

type Props = {
  presets: PresetNode[];
  nodes: readonly BodyNode[];
  values: InputValues;
  tint: string;
  onApply: (values: Record<string, InputValue>) => void;
};

const same = (a: InputValue | undefined, b: InputValue) =>
  typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : a === b;

function summary(target: Record<string, InputValue>, nodes: readonly BodyNode[]): string {
  return Object.entries(target)
    .map(([key, value]) => {
      const node = nodes.find((candidate) => candidate.id === key);
      const unit = node && "unit" in node && node.unit ? ` ${node.unit}` : "";
      if (typeof value === "number")
        return `${formatNumber(value, Number.isInteger(value) ? 0 : 1)}${unit}`;
      if (typeof value === "boolean")
        return `${node && "label" in node ? node.label : key} ${value ? "on" : "off"}`;
      return String(value);
    })
    .join(" · ");
}

export function Presets({ presets, nodes, values, tint, onApply }: Props) {
  const reduced = useMotionMode() === "reduced";
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const apply = (target: Record<string, InputValue>) => {
    stop.current?.();
    const from = { ...values };
    const moving = Object.entries(target).filter(
      ([key, value]) => typeof value === "number" && typeof from[key] === "number",
    );
    const instant = Object.fromEntries(
      Object.entries(target).filter(([key]) => !moving.some(([m]) => m === key)),
    );
    if (reduced || moving.length === 0) return onApply(target);
    onApply(instant);
    stop.current = playSweep(
      (t) =>
        onApply(
          Object.fromEntries(
            moving.map(([key, value]) => {
              const start = from[key] as number;
              return [key, start + ((value as number) - start) * t];
            }),
          ),
        ),
      () => {
        stop.current = null;
        onApply(target);
      },
      0.45,
    );
  };

  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className="mb-2 text-footnote text-label-secondary">Scenarios</legend>
      {presets.map((preset) => {
        const target = presetValues(preset, nodes);
        const active = Object.entries(target).every(([key, value]) => same(values[key], value));
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            onClick={() => apply(target)}
            className="-mx-2 flex h-8 min-w-0 items-center gap-2 rounded-control px-2 text-left transition-colors hover:bg-fill-track focus-visible:outline-2 focus-visible:outline-label-secondary"
          >
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-pill transition-colors"
              style={{ backgroundColor: active ? tint : "var(--color-label-quaternary)" }}
            />
            <span
              className={`min-w-0 truncate text-footnote ${active ? "font-medium text-label" : "text-label"}`}
            >
              {preset.label}
            </span>
            <span className="ml-auto min-w-0 max-w-[55%] truncate pl-3 text-right text-footnote text-label-tertiary tabular-nums">
              {summary(target, nodes)}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
