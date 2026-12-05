import { motion } from "motion/react";
import type { slotHeights } from "../slots";

type NodeKind = keyof typeof slotHeights | "header";

const block = "rounded-[6px] bg-fill-track";

const shapes: Record<NodeKind, React.ReactNode> = {
  header: (
    <div className="flex h-full items-center gap-3">
      <div className="size-10 rounded-pill bg-fill-track" />
      <div className={`${block} h-4 w-48`} />
    </div>
  ),
  slider: (
    <>
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} mt-4 h-1 w-full`} />
    </>
  ),
  select: (
    <>
      <div className={`${block} h-3 w-20`} />
      <div className={`${block} mt-3 h-8 w-full rounded-control`} />
    </>
  ),
  number: (
    <div className="flex h-full items-center justify-between">
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} h-8 w-28 rounded-control`} />
    </div>
  ),
  list: (
    <div className="flex h-full items-center justify-between">
      <div className={`${block} h-3 w-16`} />
      <div className={`${block} h-8 w-28 rounded-control`} />
    </div>
  ),
  toggle: <div className={`${block} mt-2 h-3 w-32`} />,
  stat: (
    <>
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} mt-2 h-7 w-28`} />
    </>
  ),
  bar: (
    <>
      <div className={`${block} h-3 w-32`} />
      <div className={`${block} mt-3 h-[136px] w-full rounded-inner`} />
    </>
  ),
  line: (
    <>
      <div className={`${block} h-3 w-32`} />
      <div className={`${block} mt-3 h-[136px] w-full rounded-inner`} />
    </>
  ),
  note: <div className={`${block} mt-1 h-3 w-3/4`} />,
  preset: (
    <>
      <div className={`${block} h-3 w-20`} />
      <div className={`${block} mt-[22px] h-3 w-32`} />
    </>
  ),
  flow: (
    <>
      <div className={`${block} h-3 w-32`} />
      <div className={`${block} mt-3 h-[60px] w-full rounded-inner`} />
    </>
  ),
  check: (
    <>
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} mt-2 h-4 w-32`} />
    </>
  ),
  solve: (
    <>
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} mt-2 h-7 w-28`} />
    </>
  ),
  grid: (
    <>
      <div className={`${block} h-3 w-24`} />
      <div className={`${block} mt-3 h-[88px] w-full rounded-inner`} />
    </>
  ),
  heat: (
    <>
      <div className={`${block} h-3 w-32`} />
      <div className={`${block} mt-3 h-[136px] w-full rounded-inner`} />
    </>
  ),
  say: (
    <>
      <div className={`${block} mt-1 h-3 w-full`} />
      <div className={`${block} mt-2 h-3 w-2/3`} />
    </>
  ),
  dots: (
    <>
      <div className={`${block} h-3 w-32`} />
      <div className={`${block} mt-3 h-[134px] w-[134px] rounded-inner`} />
    </>
  ),
  suggest: null,
};

export function Skeleton({ kind }: { kind: NodeKind }) {
  return (
    <motion.div
      aria-hidden="true"
      className="absolute inset-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: [0.55, 1, 0.55] }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 1.6, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY }}
    >
      {shapes[kind]}
    </motion.div>
  );
}
