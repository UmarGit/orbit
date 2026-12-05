type Group = "model" | "train" | "log";

const fields: readonly (readonly [string, Group])[] = [
  ["model_type", "model"],
  ["hidden_size", "model"],
  ["n_embd", "model"],
  ["d_model", "model"],
  ["num_hidden_layers", "model"],
  ["n_layer", "model"],
  ["num_attention_heads", "model"],
  ["n_head", "model"],
  ["num_key_value_heads", "model"],
  ["head_dim", "model"],
  ["intermediate_size", "model"],
  ["vocab_size", "model"],
  ["max_position_embeddings", "model"],
  ["n_positions", "model"],
  ["torch_dtype", "model"],
  ["per_device_train_batch_size", "train"],
  ["train_micro_batch_size_per_gpu", "train"],
  ["gradient_accumulation_steps", "train"],
  ["train_batch_size", "train"],
  ["learning_rate", "train"],
  ["lr_scheduler_type", "train"],
  ["warmup_steps", "train"],
  ["warmup_ratio", "train"],
  ["num_train_epochs", "train"],
  ["max_steps", "train"],
  ["weight_decay", "train"],
  ["max_seq_length", "train"],
  ["zero_stage", "train"],
  ["step", "log"],
  ["epoch", "log"],
  ["loss", "log"],
  ["eval_loss", "log"],
  ["grad_norm", "log"],
  ["lr", "log"],
];

const groupOf = new Map(fields);

const questions: Record<Group, string> = {
  model: "parameter count breakdown for this model",
  train: "effective batch size and steps for this training config",
  log: "is this training run going well",
};

const pair = /(?:--)?["']?([A-Za-z_][\w.]*)["']?\s*(?:[:=]\s*|\s+(?=-?[\d.]))["']?([-+\w.]+)["']?/g;

export type Pasted = { question: string; fields: [string, string][]; group: Group };

function keyOf(raw: string, text: string): string | null {
  const key = raw.toLowerCase();
  if (key === "stage" && /zero_optimization/.test(text)) return "zero_stage";
  if (key === "zero_optimization.stage") return "zero_stage";
  return groupOf.has(key) ? key : null;
}

function wordsOf(text: string): string {
  return text
    .replace(/\{[\s\S]*\}/g, " ")
    .split("\n")
    .filter((line) => !/^\s*(?:--)?["']?[\w.-]+["']?\s*[:=]?\s*[^\s,]*\s*,?\s*$/.test(line))
    .join(" ")
    .replace(pair, (whole, raw: string) => (keyOf(raw, text) ? " " : whole))
    .replace(/[|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:.]+|[\s,;:]+$/g, "")
    .replace(/(?:,\s*)+,/g, ",")
    .trim();
}

export function readPaste(text: string): Pasted | null {
  const seen = new Map<string, string[]>();
  for (const match of text.matchAll(pair)) {
    const key = keyOf(match[1] ?? "", text);
    const value = match[2];
    if (!key || !value || !/[\d]|^[a-z]\w*$/i.test(value)) continue;
    seen.set(key, [...(seen.get(key) ?? []), value]);
  }
  const structured = /[{\n]/.test(text.trim()) || (text.match(/[:=]/g)?.length ?? 0) >= 2;
  if (seen.size < 2 || !structured) return null;

  const isLog = seen.has("loss") || seen.has("grad_norm") || seen.has("eval_loss");
  const counts: Record<Group, number> = { model: 0, train: 0, log: 0 };
  const result: [string, string][] = [];
  for (const [key, group] of fields) {
    const values = seen.get(key);
    if (!values) continue;
    const effective = key === "learning_rate" && isLog ? "log" : group;
    counts[effective] += 1;
    const last = values[values.length - 1] ?? "";
    const first = values[0] ?? "";
    const shown =
      key === "loss" && values.length > 1 && first !== last ? `${last} (first ${first})` : last;
    result.push([key, shown]);
  }
  const group = (Object.keys(counts) as Group[]).reduce((a, b) => (counts[b] > counts[a] ? b : a));
  return { question: wordsOf(text) || questions[group], fields: result, group };
}

export function normalizePaste(text: string): string {
  const pasted = readPaste(text);
  if (!pasted) return text;
  return [pasted.question, ...pasted.fields.map(([key, value]) => `${key}: ${value}`)].join("\n");
}
