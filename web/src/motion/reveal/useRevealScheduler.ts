import { useEffect, useRef, useState } from "react";
import { useMotionMode } from "../useMotionMode";
import { defaultRevealOptions, RevealScheduler, reducedRevealOptions } from "./scheduler";

export function useRevealScheduler<T>(onReveal: (item: T) => void): RevealScheduler<T> {
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  const [scheduler] = useState(() => new RevealScheduler<T>((item) => onRevealRef.current(item)));
  const mode = useMotionMode();

  useEffect(() => {
    scheduler.setOptions(mode === "reduced" ? reducedRevealOptions : defaultRevealOptions);
  }, [scheduler, mode]);

  useEffect(() => () => scheduler.clear(), [scheduler]);

  return scheduler;
}
