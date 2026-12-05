import { useReducedMotion } from "motion/react";

export type MotionMode = "full" | "reduced";

export function useMotionMode(): MotionMode {
  return useReducedMotion() ? "reduced" : "full";
}
