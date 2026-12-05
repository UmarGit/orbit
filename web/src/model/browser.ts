import type { Wllama } from "@wllama/wllama";
import wasmUrl from "@wllama/wllama/esm/wasm/wllama.wasm?url";
import { tunedPrompt } from "./llama";
import type { GeneratedToken, ModelProvider } from "./types";

export const modelUrl: string =
  import.meta.env.VITE_MODEL_URL ??
  "https://huggingface.co/umarsheikh303/orbit-tools-v3-gguf/resolve/main/orbit-v3-q8_0.gguf";

const firstTokenMs = 30_000;

export function createBrowserProvider(url = modelUrl): ModelProvider {
  const listeners = new Set<(progress: number) => void>();
  let ready: Promise<Wllama> | null = null;

  const open = (): Promise<Wllama> => {
    ready ??= (async () => {
      const { Wllama } = await import("@wllama/wllama");
      const wllama = new Wllama({ default: wasmUrl }, { suppressNativeLog: true });
      await wllama.loadModelFromUrl(url, {
        n_ctx: 2048,
        progressCallback: ({ loaded, total }) => {
          for (const listener of listeners) listener(total > 0 ? loaded / total : 0);
        },
      });
      return wllama;
    })();
    ready.catch(() => {
      ready = null;
    });
    return ready;
  };

  return {
    id: "browser",
    async load(onProgress) {
      if (onProgress) listeners.add(onProgress);
      try {
        await open();
        onProgress?.(1);
      } finally {
        if (onProgress) listeners.delete(onProgress);
      }
    },
    async *stream(request, signal): AsyncGenerator<GeneratedToken> {
      const wllama = await open();
      signal.throwIfAborted();
      const stalled = new AbortController();
      const timer = window.setTimeout(() => stalled.abort(), firstTokenMs);
      try {
        const chunks = await wllama.createCompletion({
          prompt: tunedPrompt(request.input),
          stream: true,
          max_tokens: request.maxTokens,
          temperature: request.temperature ?? 0,
          stop: ["<|im_end|>"],
          ...(request.grammar ? { grammar: request.grammar } : {}),
          abortSignal: AbortSignal.any([signal, stalled.signal]),
        });
        for await (const chunk of chunks) {
          window.clearTimeout(timer);
          const text = chunk.choices[0]?.text;
          if (text) yield { text };
        }
      } catch (error) {
        if (stalled.signal.aborted && !signal.aborted)
          throw new Error("The model did not answer in time");
        throw error;
      } finally {
        window.clearTimeout(timer);
      }
    },
  };
}
