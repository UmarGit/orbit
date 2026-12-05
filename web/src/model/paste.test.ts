import { describe, expect, it } from "vitest";
import { normalizePaste, readPaste } from "./paste";

const llama = `{
  "architectures": ["LlamaForCausalLM"],
  "bos_token_id": 128000,
  "hidden_size": 4096,
  "intermediate_size": 14336,
  "max_position_embeddings": 8192,
  "model_type": "llama",
  "num_attention_heads": 32,
  "num_hidden_layers": 32,
  "num_key_value_heads": 8,
  "rope_theta": 500000.0,
  "torch_dtype": "bfloat16",
  "vocab_size": 128256
}`;

describe("readPaste", () => {
  it("reads a Hugging Face config.json and drops the noise", () => {
    expect(normalizePaste(llama)).toBe(
      [
        "parameter count breakdown for this model",
        "model_type: llama",
        "hidden_size: 4096",
        "num_hidden_layers: 32",
        "num_attention_heads: 32",
        "num_key_value_heads: 8",
        "intermediate_size: 14336",
        "vocab_size: 128256",
        "max_position_embeddings: 8192",
        "torch_dtype: bfloat16",
      ].join("\n"),
    );
  });

  it("keeps the user's own words", () => {
    const pasted = readPaste(`will this fit on a 24GB card?\n${llama}`);
    expect(pasted?.question).toBe("will this fit on a 24GB card?");
  });

  it("reads trainer settings mixed with words", () => {
    expect(
      normalizePaste(
        "per_device_train_batch_size: 4, gradient_accumulation_steps: 8, 2 GPUs, 300k examples, how many steps?",
      ),
    ).toBe(
      "2 GPUs, 300k examples, how many steps?\nper_device_train_batch_size: 4\ngradient_accumulation_steps: 8",
    );
  });

  it("reads YAML and command line flags", () => {
    const yaml = readPaste("learning_rate: 2e-4\nnum_train_epochs: 3\nlr_scheduler_type: cosine\n");
    expect(yaml?.group).toBe("train");
    expect(yaml?.fields).toEqual([
      ["learning_rate", "2e-4"],
      ["lr_scheduler_type", "cosine"],
      ["num_train_epochs", "3"],
    ]);
    const flags = readPaste("--per_device_train_batch_size 8\n--learning_rate 1e-5");
    expect(flags?.fields).toEqual([
      ["per_device_train_batch_size", "8"],
      ["learning_rate", "1e-5"],
    ]);
  });

  it("does not take a flag as the value of the word before it", () => {
    const pasted = readPaste(
      "plot it\npython train.py --learning_rate 5e-05 --warmup_steps 0 --max_steps 5000",
    );
    expect(pasted?.fields).toEqual([
      ["learning_rate", "5e-05"],
      ["warmup_steps", "0"],
      ["max_steps", "5000"],
    ]);
  });

  it("reads a DeepSpeed zero stage", () => {
    const pasted = readPaste(
      '{"train_micro_batch_size_per_gpu": 2, "zero_optimization": {"stage": 3, "overlap_comm": true}}',
    );
    expect(pasted?.fields).toEqual([
      ["train_micro_batch_size_per_gpu", "2"],
      ["zero_stage", "3"],
    ]);
  });

  it("reads trainer log lines, keeping the first and last loss", () => {
    const log = `{'loss': 10.82, 'grad_norm': 3.1, 'learning_rate': 0.0002, 'epoch': 0.1}
{'loss': 10.79, 'grad_norm': 2.9, 'learning_rate': 0.0002, 'epoch': 0.2}`;
    expect(normalizePaste(log)).toBe(
      [
        "is this training run going well",
        "learning_rate: 0.0002",
        "epoch: 0.2",
        "loss: 10.79 (first 10.82)",
        "grad_norm: 2.9",
      ].join("\n"),
    );
    expect(readPaste("step 100 | loss 2.31 | lr 3e-4\nstep 200 | loss 2.05 | lr 3e-4")?.group).toBe(
      "log",
    );
  });

  it("leaves ordinary questions alone", () => {
    for (const text of [
      "how many tokens should i train a 7B model on",
      "what is the learning_rate for adam",
      "is 84% vs 86% on 400 examples a real improvement",
      "my loss is 2.3 after 1000 steps, lr 3e-4",
      "compare activation functions, start with tanh",
    ]) {
      expect(normalizePaste(text)).toBe(text);
    }
  });
});
