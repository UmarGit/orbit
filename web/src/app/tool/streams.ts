import { useEffect } from "react";
import { healthOf } from "../../metrics/health";
import { finishRun, startRun } from "../../metrics/runs";
import { buildRequest, patchRequest, useModel } from "../../model";
import { PatchError, type PatchOp, parsePatchLine } from "../../spec";
import { type Tool, useTools } from "../../store/tools";

type Scheduler = {
  push: (run: () => void) => void;
  whenIdle: (run: () => void) => () => void;
  clear: () => void;
};

async function drain(
  stream: () => Promise<void>,
  signal: AbortSignal,
  onError: () => void,
): Promise<void> {
  try {
    await stream();
  } catch (error) {
    if (signal.aborted) return;
    useModel.getState().fail(error);
    onError();
  }
}

const sourceOf = (id: string) => {
  const { draft, tools } = useTools.getState();
  return (draft?.id === id ? draft : tools.find((t) => t.id === id))?.source ?? "";
};

export function useBuildStream(tool: Tool | null, scheduler: Scheduler): void {
  const draftId = tool?.status === "draft" ? tool.id : null;
  const prompt = tool?.prompt ?? "";
  const temperature = tool?.temperature ?? 0;

  useEffect(() => {
    if (!draftId) return;
    const { appendSource, finishBuild } = useTools.getState();
    useModel.getState().prepare();
    const { provider } = useModel.getState();
    const run = startRun({ kind: "build", toolId: draftId, prompt, provider: provider.id });
    const controller = new AbortController();
    const { signal } = controller;
    void drain(
      async () => {
        for await (const token of provider.stream(buildRequest(prompt, temperature), signal)) {
          run.token();
          appendSource(draftId, token.text);
        }
        scheduler.whenIdle(() => {
          if (signal.aborted) return;
          const health = healthOf(sourceOf(draftId));
          finishBuild(draftId);
          finishRun(run, "done", health);
        });
      },
      signal,
      () => {
        finishRun(run, "cancelled", null);
        useTools.getState().close();
      },
    );
    return () => {
      controller.abort();
      scheduler.clear();
      finishRun(run, "cancelled", null);
    };
  }, [draftId, prompt, temperature, scheduler]);
}

function* completeLines(buffer: string): Generator<string> {
  for (const line of buffer.split("\n")) if (line.trim() !== "") yield line;
}

export function usePatchStream(toolId: string, change: string | null, scheduler: Scheduler): void {
  useEffect(() => {
    if (change === null) return;
    const { applyOp, finishPatch } = useTools.getState();
    useModel.getState().prepare();
    const { provider } = useModel.getState();
    const run = startRun({ kind: "patch", toolId, prompt: change, provider: provider.id });
    run.header();
    run.settled();
    const controller = new AbortController();
    const { signal } = controller;
    let rejected = 0;

    const queue = (line: string) => {
      let op: PatchOp | null;
      try {
        op = parsePatchLine(line);
      } catch (error) {
        if (!(error instanceof PatchError)) throw error;
        rejected++;
        return;
      }
      if (!op) return;
      const ready = op;
      scheduler.push(() => {
        if (applyOp(toolId, ready)) run.op();
        else rejected++;
      });
    };

    void drain(
      async () => {
        let buffer = "";
        for await (const token of provider.stream(patchRequest(sourceOf(toolId), change), signal)) {
          run.token();
          buffer += token.text;
          const end = buffer.lastIndexOf("\n");
          if (end === -1) continue;
          for (const line of completeLines(buffer.slice(0, end))) queue(line);
          buffer = buffer.slice(end + 1);
        }
        for (const line of completeLines(buffer)) queue(line);
        scheduler.whenIdle(() => {
          if (signal.aborted) return;
          finishPatch();
          finishRun(run, "done", healthOf(sourceOf(toolId), rejected));
        });
      },
      signal,
      () => {
        finishRun(run, "cancelled", null);
        finishPatch();
      },
    );
    return () => {
      controller.abort();
      finishRun(run, "cancelled", null);
    };
  }, [change, toolId, scheduler]);
}
