import { AnimatePresence } from "motion/react";
import { useState } from "react";
import { BlurIn, MorphItem, MorphPresence } from "../../motion";
import { NodeView } from "../../render/nodes/NodeView";
import { Presets } from "../../render/nodes/Presets";
import { Skeleton } from "../../render/nodes/Skeleton";
import { Suggestions } from "../../render/nodes/Suggestions";
import {
  canvasChrome,
  columnHeight,
  gridHeight,
  presetHeight,
  slotHeights,
} from "../../render/slots";
import {
  type BodyNode,
  isInput,
  isKind,
  type Kind,
  type ParsedSpec,
  type PresetNode,
  type SpecEvaluator,
  type SuggestNode,
} from "../../spec";
import { type Tool, useTools } from "../../store/tools";
import { Orb } from "../../ui/Orb";
import { tintColor } from "../../ui/tint";

type Props = {
  tool: Tool;
  spec: ParsedSpec;
  evaluator: SpecEvaluator;
  building: boolean;
  isRevealed: (id: string) => boolean;
};

type Visible = Exclude<Kind, "app" | "let">;
type Slot = { key: string; kind: Visible; node: BodyNode | null; count?: number };

const inputKinds = new Set<Kind>([
  "slider",
  "number",
  "select",
  "toggle",
  "list",
  "grid",
  "preset",
]);

const isInputSlot = (slot: Slot) =>
  slot.node ? isInput(slot.node) || slot.kind === "preset" : inputKinds.has(slot.kind);

export function slotsOf(spec: ParsedSpec): Slot[][] {
  const slots: Slot[] = [];
  for (const node of spec.nodes) {
    if (node.kind === "let" || node.kind === "suggest") continue;
    if (node.kind === "preset") {
      const group = slots.find((slot) => slot.kind === "preset");
      if (group) group.count = (group.count ?? 1) + 1;
      else slots.push({ key: "presets", kind: "preset", node, count: 1 });
      continue;
    }
    slots.push({ key: node.id, kind: node.kind, node });
  }
  const partial = spec.partial;
  const grouped =
    partial === "suggest" || (partial === "preset" && slots.some((slot) => slot.kind === "preset"));
  if (partial && isKind(partial) && partial !== "app" && partial !== "let" && !grouped) {
    slots.push({ key: "pending", kind: partial, node: null });
  }
  if (spec.header?.size === "s") return [slots];
  return [slots.filter(isInputSlot), slots.filter((slot) => !isInputSlot(slot))];
}

const heightOf = (slot: Slot) => {
  if (slot.node?.kind === "grid") return gridHeight(slot.node.rows.length);
  if (slot.kind === "preset") return presetHeight(slot.count ?? 1);
  return slotHeights[slot.kind];
};
const mathGap = 4;

export function contentHeight(spec: ParsedSpec): number {
  const tallest = Math.max(0, ...slotsOf(spec).map((slots) => columnHeight(slots.map(heightOf))));
  return canvasChrome.header + canvasChrome.gap + tallest;
}

export function ToolCanvas({ tool, spec, evaluator, building, isRevealed }: Props) {
  const { header } = spec;
  const question = tool.prompt !== tool.goldenId ? tool.prompt.split("\n")[0] : null;
  const tint = tintColor(header?.tint ?? "graphite");
  const columns = slotsOf(spec);
  const setValue = useTools((state) => state.setValue);
  const setValues = useTools((state) => state.setValues);
  const presets = spec.nodes.filter((node): node is PresetNode => node.kind === "preset");
  const used = new Set(tool.history.map((snapshot) => snapshot.change));
  const suggestions = spec.nodes.filter(
    (node): node is SuggestNode => node.kind === "suggest" && !used.has(node.text),
  );
  const phase = useTools((state) => state.phase);
  const refine = useTools((state) => state.refine);
  const [math, setMath] = useState<Readonly<Record<string, number>>>({});
  const toggleMath = (id: string) =>
    setMath(({ [id]: shown, ...rest }) => (shown === undefined ? { ...rest, [id]: 0 } : rest));
  const measureMath = (id: string, height: number) =>
    setMath((current) =>
      current[id] === undefined || current[id] === height + mathGap
        ? current
        : { ...current, [id]: height + mathGap },
    );

  return (
    <>
      <header className="relative" style={{ height: canvasChrome.header }}>
        <AnimatePresence initial={false} mode="popLayout">
          {header ? (
            <BlurIn key="header" className="absolute inset-0 flex items-center gap-3">
              <Orb tint={header.tint} glyph={header.icon} flat />
              <div className="flex min-w-0 flex-col">
                <h2 className="truncate text-title">{header.title}</h2>
                {question ? (
                  <p className="truncate text-footnote text-label-tertiary">{question}</p>
                ) : null}
              </div>
            </BlurIn>
          ) : (
            <Skeleton key="thinking" kind="header" />
          )}
        </AnimatePresence>
      </header>
      {header ? (
        <div
          className={`grid gap-x-12 ${
            columns.length === 2 ? "grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "max-w-[520px]"
          }`}
          style={{ marginTop: canvasChrome.gap }}
        >
          {columns.map((slots, column) => (
            <div key={column === 0 ? "inputs" : "outputs"} className="flex flex-col gap-4">
              <MorphPresence>
                {slots.map((slot) => (
                  <MorphItem
                    key={slot.key}
                    enter={building ? "fade" : "blur"}
                    className="relative shrink-0"
                    style={{ height: heightOf(slot) + (math[slot.key] ?? 0) }}
                  >
                    <AnimatePresence initial={false}>
                      {slot.node && isRevealed(slot.node.id) ? (
                        <BlurIn key="content" className="absolute inset-0" data-node={slot.node.id}>
                          {slot.kind === "preset" ? (
                            <Presets
                              presets={presets}
                              nodes={spec.nodes}
                              values={evaluator.values}
                              tint={tint}
                              onApply={(values) => setValues(tool.id, values)}
                            />
                          ) : (
                            <NodeView
                              node={slot.node}
                              values={tool.values}
                              evaluator={evaluator}
                              tint={tint}
                              scope={tool.id}
                              onChange={(key, value) => setValue(tool.id, key, value)}
                              open={math[slot.node.id] !== undefined}
                              onToggle={() => toggleMath(slot.key)}
                              onMeasure={(height) => measureMath(slot.key, height)}
                            />
                          )}
                        </BlurIn>
                      ) : (
                        <Skeleton key="skeleton" kind={slot.kind} />
                      )}
                    </AnimatePresence>
                  </MorphItem>
                ))}
              </MorphPresence>
            </div>
          ))}
        </div>
      ) : null}
      <AnimatePresence initial={false}>
        {!building && suggestions.length > 0 ? (
          <BlurIn key="suggestions" className="absolute inset-x-0 top-full pt-8">
            <Suggestions
              items={suggestions}
              disabled={phase !== "ready"}
              onPick={(text) => refine(text)}
            />
          </BlurIn>
        ) : null}
      </AnimatePresence>
    </>
  );
}
