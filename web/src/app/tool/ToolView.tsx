import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { activeRun } from "../../metrics/runs";
import { useModel } from "../../model";
import { canvasHeights, canvasWidth, quickFade, useRevealScheduler } from "../../motion";
import { isInput, parseSpec, SpecEvaluator } from "../../spec";
import { type Phase, type Tool, useTools } from "../../store/tools";
import { Glyph, type GlyphName } from "../../ui/Glyph";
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
  const tryAnother = useTools((state) => state.tryAnother);
  const random = useModel((state) => state.source !== "mock");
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
      className="relative isolate mx-auto w-full px-12 pt-5 pb-44"
      style={{ maxWidth: canvasWidth + 96 }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={quickFade}
    >
      <div className="flex h-8 items-center justify-between">
        <button
          type="button"
          onClick={close}
          className="-ml-1.5 flex h-8 items-center gap-0.5 rounded-control pr-2.5 pl-1 text-footnote text-label-secondary transition-colors hover:text-label"
        >
          <Glyph name="chevronLeft" size={16} />
          Tools
        </button>
        <div className="-mr-1.5 flex items-center gap-1">
          <AnimatePresence initial={false}>
            {!lastChange && random && phase === "ready" ? (
              <IconButton
                key="another"
                glyph="refresh"
                label="Try another"
                hint="Build this question again with some randomness"
                onClick={tryAnother}
              />
            ) : null}
            {lastChange && phase === "ready" ? (
              <IconButton
                key="undo"
                glyph="undo"
                label="Undo"
                hint={`Undo "${lastChange}"`}
                shortcut="Meta+Z"
                onClick={undo}
              />
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      <div className="relative mt-2" data-tool={tool.id} style={{ minHeight: reserved }}>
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

type IconButtonProps = {
  glyph: GlyphName;
  label: string;
  hint: string;
  shortcut?: string;
  onClick: () => void;
};

function IconButton({ glyph, label, hint, shortcut, onClick }: IconButtonProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={hint}
      aria-keyshortcuts={shortcut}
      className="grid size-8 place-items-center rounded-pill text-label-secondary transition-colors hover:bg-fill-track hover:text-label"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={quickFade}
    >
      <Glyph name={glyph} size={17} />
    </motion.button>
  );
}
