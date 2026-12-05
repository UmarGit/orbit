import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { activeRun } from "../../metrics/runs";
import { canvasHeights, canvasWidth, quickFade, useRevealScheduler } from "../../motion";
import { isInput, parseSpec, SpecEvaluator } from "../../spec";
import { type Phase, type Tool, useTools } from "../../store/tools";
import { Glyph } from "../../ui/Glyph";
import { useBuildStream, usePatchStream } from "./streams";
import { contentHeight, ToolCanvas } from "./ToolCanvas";

function useFrozenWhileExiting<T>(value: T): T {
  const present = useIsPresent();
  const last = useRef(value);
  if (present) last.current = value;
  return last.current;
}

function useTool(id: string): Tool | null {
  return useTools((state) =>
    state.draft?.id === id ? state.draft : (state.tools.find((t) => t.id === id) ?? null),
  );
}

export function ToolView({ toolId }: { toolId: string }) {
  const tool = useFrozenWhileExiting(useTool(toolId));
  const phase: Phase = useFrozenWhileExiting(useTools((state) => state.phase));
  const change = useFrozenWhileExiting(useTools((state) => state.change));
  const close = useTools((state) => state.close);
  const undo = useTools((state) => state.undo);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());
  const queued = useRef(new Set<string>());
  const scheduler = useRevealScheduler<() => void>((run) => run());

  useBuildStream(tool, scheduler);
  usePatchStream(toolId, phase === "patching" ? change : null, scheduler);

  const source = tool?.source ?? "";
  const draft = tool?.status === "draft";
  const spec = useMemo(() => parseSpec(source, { complete: !draft }), [source, draft]);
  const evaluator = useMemo(
    () => new SpecEvaluator(spec, tool?.values ?? {}),
    [spec, tool?.values],
  );

  useEffect(() => {
    if (!draft) return;
    for (const node of spec.nodes) {
      if (queued.current.has(node.id)) continue;
      queued.current.add(node.id);
      const { id } = node;
      scheduler.push(() => setRevealed((current) => new Set(current).add(id)));
    }
  }, [spec, draft, scheduler]);

  const hasHeader = spec.header !== null;
  useEffect(() => {
    if (!draft || !hasHeader) return;
    const run = activeRun();
    run?.header();
    let handle = requestAnimationFrame(() => {
      handle = requestAnimationFrame(() => run?.settled());
    });
    return () => cancelAnimationFrame(handle);
  }, [draft, hasHeader]);

  useEffect(() => {
    if (!draft || revealed.size === 0) return;
    const run = activeRun();
    if (!run) return;
    run.nodeShown();
    const inputsShown = spec.nodes.filter(isInput).every((node) => revealed.has(node.id));
    const outputReady = spec.nodes.some(
      (node) =>
        (node.kind === "stat" || node.kind === "bar" || node.kind === "line") &&
        revealed.has(node.id) &&
        (node.kind === "line" || evaluator.get(node.id).ok),
    );
    if (inputsShown && outputReady) run.interactive();
  }, [draft, revealed, spec, evaluator]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      const editing =
        target instanceof HTMLInputElement && target.type !== "range" && !target.disabled;
      if (event.key === "Escape" && !editing) close();
      if (event.key === "z" && (event.metaKey || event.ctrlKey) && !event.shiftKey && !editing) {
        event.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, undo]);

  if (!tool) return null;

  const lastChange = tool.history.at(-1)?.change;

  const reserved = spec.header
    ? Math.max(canvasHeights[spec.header.size], contentHeight(spec))
    : canvasHeights.m;
  const isRevealed = (id: string) => !draft || revealed.has(id);

  return (
    <motion.main
      className="relative isolate mx-auto w-full px-12 pt-8 pb-44"
      style={{ maxWidth: canvasWidth + 96 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={quickFade}
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={close}
          className="-ml-1.5 flex h-8 items-center gap-0.5 rounded-control pr-2.5 pl-1 text-footnote text-label-secondary transition-colors hover:text-label"
        >
          <Glyph name="chevronLeft" size={16} />
          Tools
        </button>
        <AnimatePresence initial={false}>
          {lastChange && phase === "ready" ? (
            <motion.button
              key="undo"
              type="button"
              onClick={undo}
              title={`Undo "${lastChange}"`}
              aria-keyshortcuts="Meta+Z"
              className="-mr-2.5 flex h-8 items-center rounded-control px-2.5 text-footnote text-label-secondary transition-colors hover:text-label"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={quickFade}
            >
              Undo
            </motion.button>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="relative mt-3" data-tool={tool.id} style={{ minHeight: reserved }}>
        <ToolCanvas
          tool={tool}
          spec={spec}
          evaluator={evaluator}
          building={phase === "building"}
          isRevealed={isRevealed}
        />
      </div>
    </motion.main>
  );
}
