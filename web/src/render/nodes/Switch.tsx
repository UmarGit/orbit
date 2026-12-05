import { motion } from "motion/react";
import { springs } from "../../motion";
import type { ToggleNode } from "../../spec";

type Props = { node: ToggleNode; value: boolean; tint: string; onChange: (value: boolean) => void };

export function Switch({ node, value, tint, onChange }: Props) {
  return (
    <div className="flex h-full items-center justify-between gap-3 text-footnote">
      <span className="text-label-secondary">{node.label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={node.label}
        onClick={() => onChange(!value)}
        className="relative h-[22px] w-[38px] rounded-pill transition-colors duration-200"
        style={{ background: value ? tint : "var(--color-fill)" }}
      >
        <motion.span
          className="absolute top-[2px] left-[2px] size-[18px] rounded-pill bg-white shadow-[0_1px_3px_rgb(0_0_0/0.18)]"
          animate={{ x: value ? 16 : 0 }}
          transition={springs.snappy}
        />
      </button>
    </div>
  );
}
