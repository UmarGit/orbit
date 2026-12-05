import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { quickFade, springs } from "../../motion";
import type { SelectNode } from "../../spec";

type Option = string | number;
type Props = { node: SelectNode; value: Option; scope: string; onChange: (value: Option) => void };

export function Segmented({ node, value, scope, onChange }: Props) {
  const name = `${scope}-${node.id}`;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-footnote text-label-secondary">{node.label}</legend>
      <div className="flex h-8 rounded-control bg-fill-track p-0.5">
        {node.options.map((option) => {
          const selected = option === value;
          return (
            <label
              key={String(option)}
              className="relative grid flex-1 cursor-pointer place-items-center rounded-[8px] text-footnote has-focus-visible:outline-2 has-focus-visible:outline-label-secondary"
            >
              <input
                type="radio"
                name={name}
                value={String(option)}
                checked={selected}
                onChange={() => onChange(option)}
                className="sr-only"
              />
              {selected ? (
                <motion.span
                  layoutId={`segment-${name}`}
                  className="absolute inset-0 rounded-[8px] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_0.5px_rgb(0_0_0/0.06)]"
                  transition={springs.snappy}
                />
              ) : null}
              <motion.span
                layout="position"
                initial={mounted.current ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={{ opacity: quickFade, layout: springs.smooth }}
                className={`relative ${selected ? "font-medium text-label" : "text-label-secondary"}`}
              >
                {option}
              </motion.span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
