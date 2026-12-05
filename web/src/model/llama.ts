import type { GeneratedToken, ModelProvider } from "./types";

export const llamaUrl = "/llama";

export function tunedPrompt(input: string): string {
  return `<|im_start|>user\n${input}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}

type Event = { content?: string; stop?: boolean };

export function* serverEvents(buffer: string): Generator<Event, string> {
  let rest = buffer;
  let end = rest.indexOf("\n\n");
  while (end !== -1) {
    for (const line of rest.slice(0, end).split("\n")) {
      if (line.startsWith("data: ")) yield JSON.parse(line.slice(6)) as Event;
    }
    rest = rest.slice(end + 2);
    end = rest.indexOf("\n\n");
  }
  return rest;
}

export function createLlamaServerProvider(base = llamaUrl): ModelProvider {
  return {
    id: "llama-server",
    async load(onProgress) {
      const response = await fetch(`${base}/health`);
      if (!response.ok) throw new Error(`llama-server is not ready (${response.status})`);
      onProgress?.(1);
    },
    async *stream(request, signal): AsyncGenerator<GeneratedToken> {
      const response = await fetch(`${base}/completion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          prompt: tunedPrompt(request.input),
          n_predict: request.maxTokens,
          temperature: request.temperature ?? 0,
          stop: ["<|im_end|>"],
          ...(request.grammar ? { grammar: request.grammar } : {}),
          stream: true,
          cache_prompt: true,
        }),
      });
      if (!response.ok || !response.body) throw new Error(`llama-server ${response.status}`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) return;
        const events = serverEvents(buffer + value);
        let next = events.next();
        while (!next.done) {
          if (next.value.content) yield { text: next.value.content };
          if (next.value.stop) return;
          next = events.next();
        }
        buffer = next.value;
      }
    },
  };
}
