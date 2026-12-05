import { create } from "zustand";
import { createBrowserProvider } from "./browser";
import { goldenResponse } from "./golden";
import { createLlamaServerProvider } from "./llama";
import { createMockProvider, defaultMockTiming, type MockTiming } from "./mock";
import type { ModelProvider } from "./types";

export { createLlamaServerProvider, serverEvents, tunedPrompt } from "./llama";
export { createMockProvider, defaultMockTiming, type MockTiming, tokenChunks } from "./mock";
export { buildRequest, patchRequest } from "./prompts";
export type { GeneratedToken, GenerateRequest, ModelProvider } from "./types";

export const modelSources = ["browser", "server", "mock"] as const;
export type ModelSource = (typeof modelSources)[number];
export type ModelStatus =
  | { state: "idle" }
  | { state: "loading"; progress: number | null }
  | { state: "ready" }
  | { state: "error"; during: "load" | "answer" };

const storageKey = "orbit.model";

const isSource = (value: unknown): value is ModelSource =>
  (modelSources as readonly unknown[]).includes(value);

function initialSource(): ModelSource {
  if (typeof window === "undefined") return "mock";
  const asked = new URLSearchParams(window.location.search).get("model");
  if (isSource(asked)) return asked;
  const saved = window.localStorage.getItem(storageKey);
  if (isSource(saved)) return saved;
  const fallback = import.meta.env.VITE_MODEL;
  return isSource(fallback) ? fallback : "browser";
}

type ModelState = {
  source: ModelSource;
  provider: ModelProvider;
  status: ModelStatus;
  timing: MockTiming;
  setSource: (source: ModelSource) => void;
  prepare: () => void;
  fail: (error: unknown) => void;
  setTokensPerSecond: (tokensPerSecond: number) => void;
};

export const useModel = create<ModelState>((set, get) => {
  const providers: Record<ModelSource, ModelProvider> = {
    browser: createBrowserProvider(),
    server: createLlamaServerProvider(),
    mock: createMockProvider(goldenResponse, () => get().timing),
  };
  const source = initialSource();
  if (typeof window !== "undefined") queueMicrotask(() => get().prepare());
  return {
    source,
    provider: providers[source],
    status: { state: "idle" },
    timing: defaultMockTiming,
    setSource: (next) => {
      if (typeof window !== "undefined") window.localStorage.setItem(storageKey, next);
      set({ source: next, provider: providers[next], status: { state: "idle" } });
      get().prepare();
    },
    prepare: () => {
      const { provider, status } = get();
      if (provider.id !== "browser") {
        if (status.state === "error") set({ status: { state: "idle" } });
        return;
      }
      if (status.state === "loading" || status.state === "ready") return;
      set({ status: { state: "loading", progress: null } });
      const current = () => get().provider === provider;
      provider
        .load((progress) => {
          if (current()) set({ status: { state: "loading", progress } });
        })
        .then(
          () => current() && set({ status: { state: "ready" } }),
          (error: unknown) => {
            console.error("Model failed to load", error);
            if (current()) set({ status: { state: "error", during: "load" } });
          },
        );
    },
    fail: (error) => {
      console.error("Model stream failed", error);
      if (get().status.state !== "error") set({ status: { state: "error", during: "answer" } });
    },
    setTokensPerSecond: (tokensPerSecond) =>
      set((state) => ({ timing: { ...state.timing, tokensPerSecond } })),
  };
});
