import { useMotionValueEvent, useSpring } from "motion/react";
import { useEffect, useRef } from "react";
import { springs } from "../springs";
import { useMotionMode } from "../useMotionMode";

type Props = { value: number; format: (value: number) => string; className?: string };

export function AnimatedNumber({ value, format, className }: Props) {
  const reduced = useMotionMode() === "reduced";
  const spring = useSpring(value, springs.snappy);
  const text = useRef<HTMLSpanElement>(null);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    if (reduced) spring.jump(value);
    else spring.set(value);
  }, [value, reduced, spring]);

  useMotionValueEvent(spring, "change", (latest) => {
    if (text.current) text.current.textContent = formatRef.current(latest);
  });

  return (
    <span ref={text} className={`tabular ${className ?? ""}`}>
      {format(spring.get())}
    </span>
  );
}
