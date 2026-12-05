import { create } from "zustand";
import { goldenSpecs, pickGolden } from "../golden";
import { outOfScope } from "../model/scope";
import {
  applyPatch,
  defaultsOf,
  type InputValue,
  type InputValues,
  PatchError,
  type PatchOp,
  parseSpec,
} from "../spec";

export type Tool = {
  id: string;
  goldenId: string;
  prompt: string;
  source: string;
  values: InputValues;
  status: "draft" | "saved";
  history: Snapshot[];
  temperature?: number;
  replaces?: string;
};

export type Snapshot = { source: string; values: InputValues; change: string };

const historyLimit = 20;

export type Phase = "home" | "building" | "ready" | "patching";

type State = {
  tools: Tool[];
  draft: Tool | null;
  activeId: string | null;
  phase: Phase;
  change: string | null;
  base: Snapshot | null;
  notice: string | null;
  declined: number;
};

type Actions = {
  startBuild: (prompt: string) => void;
  tryAnother: () => void;
  appendSource: (id: string, chunk: string) => void;
  finishBuild: (id: string) => void;
  open: (id: string) => void;
  close: () => void;
  setValue: (id: string, key: string, value: InputValue) => void;
  setValues: (id: string, values: Readonly<Record<string, InputValue>>) => void;
  refine: (prompt: string) => void;
  applyOp: (id: string, op: PatchOp) => boolean;
  finishPatch: () => void;
  undo: () => void;
};

let counter = 0;
const anotherTemperature = 0.8;
const nextId = (goldenId: string) => `${goldenId}-${Date.now().toString(36)}-${counter++}`;

export function savedFromGolden(goldenId: string): Tool {
  const source = goldenSpecs[goldenId] ?? "";
  return {
    id: nextId(goldenId),
    goldenId,
    prompt: goldenId,
    source,
    values: defaultsOf(parseSpec(source).nodes),
    status: "saved",
    history: [],
  };
}

function updateTool(state: State, id: string, update: (tool: Tool) => Tool): Partial<State> {
  if (state.draft?.id === id) return { draft: update(state.draft) };
  return { tools: state.tools.map((tool) => (tool.id === id ? update(tool) : tool)) };
}

export const useTools = create<State & Actions>((set, get) => ({
  tools: [savedFromGolden("softmax"), savedFromGolden("schedule")],
  draft: null,
  activeId: null,
  phase: "home",
  change: null,
  base: null,
  notice: null,
  declined: 0,

  startBuild: (prompt) => {
    if (outOfScope(prompt)) {
      set((state) => ({ declined: state.declined + 1 }));
      return;
    }
    const goldenId = pickGolden(prompt);
    const draft: Tool = {
      id: nextId(goldenId),
      goldenId,
      prompt,
      source: "",
      values: {},
      status: "draft",
      history: [],
    };
    set({ draft, activeId: draft.id, phase: "building", notice: null });
  },

  tryAnother: () => {
    const { phase, activeId, tools } = get();
    const tool = tools.find((t) => t.id === activeId);
    if (phase !== "ready" || !tool) return;
    const draft: Tool = {
      id: nextId(tool.goldenId),
      goldenId: tool.goldenId,
      prompt: tool.prompt,
      source: "",
      values: {},
      status: "draft",
      history: [],
      temperature: anotherTemperature,
      replaces: tool.id,
    };
    set({ draft, activeId: draft.id, phase: "building", notice: null });
  },

  appendSource: (id, chunk) =>
    set((state) => updateTool(state, id, (tool) => ({ ...tool, source: tool.source + chunk }))),

  finishBuild: (id) =>
    set((state) => {
      if (state.draft?.id !== id) return {};
      const { draft } = state;
      const saved: Tool = {
        ...draft,
        status: "saved",
        values: defaultsOf(parseSpec(draft.source).nodes, draft.values),
      };
      const others = state.tools.filter(
        (tool) => tool.source !== saved.source && tool.id !== draft.replaces,
      );
      return { tools: [saved, ...others], draft: null, phase: "ready" };
    }),

  open: (id) => set({ activeId: id, phase: "ready", draft: null, change: null, notice: null }),

  close: () =>
    set((state) => {
      const home = {
        draft: null,
        activeId: null,
        phase: "home",
        change: null,
        base: null,
        notice: null,
      } as const;
      const { base, activeId } = state;
      if (state.phase !== "patching" || !base || !activeId) return home;
      return {
        ...home,
        ...updateTool(state, activeId, (tool) => ({
          ...tool,
          source: base.source,
          values: base.values,
        })),
      };
    }),

  setValue: (id, key, value) =>
    set((state) =>
      updateTool(state, id, (tool) => ({ ...tool, values: { ...tool.values, [key]: value } })),
    ),

  setValues: (id, values) =>
    set((state) =>
      updateTool(state, id, (tool) => ({ ...tool, values: { ...tool.values, ...values } })),
    ),

  refine: (change) => {
    const { phase, activeId, tools } = get();
    const tool = tools.find((t) => t.id === activeId);
    if (phase !== "ready" || !tool) return;
    set({
      phase: "patching",
      change,
      notice: null,
      base: { source: tool.source, values: tool.values, change },
    });
  },

  applyOp: (id, op) => {
    let applied = false;
    set((state) =>
      updateTool(state, id, (tool) => {
        try {
          const source = applyPatch(tool.source, op);
          applied = true;
          return { ...tool, source, values: defaultsOf(parseSpec(source).nodes, tool.values) };
        } catch (error) {
          if (error instanceof PatchError) return tool;
          throw error;
        }
      }),
    );
    return applied;
  },

  finishPatch: () =>
    set((state) => {
      const { base, activeId } = state;
      if (state.phase !== "patching" || !base || !activeId) return {};
      const done = { phase: "ready", change: null, base: null } as const;
      const tool = state.tools.find((t) => t.id === activeId);
      if (!tool || tool.source === base.source) return { ...done, notice: "No change made" };
      return {
        ...done,
        notice: null,
        ...updateTool(state, activeId, (t) => ({
          ...t,
          history: [...t.history, base].slice(-historyLimit),
        })),
      };
    }),

  undo: () =>
    set((state) => {
      const { activeId } = state;
      const tool = state.tools.find((t) => t.id === activeId);
      const last = tool?.history.at(-1);
      if (state.phase !== "ready" || !activeId || !last) return {};
      return {
        notice: null,
        ...updateTool(state, activeId, (t) => ({
          ...t,
          source: last.source,
          values: defaultsOf(parseSpec(last.source).nodes, { ...last.values, ...t.values }),
          history: t.history.slice(0, -1),
        })),
      };
    }),
}));
