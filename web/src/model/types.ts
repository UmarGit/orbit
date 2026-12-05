export type GenerateRequest = {
  system: string;
  prompt: string;
  input: string;
  grammar?: string;
  maxTokens: number;
  temperature?: number;
};

export type GeneratedToken = { text: string; logprob?: number };

export interface ModelProvider {
  id: string;
  load(onProgress?: (progress: number) => void): Promise<void>;
  stream(request: GenerateRequest, signal: AbortSignal): AsyncIterable<GeneratedToken>;
}
