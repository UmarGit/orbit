import { memo, useEffect, useState } from "react";
import { useMotionMode } from "../../motion";
import { frameMs, type Mood, orbiCells } from "./sprite";

const paints = {
  O: "#1d1d1f",
  B: "#f2f2f5",
  h: "#ffffff",
  s: "#dcdce1",
  C: "#f2b3c1",
  F: "rgb(0 0 0 / 0.4)",
} as const;

type Props = { mood: Mood; tint: string; cell?: number };

function useFrame(running: boolean): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setT((value) => value + 1);
    }, frameMs);
    return () => window.clearInterval(id);
  }, [running]);
  return t;
}

export const Orbi = memo(function Orbi({ mood, tint, cell = 2 }: Props) {
  const still = useMotionMode() === "reduced";
  const t = useFrame(!still);
  const byPaint = new Map<string, string[]>();
  for (const [x, y, paint] of orbiCells(mood, t, still)) {
    const fill = paint === "A" ? tint : paints[paint];
    const paths = byPaint.get(fill) ?? [];
    paths.push(`M${x} ${y}h1v1h-1z`);
    byPaint.set(fill, paths);
  }
  return (
    <svg
      aria-hidden="true"
      data-mood={mood}
      width={16 * cell}
      height={16 * cell}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className="block shrink-0 overflow-visible"
    >
      {[...byPaint].map(([fill, paths]) => (
        <path key={fill} fill={fill} d={paths.join("")} />
      ))}
    </svg>
  );
});
