import { describe, expect, it } from "vitest";
import { goldenSpecs } from "../golden";
import { goldenResponse } from "./golden";
import { serverEvents, tunedPrompt } from "./llama";
import { createMockProvider, type MockTiming, tokenChunks, tokenGap } from "./mock";
import { buildRequest, patchRequest } from "./prompts";

const instant: MockTiming = {
  tokensPerSecond: 1e6,
  jitter: 0,
  burstChance: 0,
  firstTokenMs: [0, 0],
  rng: () => 0,
};

async function collect(stream: AsyncIterable<{ text: string }>): Promise<string> {
  let text = "";
  for await (const token of stream) text += token.text;
  return text;
}

describe("mock provider", () => {
  it("splits text into short token-like chunks that rejoin exactly", () => {
    const text = 'app softmax "Softmax temperature" icon=flame\nslider T "Temperature" 0.1..5\n';
    const chunks = tokenChunks(text);
    expect(chunks.join("")).toBe(text);
    expect(Math.max(...chunks.map((c) => c.trim().length))).toBeLessThanOrEqual(4);
  });

  it("averages the configured tokens per second, bursts included", () => {
    let seed = 1;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const timing: MockTiming = {
      ...instant,
      tokensPerSecond: 50,
      jitter: 0.5,
      burstChance: 0.25,
      rng,
    };
    let total = 0;
    for (let i = 0; i < 20_000; i++) total += tokenGap(timing);
    expect(total / 20_000).toBeGreaterThan(19);
    expect(total / 20_000).toBeLessThan(21);
  });

  it("streams the golden spec for a build prompt and stops at maxTokens", async () => {
    const provider = createMockProvider(goldenResponse, () => instant);
    const signal = new AbortController().signal;
    expect(await collect(provider.stream(buildRequest("KV cache size"), signal))).toBe(
      goldenSpecs.kvcache,
    );
    const short = await collect(
      provider.stream({ ...buildRequest("KV cache size"), maxTokens: 3 }, signal),
    );
    expect(short).toBe(
      tokenChunks(goldenSpecs.kvcache ?? "")
        .slice(0, 3)
        .join(""),
    );
  });

  it("answers a patch request once, then with nothing when it is already applied", () => {
    const spec = goldenSpecs.softmax ?? "";
    expect(goldenResponse(patchRequest(spec, "add entropy"))).toContain("+ stat entropy");
    const patched = `${spec.trim()}\nstat entropy "Entropy" = 1\n`;
    expect(goldenResponse(patchRequest(patched, "add entropy"))).toBe("");
  });

  it("stops when aborted", async () => {
    const provider = createMockProvider(goldenResponse, () => instant);
    const controller = new AbortController();
    controller.abort();
    const iterator = provider
      .stream(buildRequest("softmax"), controller.signal)
      [Symbol.asyncIterator]();
    await expect(iterator.next()).rejects.toBeDefined();
  });
});

describe("llama-server provider", () => {
  it("reads server-sent events and keeps a partial event", () => {
    const events = serverEvents(
      'data: {"content":"app"}\n\ndata: {"content":" x","stop":false}\n\ndata: {"con',
    );
    const seen: string[] = [];
    let next = events.next();
    while (!next.done) {
      seen.push(next.value.content ?? "");
      next = events.next();
    }
    expect(seen).toEqual(["app", " x"]);
    expect(next.value).toBe('data: {"con');
  });

  it("wraps the compact input in the fine-tune template", () => {
    expect(tunedPrompt("hi")).toBe(
      "<|im_start|>user\nhi<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
    );
    expect(patchRequest('app a "A"\n', "add x").input).toBe('app a "A"\n---\nadd x');
  });
});
