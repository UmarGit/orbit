import { AnimatePresence, motion } from "motion/react";
import { springs } from "../motion";
import { parseSpec } from "../spec";
import { useTools } from "../store/tools";
import { Orbi } from "../ui/buddy/Orbi";
import { Composer } from "../ui/Composer";
import { tintColor } from "../ui/tint";
import { useBuddy } from "./useBuddy";

const placeholders = {
  home: "Describe a tool, like a KV cache calculator",
  ready: "Ask for a change, like add an fp8 option",
  building: "",
  patching: "",
} as const;

export function ChatField() {
  const phase = useTools((state) => state.phase);
  const startBuild = useTools((state) => state.startBuild);
  const refine = useTools((state) => state.refine);
  const tint = useTools((state) => {
    const tool = state.draft ?? state.tools.find((t) => t.id === state.activeId);
    return tintColor(parseSpec(tool?.source ?? "").header?.tint ?? "graphite");
  });
  const { mood, line, lineKey, poke } = useBuddy();
  const busy = phase === "building" || phase === "patching";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex justify-center bg-linear-to-t from-canvas-bottom from-40% to-transparent px-12 pt-14 pb-8">
      <div className="pointer-events-auto relative w-full max-w-composer">
        <AnimatePresence>
          {line ? (
            <motion.p
              key={lineKey ?? line}
              role="status"
              data-buddy-line=""
              className="absolute bottom-full left-1 mb-2 rounded-[12px] bg-surface px-3 py-1.5 text-footnote text-label shadow-float"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
              transition={{ opacity: { duration: 0.2 }, y: springs.smooth }}
            >
              {line}
            </motion.p>
          ) : null}
        </AnimatePresence>
        <Composer
          placeholder={placeholders[phase]}
          label={phase === "home" ? "Describe a tool" : "Ask for a change"}
          disabled={busy}
          onSubmit={phase === "home" ? startBuild : refine}
          leading={(typing) => (
            <span onPointerDown={poke} className="cursor-default">
              <Orbi
                mood={typing && (mood === "idle" || mood === "sleeping") ? "listening" : mood}
                tint={tint}
              />
            </span>
          )}
        />
      </div>
    </div>
  );
}
