import { sleep } from "./sleep";
import type { GeneratedToken, GenerateRequest, ModelProvider } from "./types";

export type MockTiming = {
  tokensPerSecond: number;
  jitter: number;
  burstChance: number;
  firstTokenMs: [number, number];
  rng: () => number;
};

export const defaultMockTiming: MockTiming = {
  tokensPerSecond: 60,
  jitter: 0.5,
  burstChance: 0.25,
  firstTokenMs: [280, 420],
  rng: Math.random,
};

export function tokenChunks(text: string): string[] {
  return (text.match(/\s+|[^\s]{1,4}/g) ?? []).reduce<string[]>((chunks, piece) => {
    if (/^\s+$/.test(piece) && chunks.length > 0) chunks[chunks.length - 1] += piece;
    else chunks.push(piece);
    return chunks;
  }, []);
}

export function tokenGap(timing: MockTiming): number {
  const { rng, burstChance, jitter } = timing;
  if (rng() < burstChance) return 1;
  const mean = 1000 / timing.tokensPerSecond / (1 - burstChance);
  return mean * (1 + jitter * (2 * rng() - 1));
}

export type Responder = (request: GenerateRequest) => string;

export function createMockProvider(
  respond: Responder,
  timing: () => MockTiming = () => defaultMockTiming,
): ModelProvider {
  return {
    id: "mock",
    async load(onProgress) {
      onProgress?.(1);
    },
    async *stream(request, signal): AsyncGenerator<GeneratedToken> {
      const chunks = tokenChunks(respond(request)).slice(0, request.maxTokens);
      const [low, high] = timing().firstTokenMs;
      await sleep(low + (high - low) * timing().rng(), signal);
      for (const text of chunks) {
        yield { text };
        await sleep(tokenGap(timing()), signal);
      }
    },
  };
}
