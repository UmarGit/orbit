import { beforeEach, describe, expect, it } from "vitest";
import { goldenPatches, goldenSpecs } from "../golden";
import { parsePatch } from "../spec";
import { savedFromGolden, useTools } from "./tools";

const state = () => useTools.getState();
const active = () => state().tools.find((t) => t.id === state().activeId);

function refineWithGolden(id: string) {
  state().refine("change");
  for (const op of parsePatch(goldenPatches[id] ?? "")) state().applyOp(state().activeId ?? "", op);
}

beforeEach(() => {
  const tool = savedFromGolden("weights");
  useTools.setState({
    tools: [tool],
    draft: null,
    activeId: tool.id,
    phase: "ready",
    change: null,
    base: null,
    notice: null,
  });
});

describe("refinement", () => {
  it("records a finished patch so it can be undone, keeping compatible values", () => {
    state().setValue(active()?.id ?? "", "params", 13);
    refineWithGolden("weights");
    state().finishPatch();
    expect(active()?.source).toContain("fp8");
    expect(active()?.history).toHaveLength(1);

    state().setValue(active()?.id ?? "", "params", 70);
    state().undo();
    expect(active()?.source).toBe(goldenSpecs.weights);
    expect(active()?.values.params).toBe(70);
    expect(active()?.history).toHaveLength(0);
  });

  it("undoes patches one at a time, newest first", () => {
    refineWithGolden("weights");
    state().finishPatch();
    const once = active()?.source;
    state().refine("remove the chart");
    state().applyOp(active()?.id ?? "", { op: "remove", id: "compare" });
    state().finishPatch();
    expect(active()?.history.map((s) => s.change)).toEqual(["change", "remove the chart"]);
    state().undo();
    expect(active()?.source).toBe(once);
    state().undo();
    expect(active()?.source).toBe(goldenSpecs.weights);
  });

  it("leaves the tool untouched when going back in the middle of a patch", () => {
    refineWithGolden("weights");
    state().close();
    expect(state().tools[0]?.source).toBe(goldenSpecs.weights);
    expect(state().tools[0]?.history).toEqual([]);
  });

  it("says so when a patch changes nothing, and adds no undo step", () => {
    state().refine("make it purple");
    state().finishPatch();
    expect(state().notice).toBe("No change made");
    expect(active()?.history).toEqual([]);
    expect(state().phase).toBe("ready");
  });

  it("does not undo while a patch is streaming", () => {
    refineWithGolden("weights");
    state().finishPatch();
    state().refine("again");
    state().undo();
    expect(active()?.history).toHaveLength(1);
  });
});
