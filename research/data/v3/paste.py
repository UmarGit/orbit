"""v3 pasted configs (C6): rows whose input is the web app's normal form of a pasted snippet.

`normal_form` mirrors web/src/model/paste.ts. Each row keeps the snippet as `raw`, and the
checker confirms that normalizePaste(raw) gives exactly the row's input.
"""

from __future__ import annotations

import json
import math
import random
import re

FIELDS = [
    ("model_type", "model"), ("hidden_size", "model"), ("n_embd", "model"), ("d_model", "model"),
    ("num_hidden_layers", "model"), ("n_layer", "model"), ("num_attention_heads", "model"), ("n_head", "model"),
    ("num_key_value_heads", "model"), ("head_dim", "model"), ("intermediate_size", "model"), ("vocab_size", "model"),
    ("max_position_embeddings", "model"), ("n_positions", "model"), ("torch_dtype", "model"),
    ("per_device_train_batch_size", "train"), ("train_micro_batch_size_per_gpu", "train"),
    ("gradient_accumulation_steps", "train"), ("train_batch_size", "train"), ("learning_rate", "train"),
    ("lr_scheduler_type", "train"), ("warmup_steps", "train"), ("warmup_ratio", "train"),
    ("num_train_epochs", "train"), ("max_steps", "train"), ("weight_decay", "train"), ("max_seq_length", "train"),
    ("zero_stage", "train"), ("step", "log"), ("epoch", "log"), ("loss", "log"), ("eval_loss", "log"),
    ("grad_norm", "log"), ("lr", "log"),
]
GROUP = dict(FIELDS)
QUESTIONS = {"model": "parameter count breakdown for this model",
             "train": "effective batch size and steps for this training config",
             "log": "is this training run going well"}
PAIR = re.compile(r"""(?:--)?["']?([A-Za-z_][\w.]*)["']?\s*(?:[:=]\s*|\s+(?=-?[\d.]))["']?([-+\w.]+)["']?""", re.ASCII)
SETTING = re.compile(r"""^\s*(?:--)?["']?[\w.-]+["']?\s*[:=]?\s*[^\s,]*\s*,?\s*$""", re.ASCII)


def _key(raw: str, text: str) -> str | None:
    key = raw.lower()
    if key == "stage" and "zero_optimization" in text:
        return "zero_stage"
    if key == "zero_optimization.stage":
        return "zero_stage"
    return key if key in GROUP else None


def _words(text: str) -> str:
    text = re.sub(r"\{[\s\S]*\}", " ", text)
    text = " ".join(l for l in text.split("\n") if not SETTING.match(l))
    text = PAIR.sub(lambda m: " " if _key(m.group(1), text) else m.group(0), text)
    text = re.sub(r"[|]+", " ", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"^[\s,;:.]+|[\s,;:]+$", "", text)
    text = re.sub(r"(?:,\s*)+,", ",", text)
    return text.strip()


def normal_form(text: str) -> str | None:
    seen: dict[str, list[str]] = {}
    for m in PAIR.finditer(text):
        key, value = _key(m.group(1), text), m.group(2)
        if not key or not value or not re.search(r"\d", value) and not re.fullmatch(r"[a-z]\w*", value, re.I | re.ASCII):
            continue
        seen.setdefault(key, []).append(value)
    structured = bool(re.search(r"[{\n]", text.strip())) or len(re.findall(r"[:=]", text)) >= 2
    if len(seen) < 2 or not structured:
        return None
    is_log = any(k in seen for k in ("loss", "grad_norm", "eval_loss"))
    counts = {"model": 0, "train": 0, "log": 0}
    out = []
    for key, group in FIELDS:
        values = seen.get(key)
        if not values:
            continue
        counts["log" if key == "learning_rate" and is_log else group] += 1
        last, first = values[-1], values[0]
        out.append((key, f"{last} (first {first})" if key == "loss" and len(values) > 1 and first != last else last))
    group = "model"
    for g in ("train", "log"):
        if counts[g] > counts[group]:
            group = g
    question = _words(text) or QUESTIONS[group]
    return "\n".join([question, *(f"{k}: {v}" for k, v in out)])


# ---------------------------------------------------------------- snippets


def _json(rng, fields: dict) -> str:
    """JSON with numbers written as given, so 2e-05 stays 2e-05."""
    pad = " " * rng.choice([2, 2, 4])

    def value(v):
        if isinstance(v, str) and re.fullmatch(r"-?[\d.]+(?:e-?\d+)?", v):
            return v
        return json.dumps(v)

    return "{\n" + ",\n".join(f'{pad}"{k}": {value(v)}' for k, v in fields.items()) + "\n}"


def _yaml(fields: dict) -> str:
    return "\n".join(f"{k}: {v}" for k, v in fields.items())


def _sci(value: float) -> str:
    mantissa, exponent = f"{value:.1e}".split("e")
    return f"{mantissa.rstrip('0').rstrip('.')}e-{abs(int(exponent)):02d}"


def _ask(rng, question: str | None, block: str) -> str:
    if question is None:
        return block
    return rng.choice([f"{question}\n{block}", f"{question}\n\n{block}", f"{question}:\n{block}"])


GPT_CONFIGS = [(12, 768, 12), (24, 1024, 16), (36, 1280, 20), (48, 1600, 25), (6, 512, 8), (12, 512, 8)]
LLAMA_CONFIGS = [
    (32, 4096, 32, 8, 14336, 128256, 8192), (32, 4096, 32, 32, 11008, 32000, 4096),
    (32, 4096, 32, 8, 14336, 32000, 32768), (80, 8192, 64, 8, 28672, 128256, 8192),
    (16, 2048, 32, 8, 8192, 128256, 131072), (28, 3072, 24, 8, 8192, 128256, 131072),
    (24, 2048, 16, 16, 5504, 32000, 4096), (22, 2048, 32, 4, 5632, 32000, 2048),
]
GPT_WORDS = [None, None, "how many parameters is this", "where do the parameters come from",
             "param count?", "what's the size of this model", "breakdown of params, attention vs mlp vs embeddings"]
KV_WORDS = ["kv cache for this model at {ctx} context", "how much memory does the kv cache take at {ctx} tokens",
            "kv cache size, {ctx} context, {batch} concurrent requests", "kv cache gb for {batch} users at {ctx}"]
BATCH_WORDS = ["{gpus} gpus, {n} examples. effective batch and steps per epoch?",
               "training on {gpus} GPUs with {n} rows, what's my global batch",
               "dataset has {n} examples, world size {gpus}. steps per epoch?",
               "how many optimizer steps per epoch on {gpus} gpus for {n} samples"]
SCHEDULE_WORDS = ["plot my lr schedule", "what does this learning rate schedule look like",
                  "visualize the lr over training", "show the warmup and decay"]
LOG_WORDS = [None, None, "is this going well?", "how is my run doing", "what's the perplexity now",
             "is the loss going down fast enough"]
CLIP_WORDS = ["is gradient clipping at 1.0 kicking in?", "grad norm looks high, what does clipping do here",
              "how much are my gradients being clipped (max_grad_norm 1.0)"]


def _ctx(rng):
    n = rng.choice([4096, 8192, 16384, 32768])
    return n, rng.choice([f"{n // 1024}k", f"{n // 1024}K", str(n)])


def gpt_paste(rng):
    if rng.random() < 0.5:
        layers, d, heads = rng.choice(GPT_CONFIGS)
        vocab = 50257
        cfg = {"model_type": "gpt2", "n_embd": d, "n_head": heads, "n_layer": layers, "n_positions": 1024,
               "vocab_size": vocab, "activation_function": "gelu_new"}
        state = {"name": None, "style": "gpt", "layers": layers, "d": d, "vocab": vocab}
    else:
        layers, d, heads, kv, ffn, vocab, ctx = rng.choice(LLAMA_CONFIGS)
        cfg = {"architectures": ["LlamaForCausalLM"], "hidden_size": d, "intermediate_size": ffn,
               "max_position_embeddings": ctx, "model_type": "llama", "num_attention_heads": heads,
               "num_hidden_layers": layers, "num_key_value_heads": kv, "rms_norm_eps": 1e-05,
               "tie_word_embeddings": False, "torch_dtype": "bfloat16", "vocab_size": vocab}
        state = {"name": None, "style": "llama", "layers": layers, "d": d, "heads": heads, "kv_heads": kv, "ffn": ffn,
                 "vocab": vocab}
    return "gpt_params", _ask(rng, rng.choice(GPT_WORDS), _json(rng, cfg)), state


def kv_paste(rng):
    layers, d, heads, kv, ffn, vocab, ctx_max = rng.choice(LLAMA_CONFIGS)
    seq, ctx = _ctx(rng)
    batch = rng.choice([1, 1, 4, 8, 16])
    cfg = {"hidden_size": d, "num_attention_heads": heads, "num_hidden_layers": layers, "num_key_value_heads": kv,
           "max_position_embeddings": ctx_max, "vocab_size": vocab, "torch_dtype": "bfloat16"}
    template = rng.choice(KV_WORDS)
    if "{batch}" not in template:
        batch = 1
    words = template.format(ctx=ctx, batch=batch)
    state = {"model": None, "layers": layers, "kv_heads": kv, "head_dim": d // heads, "heads": heads, "seq": seq,
             "batch": batch, "dtype": "fp16", "mha": False, "fit": None}
    return "kvcache", _ask(rng, words, _json(rng, cfg)), state


def batch_paste(rng):
    micro, accum = rng.choice([1, 2, 4, 8, 16]), rng.choice([1, 2, 4, 8, 16])
    gpus, n = rng.choice([1, 2, 4, 8]), rng.choice([10000, 50000, 120000, 500000])
    seq = rng.choice([None, 1024, 2048, 4096])
    lr = rng.choice([1e-5, 2e-5, 5e-5, 1e-4, 2e-4])
    fields = {"per_device_train_batch_size": micro, "gradient_accumulation_steps": accum, "learning_rate": _sci(lr),
              "num_train_epochs": rng.choice([1, 2, 3]), "warmup_ratio": 0.03, "lr_scheduler_type": "cosine"}
    if seq:
        fields["max_seq_length"] = seq
    n_text = rng.choice([str(n), f"{n // 1000}k"])
    words = rng.choice(BATCH_WORDS).format(gpus=gpus, n=n_text)
    style = rng.random()
    if style < 0.45:
        block = _yaml(fields)
    elif style < 0.75:
        block = _json(rng, {**fields, "bf16": True, "output_dir": "out"})
    else:
        block = "accelerate launch train.py " + " ".join(f"--{k} {v}" for k, v in fields.items())
    state = {"micro": micro, "accum": accum, "gpus": gpus, "examples": n, "seq": seq}
    return "batch", _ask(rng, words, block), state


def schedule_paste(rng):
    kind = rng.choice(["cosine", "cosine", "linear"])
    peak = rng.choice([0.1, 0.2, 0.5, 1, 2, 3])
    total = rng.choice([1000, 2000, 5000, 10000, 20000])
    warmup = rng.choice([w for w in [0, 50, 100, 200, 500, 1000] if w <= total // 4])
    fields = {"learning_rate": _sci(peak * 1e-4), "lr_scheduler_type": kind, "warmup_steps": warmup, "max_steps": total,
              "per_device_train_batch_size": rng.choice([4, 8, 16]), "weight_decay": rng.choice([0.0, 0.01, 0.1])}
    block = _yaml(fields) if rng.random() < 0.6 else "python train.py " + " ".join(f"--{k} {v}" for k, v in fields.items())
    state = {"peak": peak, "warmup": warmup, "total": total, "final": 0, "kind": kind, "choose": False, "probe": None}
    return "schedule", _ask(rng, rng.choice(SCHEDULE_WORDS), block), state


def _losses(rng, count):
    start = round(rng.choice([2.4, 3.1, 4.2, 6.8, 10.8, 11.6]) + rng.random() * 0.3, 2)
    end = round(start * rng.choice([0.2, 0.35, 0.5, 0.7]), 2)
    return [round(start + (end - start) * (1 - math.exp(-3 * i / (count - 1))) / (1 - math.exp(-3)), 2) for i in range(count)]


def _log_lines(rng, losses, norms, lrs):
    style = rng.random()
    lines = []
    for i, (loss, norm, lr) in enumerate(zip(losses, norms, lrs)):
        step = (i + 1) * rng.choice([10, 50, 100]) if i == 0 else None
        epoch = round((i + 1) * 0.05, 2)
        if style < 0.6:
            lines.append(f"{{'loss': {loss}, 'grad_norm': {norm}, 'learning_rate': {lr}, 'epoch': {epoch}}}")
        else:
            lines.append(f"step {(i + 1) * 100} | loss {loss} | grad_norm {norm} | lr {lr}")
        del step
    return "\n".join(lines)


def log_paste(rng):
    count = rng.choice([3, 4, 5, 6])
    losses = _losses(rng, count)
    norms = [round(rng.uniform(0.3, 2.5), 2) for _ in range(count)]
    lrs = [_sci(rng.choice([1, 2, 5]) * 1e-5)] * count
    raw = _ask(rng, rng.choice(LOG_WORDS), _log_lines(rng, losses, norms, lrs))
    state = {"loss": losses[-1], "other": losses[0], "run": True}
    return "perplexity", raw, state


def clip_paste(rng):
    count = rng.choice([3, 4, 5])
    losses = _losses(rng, count)
    norms = [round(rng.uniform(0.8, 9), 1) for _ in range(count)]
    lrs = [_sci(2e-5)] * count
    raw = _ask(rng, rng.choice(CLIP_WORDS), _log_lines(rng, losses, norms, lrs))
    return "clip", raw, {"norm": norms[-1], "clip": 1}


MAKERS = [(3, gpt_paste), (2, kv_paste), (3, batch_paste), (2, schedule_paste), (2.5, log_paste), (1, clip_paste)]


def paste_row(rng) -> dict | None:
    make = rng.choices([m for _, m in MAKERS], [w for w, _ in MAKERS])[0]
    family, raw, state = make(rng)
    text = normal_form(raw)
    if text is None:
        return None
    return {"family": family, "input": text, "raw": raw, "state": state}
