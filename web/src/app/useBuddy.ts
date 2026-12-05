import { useEffect, useRef, useState } from "react";
import { useModel } from "../model";
import { type Phase, useTools } from "../store/tools";
import type { Mood } from "../ui/buddy/sprite";

export const buddyLines = {
  built: "Here you go.",
  patched: "Done.",
  unchanged: "Hmm, nothing to change.",
  undone: "Undone.",
  ready: "Ready. Ask me anything.",
  loadFailed: "I couldn't load the model. Ask again to retry.",
  answerFailed: "That didn't work. Try again.",
  starting: "Starting the model.",
} as const;

export const loadingLine = (progress: number | null) =>
  progress === null || progress >= 0.995
    ? buddyLines.starting
    : `Downloading the model, ${Math.floor(progress * 100)}%`;

const talkMs = 900;
const sayMs = 2600;
const sleepAfterMs = 45_000;

type Saying = { line: string; mood: Mood; at: number };

function useAsleep(awake: boolean): boolean {
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    if (awake) {
      setAsleep(false);
      return;
    }
    let timer = window.setTimeout(() => setAsleep(true), sleepAfterMs);
    const wake = () => {
      setAsleep(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAsleep(true), sleepAfterMs);
    };
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    for (const event of events) window.addEventListener(event, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, wake);
    };
  }, [awake]);
  return asleep;
}

type Buddy = { mood: Mood; line: string | null; lineKey?: string };

export function useBuddy(): Buddy {
  const model = useModel((state) => state.status);
  const phase = useTools((state) => state.phase);
  const notice = useTools((state) => state.notice);
  const undoDepth = useTools(
    (state) => state.tools.find((t) => t.id === state.activeId)?.history.length ?? 0,
  );
  const [saying, setSaying] = useState<Saying | null>(null);
  const [, setTick] = useState(0);
  const previous = useRef<{ phase: Phase; undoDepth: number }>({ phase, undoDepth });
  const busy = phase === "building" || phase === "patching";
  const wasLoading = useRef(false);

  useEffect(() => {
    if (model.state === "loading") wasLoading.current = true;
    else if (model.state === "ready" && wasLoading.current) {
      wasLoading.current = false;
      if (!busy) setSaying({ line: buddyLines.ready, mood: "happy", at: performance.now() });
    }
  }, [model.state, busy]);

  useEffect(() => {
    const before = previous.current;
    previous.current = { phase, undoDepth };
    const say = (line: string, mood: Mood) => setSaying({ line, mood, at: performance.now() });
    if (busy) setSaying(null);
    else if (before.phase === "building" && phase === "ready") say(buddyLines.built, "happy");
    else if (before.phase === "patching" && phase === "ready")
      say(notice ? buddyLines.unchanged : buddyLines.patched, notice ? "confused" : "happy");
    else if (phase === "ready" && undoDepth < before.undoDepth) say(buddyLines.undone, "happy");
    else if (phase === "home" && before.phase !== "home") setSaying(null);
  }, [phase, undoDepth, notice, busy]);

  useEffect(() => {
    if (!saying) return;
    const talked = window.setTimeout(() => setTick((n) => n + 1), talkMs);
    const done = window.setTimeout(() => setSaying(null), sayMs);
    return () => {
      window.clearTimeout(talked);
      window.clearTimeout(done);
    };
  }, [saying]);

  const asleep = useAsleep(busy || saying !== null);

  if (model.state === "loading")
    return { mood: "thinking", line: loadingLine(model.progress), lineKey: "loading" };
  if (model.state === "error")
    return {
      mood: "confused",
      line: model.during === "load" ? buddyLines.loadFailed : buddyLines.answerFailed,
    };
  if (busy) return { mood: "thinking", line: null };
  if (saying) {
    const talking = performance.now() - saying.at < talkMs;
    return { mood: talking ? "talking" : saying.mood, line: saying.line };
  }
  return { mood: asleep ? "sleeping" : "idle", line: null };
}
