export type Inputs = Record<string, number | string | boolean | number[]>;
export type Outputs = Record<string, number | number[]>;
export type Reference = (inputs: Inputs) => Outputs;

const num = (inputs: Inputs, key: string): number => {
  const value = inputs[key];
  if (typeof value !== "number") throw new Error(`Input ${key} must be a number`);
  return value;
};

const text = (inputs: Inputs, key: string): string => String(inputs[key]);

function softmaxOf(logits: number[], temperature: number): number[] {
  const scaled = logits.map((logit) => logit / temperature);
  const largest = Math.max(...scaled);
  const weights = scaled.map((value) => Math.exp(value - largest));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

const bitsByPrecision: Record<string, number> = { fp32: 32, bf16: 16, fp16: 16, fp8: 8, int8: 8, int4: 4 };
const bytesByCacheType: Record<string, number> = { fp32: 4, fp16: 2, fp8: 1 };

function cosineLr(step: number, peak: number, warmup: number, total: number, finalShare: number) {
  if (step < warmup) return (peak * step) / warmup;
  const floor = peak * finalShare;
  const progress = (step - warmup) / (total - warmup);
  return floor + (peak - floor) * 0.5 * (1 + Math.cos(Math.PI * progress));
}

export const reference: Record<string, Reference> = {
  softmax: (inputs) => {
    const probabilities = softmaxOf(inputs.logits as number[], num(inputs, "T"));
    const top = Math.max(...probabilities);
    return { probs: probabilities, top, picks: top * 100 };
  },

  lora: (inputs) => {
    const perMatrix = num(inputs, "rank") * (num(inputs, "d_in") + num(inputs, "d_out"));
    const params = perMatrix * num(inputs, "targets") * num(inputs, "layers");
    return { params, millions: params / 1_000_000 };
  },

  weights: (inputs) => {
    const billions = num(inputs, "params");
    const gigabytes = (bits: number) => (billions * bits) / 8;
    const bits = bitsByPrecision[text(inputs, "precision")] ?? Number.NaN;
    const vram = num(inputs, "vram");
    let largest = Number.NaN;
    for (let i = 0; i < 700; i++) {
      const candidate = Number((0.1 + i * 0.1).toPrecision(12));
      if ((candidate * bits) / 8 <= vram) largest = candidate;
    }
    return {
      memory: gigabytes(bits),
      compare: ["fp32", "bf16", "fp16", "int8", "int4"].map((p) => gigabytes(bitsByPrecision[p] ?? 0)),
      fits: gigabytes(bits) <= vram ? 1 : 0,
      largest,
    };
  },

  kvcache: (inputs) => {
    const bytes = bytesByCacheType[text(inputs, "dtype")] ?? Number.NaN;
    const tokens = num(inputs, "seq") * num(inputs, "batch");
    const perToken = 2 * num(inputs, "layers") * num(inputs, "kv_heads") * num(inputs, "head_dim") * bytes;
    const total = perToken * tokens;
    return { gib: total / 2 ** 30, per_token: perToken / 1024, need: num(inputs, "weights") + total / 2 ** 30 };
  },

  training: (inputs) => {
    const perEpoch = Math.ceil(num(inputs, "examples") / (num(inputs, "batch") * num(inputs, "accum")));
    const steps = perEpoch * num(inputs, "epochs");
    return { steps, hours: (steps * num(inputs, "sps")) / 3600 };
  },

  schedule: (inputs) => {
    const peak = num(inputs, "peak");
    const warmup = num(inputs, "warmup");
    const total = num(inputs, "total");
    const share = num(inputs, "final") / 100;
    const at = (step: number) => cosineLr(step, peak, warmup, total, share);
    return {
      end: peak * share,
      "lr@0": at(0),
      [`lr@${warmup / 2}`]: at(warmup / 2),
      [`lr@${warmup}`]: at(warmup),
      [`lr@${(warmup + total) / 2}`]: at((warmup + total) / 2),
      [`lr@${total}`]: at(total),
    };
  },

  metrics: (inputs) => {
    const [tp, fn, fp, tn] = inputs.cm as [number, number, number, number];
    const all = tp + fn + fp + tn;
    const precision = tp / (tp + fp);
    const recall = tp / (tp + fn);
    return {
      precision,
      recall,
      f1: (2 * precision * recall) / (precision + recall),
      accuracy: (tp + tn) / (tp + fp + fn + tn),
      shares: [tp / all, fn / all, fp / all, tn / all],
    };
  },

  cost: (inputs) => {
    const input = (num(inputs, "input_tokens") / 1_000_000) * num(inputs, "input_price");
    const output = (num(inputs, "output_tokens") / 1_000_000) * num(inputs, "output_price");
    return { total: input + output, split: [input, output] };
  },
};
