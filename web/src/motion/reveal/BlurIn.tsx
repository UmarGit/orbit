import { type HTMLMotionProps, motion } from "motion/react";
import { fade } from "../springs";
import { useMotionMode } from "../useMotionMode";

type Props = Omit<HTMLMotionProps<"div">, "initial" | "animate" | "exit" | "transition"> & {
  delay?: number;
};

export function BlurIn({ delay = 0, ...rest }: Props) {
  const reduced = useMotionMode() === "reduced";
  return (
    <motion.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, filter: "blur(6px)", y: 4 }}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0, transitionEnd: { filter: "none" } }}
      exit={{ opacity: 0 }}
      transition={{ ...fade, duration: 0.32, delay }}
      {...rest}
    />
  );
}
