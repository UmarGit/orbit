import { describe, expect, it } from "vitest";
import { outOfScope } from "./scope";

describe("outOfScope", () => {
  it("refuses chit-chat and general knowledge", () => {
    for (const prompt of [
      "my name is Umar",
      "where is bathroom?",
      "who is president",
      "who won the election in 2020",
      "hello!",
      "what's the weather in Lahore",
      "tell me a joke",
      "write an email to my boss",
      "how are you",
      "best pizza recipe",
    ])
      expect(outOfScope(prompt), prompt).toBe(true);
  });

  it("lets ML, numbers and science through", () => {
    for (const prompt of [
      "quantum machine learning/",
      "how neuromorphic computing works? like RC circuit?",
      "whats the speed of car when it travel 20meters in 2 hours.",
      "what is label smoothing",
      "kv cache for llama 3 8b at 32k context",
      "where is the bottleneck in decoding",
      "who is right, model A at 81% or model B at 83% on 500 samples",
      "split 10k examples 80/10/10",
      "python train.py --learning_rate 2e-4",
      "",
    ])
      expect(outOfScope(prompt), prompt).toBe(false);
  });
});
