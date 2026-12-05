import { AnimatePresence, type HTMLMotionProps, motion } from "motion/react";
import type { ReactNode } from "react";
import { fade, springs } from "../springs";
import { useMotionMode } from "../useMotionMode";

export function MorphPresence({ children }: { children: ReactNode }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {children}
    </AnimatePresence>
  );
}

type ItemProps = Omit<HTMLMotionProps<"div">, "initial" | "animate" | "exit" | "transition"> & {
  enter?: "blur" | "fade";
};

export function MorphItem({ enter = "blur", ...props }: ItemProps) {
  const reduced = useMotionMode() === "reduced" || enter === "fade";
  return (
    <motion.div
      layout={reduced ? false : "position"}
      initial={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(6px)", y: 4 }}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0, transitionEnd: { filter: "none" } }}
      exit={{ opacity: 0 }}
      transition={{ default: fade, y: springs.smooth, layout: springs.smooth }}
      {...props}
    />
  );
}
