import { cancelFrame, frame, type MotionValue, useMotionValue } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { springs } from "../springs";
import { useMotionMode } from "../useMotionMode";
import { SeriesSpring } from "./series";

export function useSpringSeries(target: readonly number[]): MotionValue<readonly number[]> {
  const [spring] = useState(() => new SeriesSpring(target, springs.smooth));
  const output = useMotionValue<readonly number[]>(target);
  const reduced = useMotionMode() === "reduced";
  const running = useRef<((data: { delta: number }) => void) | null>(null);
  const key = target.join(",");

  useEffect(() => {
    const next = key === "" ? [] : key.split(",").map(Number);
    if (reduced) {
      spring.jump(next);
      output.set(spring.values);
      return;
    }
    spring.setTarget(next);
    if (running.current) return;
    const tick = ({ delta }: { delta: number }) => {
      const settled = spring.step(Math.min(delta, 64) / 1000);
      output.set([...spring.values]);
      if (settled && running.current) {
        cancelFrame(running.current);
        running.current = null;
      }
    };
    running.current = tick;
    frame.update(tick, true);
  }, [key, reduced, spring, output]);

  useEffect(
    () => () => {
      if (running.current) cancelFrame(running.current);
      running.current = null;
    },
    [],
  );

  return output;
}
