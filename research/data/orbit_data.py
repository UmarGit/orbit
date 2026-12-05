"""Synthetic training data for Orbit: query -> tool spec, and spec + change -> patch.

Every spec is rendered from a small state per tool family, so the values the user
mentions become the tool's defaults. Patches are computed as a diff between two
rendered specs. Run `python research/data/orbit_data.py` to write the splits, then
`node web/scripts/check-pairs.ts research/data/orbit_v1` to validate every row with
the web app's own parser, validator and evaluator.

Splits hold out whole phrasings: the last template of every family and language is
used only in the test split.
"""

from __future__ import annotations

import copy
import json
import math
import random
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

SEED = 7
N_BUILD = 5200
N_PATCH = 1800
N_TEST = 400

# Public architecture facts only: layers, KV heads, head dim, hidden size, vocab.
MODELS = {
    "Llama 3 8B": dict(params=8, layers=32, kv_heads=8, head_dim=128, hidden=4096, vocab=128256),
    "Llama 3 70B": dict(params=70, layers=80, kv_heads=8, head_dim=128, hidden=8192, vocab=128256),
    "Llama 2 7B": dict(params=7, layers=32, kv_heads=32, head_dim=128, hidden=4096, vocab=32000),
    "Mistral 7B": dict(params=7, layers=32, kv_heads=8, head_dim=128, hidden=4096, vocab=32000),
    "Qwen2.5 7B": dict(params=7, layers=28, kv_heads=4, head_dim=128, hidden=3584, vocab=152064),
}
MODEL_ALIASES = {
    "Llama 3 8B": ["Llama 3 8B", "llama-3-8b", "Llama3 8B", "лламы 3 8B"],
    "Llama 3 70B": ["Llama 3 70B", "llama-3-70b", "Llama3 70B", "лламы 3 70B"],
    "Llama 2 7B": ["Llama 2 7B", "llama-2-7b", "Llama2 7B"],
    "Mistral 7B": ["Mistral 7B", "mistral-7b", "мистраль 7B"],
    "Qwen2.5 7B": ["Qwen2.5 7B", "qwen2.5-7b", "Qwen 2.5 7B"],
}

BITS = {"fp32": 32, "bf16": 16, "fp16": 16, "fp8": 8, "int8": 8, "int4": 4}
KV_BYTES = {"fp32": 4, "fp16": 2, "fp8": 1, "int4": 0.5}
TINTS = ["graphite", "green", "orange", "purple", "pink", "blue", "yellow"]


# ---------------------------------------------------------------- formatting


def num(x: float) -> str:
    """A number exactly as the spec writes it."""
    if float(x).is_integer():
        return str(int(x))
    return f"{x:.6f}".rstrip("0").rstrip(".")


def billions(rng: random.Random, b: float, lang: str) -> str:
    if b < 1 and rng.random() < 0.5:
        return f"{int(b * 1000)}M"
    forms = [f"{num(b)}B", f"{num(b)}b", f"{num(b)} billion"] if lang == "en" else [
        f"{num(b)}B", f"{num(b)}b", f"{num(b)} млрд",
    ]
    return rng.choice(forms)


def thousands(rng: random.Random, n: int, lang: str) -> str:
    if n % 1000 == 0 and rng.random() < 0.55:
        k = n // 1000
        return f"{k}k" if lang == "en" or rng.random() < 0.5 else f"{k} тыс."
    if rng.random() < 0.3:
        return f"{n:,}" if lang == "en" else f"{n:,}".replace(",", " ")
    return str(n)


def millions(rng: random.Random, n: int, lang: str) -> str:
    if n % 1_000_000 == 0:
        m = n // 1_000_000
        return rng.choice([f"{m}M", f"{m} million"] if lang == "en" else [f"{m}M", f"{m} млн"])
    return thousands(rng, n, lang)


def context(rng: random.Random, n: int) -> str:
    return rng.choice([f"{n // 1024}k", f"{n // 1024}K", str(n)])


def lr_text(rng: random.Random, peak_e4: float) -> str:
    value = peak_e4 * 1e-4
    sci = f"{num(peak_e4)}e-4"
    if peak_e4 < 1:
        sci = f"{num(peak_e4 * 10)}e-5"
    return rng.choice([sci, f"{value:.6f}".rstrip("0")])


def nice_ceil(x: float) -> float:
    for step in (10, 50, 100, 500, 1000):
        if x <= step * 20:
            return math.ceil(x / step) * step
    return math.ceil(x / 1000) * 1000


# ---------------------------------------------------------------- noise


FILLERS = {
    "en": ["", "", "", "", "hey, ", "hi! ", "quick question: ", "ok so ", "hmm, "],
    "ru": ["", "", "", "", "привет, ", "вопрос: ", "слушай, ", "так, "],
}


def typo(rng: random.Random, word: str, p: float) -> str:
    if len(word) > 5 and word.isalpha() and rng.random() < p:
        i = rng.randrange(1, len(word) - 1)
        return word[:i] + word[i + 1 :]
    return word


def finish(rng: random.Random, text: str, lang: str) -> str:
    text = (rng.choice(FILLERS[lang]) + text).strip()
    if '"' in text:
        return text
    if rng.random() < 0.35:
        text = text.lower()
    if rng.random() < 0.3:
        text = text.rstrip("?.!")
    return " ".join(typo(rng, w, 0.03) for w in text.split())


# ---------------------------------------------------------------- families


@dataclass
class Family:
    name: str
    sample: Callable[[random.Random], dict]
    render: Callable[[dict], list[str]]
    queries: dict[str, list[Callable[[random.Random, dict], str]]]
    changes: list[Callable[[random.Random, dict, str], tuple[str, dict] | None]] = field(default_factory=list)


def header(s: dict, app_id: str, title: str, icon: str, tint: str, size: str = "m") -> str:
    return f'app {app_id} "{s.get("title", title)}" icon={icon} tint={s.get("tint", tint)} size={size}'


# --- weights ------------------------------------------------------------


def weights_sample(rng):
    s = {"params": rng.choice([0.5, 1, 1.5, 3, 7, 8, 13, 14, 32, 34, 70, 72, 405]),
         "precision": "bf16", "options": ["fp32", "bf16", "fp16", "int8", "int4"],
         "bar": rng.random() < 0.85, "gpu": None}
    if rng.random() < 0.5:
        s["precision"] = rng.choice(["fp32", "fp16", "int8", "int4", "fp8"])
    if s["precision"] == "fp8" or rng.random() < 0.08:
        s["options"] = ["fp32", "bf16", "fp16", "fp8", "int8", "int4"]
    if rng.random() < 0.25:
        s["gpu"] = rng.choice([8, 12, 16, 24, 40, 48, 80])
    return s


def bits_expr(options):
    explicit = [o for o in options if BITS[o] != 16]
    expr = "16"
    for o in reversed(explicit):
        expr = f'if(precision == "{o}", {BITS[o]}, {expr})'
    return expr


def weights_render(s):
    hi = max(70, nice_ceil(s["params"] * 1.5))
    lines = [
        header(s, "weights", "Model weight memory", "memory", "blue"),
        f'slider params "Parameters" 0.1..{num(hi)} step=0.1 = {num(s["params"])} unit=B',
        f'select precision "Precision" {"|".join(s["options"])} = {s["precision"]}',
    ]
    if s["gpu"] is not None:
        lines.append(f'number gpu "GPU memory" = {s["gpu"]} unit=GB')
    lines += [
        f"let bits = {bits_expr(s['options'])}",
        'stat memory "Weight memory" = params * bits / 8 unit=GB format=0.0',
    ]
    if s["gpu"] is not None:
        lines.append('stat free "Left on the GPU" = gpu - memory unit=GB format=0.0')
    if s["bar"]:
        bits = ", ".join(str(BITS[o]) for o in s["options"])
        labels = ", ".join(f'"{o}"' for o in s["options"])
        lines.append(
            f'bar compare "Memory by precision, GB" = params * [{bits}] / 8 labels=[{labels}] format=0.0'
        )
    lines.append('note "Weights only. Activations, optimizer state and KV cache are extra. Approximate."')
    return lines


def _prec(s, lang):
    if s["precision"] == "bf16":
        return ""
    return f" in {s['precision']}" if lang == "en" else f" в {s['precision']}"


def _gpu(s, lang):
    if s["gpu"] is None:
        return ""
    return f", will it fit on a {s['gpu']}GB GPU?" if lang == "en" else f", влезет ли в {s['gpu']} ГБ видеопамяти?"


def _just(s, lang):
    if s["bar"]:
        return ""
    return ", just the number" if lang == "en" else ", только число"


WEIGHTS_Q = {
    "en": [
        lambda r, s: f"how much memory do the weights of a {billions(r, s['params'], 'en')} model take{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"weight memory for {billions(r, s['params'], 'en')} params{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"VRAM needed to load a {billions(r, s['params'], 'en')} LLM{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"{billions(r, s['params'], 'en')} model{_prec(s, 'en')}, how many GB{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"calculator for model size in GB, {billions(r, s['params'], 'en')}{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"what does quantization do to memory for a {billions(r, s['params'], 'en')} model{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
        lambda r, s: f"compare precisions for a {billions(r, s['params'], 'en')} checkpoint{_prec(s, 'en')}{_gpu(s, 'en')}{_just(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"сколько памяти займут веса модели на {billions(r, s['params'], 'ru')}{_prec(s, 'ru')}{_gpu(s, 'ru')}{_just(s, 'ru')}",
        lambda r, s: f"память под веса {billions(r, s['params'], 'ru')} параметров{_prec(s, 'ru')}{_gpu(s, 'ru')}{_just(s, 'ru')}",
        lambda r, s: f"сколько VRAM нужно для модели {billions(r, s['params'], 'ru')}{_prec(s, 'ru')}{_gpu(s, 'ru')}{_just(s, 'ru')}",
        lambda r, s: f"калькулятор размера модели в гигабайтах, {billions(r, s['params'], 'ru')}{_prec(s, 'ru')}{_gpu(s, 'ru')}{_just(s, 'ru')}",
        lambda r, s: f"как квантизация меняет память для модели {billions(r, s['params'], 'ru')}{_prec(s, 'ru')}{_gpu(s, 'ru')}{_just(s, 'ru')}",
    ],
}


def weights_add_fp8(rng, s, lang):
    if "fp8" in s["options"]:
        return None
    t = copy.deepcopy(s)
    t["options"] = ["fp32", "bf16", "fp16", "fp8", "int8", "int4"]
    return rng.choice(["add an fp8 option", "add fp8", "include fp8 too"] if lang == "en" else
                      ["добавь fp8", "добавь вариант fp8"]), t


def weights_gpu(rng, s, lang):
    if s["gpu"] is not None:
        return None
    t = copy.deepcopy(s)
    t["gpu"] = rng.choice([16, 24, 48, 80])
    return (f"will it fit on a {t['gpu']}GB card?" if lang == "en" else f"влезет ли в {t['gpu']} ГБ?"), t


def weights_no_bar(rng, s, lang):
    if not s["bar"]:
        return None
    t = copy.deepcopy(s)
    t["bar"] = False
    return rng.choice(["remove the chart", "hide the bar chart"] if lang == "en" else ["убери график", "без графика"]), t


def weights_default(rng, s, lang):
    choices = [o for o in s["options"] if o != s["precision"]]
    t = copy.deepcopy(s)
    t["precision"] = rng.choice(choices)
    return (f"start at {t['precision']}" if lang == "en" else f"по умолчанию {t['precision']}"), t


# --- kv cache -----------------------------------------------------------


def kv_sample(rng):
    named = rng.random() < 0.6
    model = rng.choice(list(MODELS)) if named else None
    arch = MODELS[model] if model else dict(
        layers=rng.choice([16, 24, 28, 32, 40, 48, 60, 80]),
        kv_heads=rng.choice([1, 2, 4, 8, 16, 32]),
        head_dim=rng.choice([64, 128, 256]),
    )
    s = {"model": model, "layers": arch["layers"], "kv_heads": arch["kv_heads"],
         "head_dim": arch["head_dim"], "seq": rng.choice([2048, 4096, 8192, 16384, 32768, 65536, 131072]),
         "batch": rng.choice([1, 1, 1, 2, 4, 8, 16, 32]), "dtype": "fp16", "options": ["fp32", "fp16", "fp8"]}
    if rng.random() < 0.3:
        s["dtype"] = rng.choice(["fp8", "fp32"])
    if rng.random() < 0.08:
        s["options"] = ["fp32", "fp16", "fp8", "int4"]
    if model:
        s["title"] = f"KV cache, {model}"
    return s


def kv_bytes_expr(options):
    expr = "2"
    for o in reversed([o for o in options if o != "fp16"]):
        expr = f'if(dtype == "{o}", {num(KV_BYTES[o])}, {expr})'
    return expr


def kv_render(s):
    return [
        header(s, "kvcache", "KV cache size", "database", "green", "l"),
        f'slider layers "Layers" 1..128 step=1 = {s["layers"]}',
        f'slider kv_heads "KV heads" 1..64 step=1 = {s["kv_heads"]}',
        f'select head_dim "Head dimension" 64|128|256 = {s["head_dim"]}',
        f'slider seq "Sequence length" 512..131072 step=512 = {s["seq"]}',
        f'slider batch "Batch size" 1..64 step=1 = {s["batch"]}',
        f'select dtype "Cache precision" {"|".join(s["options"])} = {s["dtype"]}',
        f"let bytes = {kv_bytes_expr(s['options'])}",
        "let total = 2 * layers * kv_heads * head_dim * seq * batch * bytes",
        'stat gib "KV cache" = total / 1024^3 unit=GiB format=0.00',
        'stat per_token "Per token" = total / (seq * batch) / 1024 unit=KiB format=0.0',
        'note "Keys and values for every layer. Approximate, ignores paging overhead."',
    ]


def _arch(r, s, lang):
    if s["model"]:
        return r.choice(MODEL_ALIASES[s["model"]])
    if lang == "en":
        return f"a model with {s['layers']} layers, {s['kv_heads']} KV heads and head dim {s['head_dim']}"
    return f"модели с {s['layers']} слоями, {s['kv_heads']} KV-головами и head dim {s['head_dim']}"


def _batch(s, lang):
    if s["batch"] == 1:
        return ""
    return f", batch {s['batch']}" if lang == "en" else f", батч {s['batch']}"


def _dtype(s, lang):
    if s["dtype"] == "fp16":
        return ""
    return f", {s['dtype']} cache" if lang == "en" else f", кэш в {s['dtype']}"


KV_Q = {
    "en": [
        lambda r, s: f"KV cache size for {_arch(r, s, 'en')} at {context(r, s['seq'])} context{_batch(s, 'en')}{_dtype(s, 'en')}",
        lambda r, s: f"how much memory does the KV cache of {_arch(r, s, 'en')} need with {context(r, s['seq'])} tokens{_batch(s, 'en')}{_dtype(s, 'en')}",
        lambda r, s: f"kv cache calculator, {_arch(r, s, 'en')}, seq len {s['seq']}{_batch(s, 'en')}{_dtype(s, 'en')}",
        lambda r, s: f"long context memory: {_arch(r, s, 'en')} with {context(r, s['seq'])}{_batch(s, 'en')}{_dtype(s, 'en')}",
        lambda r, s: f"why does long context eat memory? use {_arch(r, s, 'en')}, {context(r, s['seq'])}{_batch(s, 'en')}{_dtype(s, 'en')}",
        lambda r, s: f"GB of KV cache for {_arch(r, s, 'en')} serving {context(r, s['seq'])} tokens{_batch(s, 'en')}{_dtype(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"размер KV-кэша для {_arch(r, s, 'ru')} на контексте {context(r, s['seq'])}{_batch(s, 'ru')}{_dtype(s, 'ru')}",
        lambda r, s: f"сколько памяти займет kv cache {_arch(r, s, 'ru')} при {context(r, s['seq'])} токенах{_batch(s, 'ru')}{_dtype(s, 'ru')}",
        lambda r, s: f"калькулятор kv кэша: {_arch(r, s, 'ru')}, длина {s['seq']}{_batch(s, 'ru')}{_dtype(s, 'ru')}",
        lambda r, s: f"почему длинный контекст съедает память? {_arch(r, s, 'ru')}, {context(r, s['seq'])}{_batch(s, 'ru')}{_dtype(s, 'ru')}",
        lambda r, s: f"память под кэш ключей и значений, {_arch(r, s, 'ru')}, {context(r, s['seq'])}{_batch(s, 'ru')}{_dtype(s, 'ru')}",
    ],
}


def kv_int4(rng, s, lang):
    if "int4" in s["options"]:
        return None
    t = copy.deepcopy(s)
    t["options"] = ["fp32", "fp16", "fp8", "int4"]
    return ("add int4 cache" if lang == "en" else "добавь int4"), t


def kv_seq(rng, s, lang):
    t = copy.deepcopy(s)
    t["seq"] = rng.choice([v for v in [4096, 8192, 32768, 131072] if v != s["seq"]])
    return (f"set context to {context(rng, t['seq'])}" if lang == "en" else f"поставь контекст {context(rng, t['seq'])}"), t


# --- LoRA ---------------------------------------------------------------

TARGETS = {2: ("q and v", "q и v"), 4: ("q, k, v and o", "q, k, v и o"), 7: ("all linear layers", "все линейные слои")}


def lora_sample(rng):
    named = rng.random() < 0.45
    model = rng.choice(list(MODELS)) if named else None
    hidden = MODELS[model]["hidden"] if model else rng.choice([1024, 2048, 3072, 4096, 5120, 8192])
    layers = MODELS[model]["layers"] if model else rng.choice([12, 24, 28, 32, 40, 48, 80])
    s = {"model": model, "rank": rng.choice([4, 8, 16, 16, 32, 64, 128]), "hidden": hidden,
         "targets": rng.choice([2, 4, 4, 7]), "layers": layers, "base": None}
    if model and rng.random() < 0.3:
        s["base"] = MODELS[model]["params"]
    return s


def lora_render(s):
    lines = [
        header(s, "lora", "LoRA trainable parameters", "layers", "purple"),
        f'slider rank "Rank" 1..256 step=1 = {s["rank"]}',
        f'number d_in "Input dimension" = {s["hidden"]}',
        f'number d_out "Output dimension" = {s["hidden"]}',
        f'slider targets "Target matrices per layer" 1..7 step=1 = {s["targets"]}',
        f'slider layers "Layers" 1..128 step=1 = {s["layers"]}',
    ]
    if s["base"] is not None:
        lines.append(f'number base "Base model parameters" = {num(s["base"])} unit=B')
    lines += [
        'stat params "Trainable parameters" = rank * (d_in + d_out) * targets * layers format=0',
        'stat millions "In millions" = params / 1e6 unit=M format=0.00',
    ]
    if s["base"] is not None:
        lines.append('stat share "Share of the base model" = params / (base * 1e9) * 100 unit="%" format=0.000')
    lines.append('note "Assumes every target matrix is d_in by d_out."')
    return lines


def _lmodel(r, s, lang):
    if s["model"]:
        return r.choice(MODEL_ALIASES[s["model"]])
    if lang == "en":
        return f"a {s['layers']} layer model with hidden size {s['hidden']}"
    return f"модели с {s['layers']} слоями и hidden size {s['hidden']}"


def _share(s, lang):
    if s["base"] is None:
        return ""
    return ", and what share of the model is that" if lang == "en" else ", и какая это доля модели"


LORA_Q = {
    "en": [
        lambda r, s: f"LoRA rank {s['rank']} on {TARGETS[s['targets']][0]} of {_lmodel(r, s, 'en')}, how many trainable params{_share(s, 'en')}",
        lambda r, s: f"trainable parameters for LoRA r={s['rank']}, {_lmodel(r, s, 'en')}, targets {TARGETS[s['targets']][0]}{_share(s, 'en')}",
        lambda r, s: f"how big is a rank {s['rank']} adapter for {_lmodel(r, s, 'en')} ({TARGETS[s['targets']][0]}){_share(s, 'en')}",
        lambda r, s: f"lora param count: r {s['rank']}, {TARGETS[s['targets']][0]}, {_lmodel(r, s, 'en')}{_share(s, 'en')}",
        lambda r, s: f"what does LoRA rank change? start with rank {s['rank']} on {_lmodel(r, s, 'en')}, {TARGETS[s['targets']][0]}{_share(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"LoRA ранга {s['rank']} на {TARGETS[s['targets']][1]} для {_lmodel(r, s, 'ru')}, сколько обучаемых параметров{_share(s, 'ru')}",
        lambda r, s: f"число параметров адаптера r={s['rank']}, {_lmodel(r, s, 'ru')}, {TARGETS[s['targets']][1]}{_share(s, 'ru')}",
        lambda r, s: f"сколько весов обучает lora rank {s['rank']} на {_lmodel(r, s, 'ru')} ({TARGETS[s['targets']][1]}){_share(s, 'ru')}",
        lambda r, s: f"что меняет ранг LoRA? ранг {s['rank']}, {_lmodel(r, s, 'ru')}, {TARGETS[s['targets']][1]}{_share(s, 'ru')}",
    ],
}


def lora_rank(rng, s, lang):
    t = copy.deepcopy(s)
    t["rank"] = rng.choice([r for r in [8, 32, 64] if r != s["rank"]])
    return (f"use rank {t['rank']}" if lang == "en" else f"поставь ранг {t['rank']}"), t


# --- training plan ------------------------------------------------------


def training_sample(rng):
    return {"examples": rng.choice([5000, 10000, 20000, 50000, 100000, 250000, 1000000]),
            "batch": rng.choice([1, 2, 4, 8, 16, 32, 64]), "accum": rng.choice([1, 1, 2, 4, 8, 16]),
            "epochs": rng.choice([1, 1, 2, 3, 3, 5]), "sps": rng.choice([0.5, 0.8, 1, 1.5, 2, 3, 4.5]),
            "price": None}


def training_render(s):
    lines = [
        header(s, "training", "Training plan", "clock", "graphite"),
        f'number examples "Training examples" = {s["examples"]}',
        f'slider batch "Batch size" 1..128 step=1 = {s["batch"]}',
        f'slider accum "Gradient accumulation" 1..64 step=1 = {s["accum"]}',
        f'slider epochs "Epochs" 1..10 step=1 = {s["epochs"]}',
        f'number sps "Seconds per step" = {num(s["sps"])} unit=s',
    ]
    if s["price"] is not None:
        lines.append(f'number gpu_price "GPU price per hour" = {num(s["price"])} unit=USD')
    lines += [
        'stat steps "Optimizer steps" = ceil(examples / (batch * accum)) * epochs format=0',
        'stat hours "Training time" = steps * sps / 3600 unit=h format=0.0',
    ]
    if s["price"] is not None:
        lines.append('stat compute "Compute cost" = hours * gpu_price unit=USD format=0.00')
    lines.append('note "Seconds per step depends on your hardware. Measure it first. Approximate."')
    return lines


TRAINING_Q = {
    "en": [
        lambda r, s: f"how long will training take: {thousands(r, s['examples'], 'en')} examples, batch {s['batch']}, grad accum {s['accum']}, {s['epochs']} epochs, {num(s['sps'])}s per step",
        lambda r, s: f"training time for {thousands(r, s['examples'], 'en')} samples x {s['epochs']} epochs at batch size {s['batch']} with accumulation {s['accum']}, step takes {num(s['sps'])} s",
        lambda r, s: f"number of optimizer steps: dataset {thousands(r, s['examples'], 'en')}, bs {s['batch']}, accumulation {s['accum']}, epochs {s['epochs']}, {num(s['sps'])} sec/step",
        lambda r, s: f"plan my fine-tune: {thousands(r, s['examples'], 'en')} rows, {s['epochs']} epochs, batch {s['batch']}, accum {s['accum']}, about {num(s['sps'])}s each step",
        lambda r, s: f"steps and hours for {s['epochs']} epochs over {thousands(r, s['examples'], 'en')} examples (batch {s['batch']}, grad accum {s['accum']}, {num(s['sps'])} s/step)",
    ],
    "ru": [
        lambda r, s: f"сколько будет идти обучение: {thousands(r, s['examples'], 'ru')} примеров, батч {s['batch']}, накопление градиента {s['accum']}, {s['epochs']} эпохи, {num(s['sps'])} с на шаг",
        lambda r, s: f"время обучения на {thousands(r, s['examples'], 'ru')} примерах, {s['epochs']} эпох, batch size {s['batch']}, accum {s['accum']}, шаг {num(s['sps'])} сек",
        lambda r, s: f"посчитай шаги оптимизатора: датасет {thousands(r, s['examples'], 'ru')}, батч {s['batch']}, аккумуляция {s['accum']}, эпох {s['epochs']}, {num(s['sps'])} с/шаг",
        lambda r, s: f"план файнтюна: {thousands(r, s['examples'], 'ru')} строк, {s['epochs']} эпохи, батч {s['batch']}, accum {s['accum']}, примерно {num(s['sps'])} с на шаг",
    ],
}


def training_price(rng, s, lang):
    if s["price"] is not None:
        return None
    t = copy.deepcopy(s)
    t["price"] = rng.choice([0.5, 1.2, 2, 2.5, 4])
    return (f"add cost at ${num(t['price'])} per GPU hour" if lang == "en" else f"добавь стоимость, ${num(t['price'])} за час GPU"), t


# --- LR schedule --------------------------------------------------------


def schedule_sample(rng):
    total = rng.choice([1000, 2000, 5000, 10000, 15000, 20000])
    return {"peak": rng.choice([0.5, 1, 2, 3, 5, 6, 10]), "warmup": min(total // 2, rng.choice([0, 100, 200, 500, 1000, 2000])),
            "total": total, "final": rng.choice([0, 0, 5, 10, 20]), "share": False}


def schedule_render(s):
    lines = [
        header(s, "schedule", "Cosine LR schedule", "wave", "graphite", "l"),
        f'slider peak "Peak LR" 0.5..10 step=0.5 = {num(s["peak"])} unit="e-4"',
        f'slider warmup "Warmup steps" 0..2000 step=50 = {s["warmup"]}',
        f'slider total "Total steps" 1000..20000 step=500 = {s["total"]}',
        f'slider final "Final LR" 0..50 step=5 = {s["final"]} unit="%"',
        "let min_lr = peak * final / 100",
        'line lr "Learning rate, 1e-4" x=0..total y=if(x < warmup, peak * x / warmup, min_lr + (peak - min_lr) * 0.5 * (1 + cos(pi * (x - warmup) / (total - warmup))))',
        'stat end "Final learning rate" = min_lr unit="e-4" format=0.00',
    ]
    if s["share"]:
        lines.append('stat warm_share "Warmup share" = warmup / total * 100 unit="%" format=0.0')
    lines.append('note "Linear warmup to the peak, then cosine decay to the final LR."')
    return lines


def _final(s, lang):
    if s["final"] == 0:
        return ""
    return f", decaying to {s['final']}% of peak" if lang == "en" else f", спад до {s['final']}% от пика"


SCHEDULE_Q = {
    "en": [
        lambda r, s: f"cosine LR schedule with {s['warmup']} warmup steps, peak {lr_text(r, s['peak'])}, {thousands(r, s['total'], 'en')} total steps{_final(s, 'en')}",
        lambda r, s: f"plot learning rate: linear warmup {s['warmup']} steps then cosine decay, max lr {lr_text(r, s['peak'])}, {s['total']} steps{_final(s, 'en')}",
        lambda r, s: f"show me warmup plus cosine annealing, lr {lr_text(r, s['peak'])}, warmup {s['warmup']}, total {thousands(r, s['total'], 'en')}{_final(s, 'en')}",
        lambda r, s: f"what does a cosine schedule look like? peak {lr_text(r, s['peak'])} over {thousands(r, s['total'], 'en')} steps with {s['warmup']} warmup{_final(s, 'en')}",
        lambda r, s: f"lr curve for {s['total']} steps, {s['warmup']} warmup, peak lr {lr_text(r, s['peak'])}{_final(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"косинусное расписание lr: разогрев {s['warmup']} шагов, пик {lr_text(r, s['peak'])}, всего {thousands(r, s['total'], 'ru')} шагов{_final(s, 'ru')}",
        lambda r, s: f"график learning rate: warmup {s['warmup']}, потом косинус, максимум {lr_text(r, s['peak'])}, {s['total']} шагов{_final(s, 'ru')}",
        lambda r, s: f"покажи разогрев и косинусный спад, lr {lr_text(r, s['peak'])}, warmup {s['warmup']}, всего {thousands(r, s['total'], 'ru')}{_final(s, 'ru')}",
        lambda r, s: f"как выглядит cosine schedule? пик {lr_text(r, s['peak'])}, {thousands(r, s['total'], 'ru')} шагов, разогрев {s['warmup']}{_final(s, 'ru')}",
    ],
}


def schedule_share(rng, s, lang):
    if s["share"]:
        return None
    t = copy.deepcopy(s)
    t["share"] = True
    return ("show what share is warmup" if lang == "en" else "покажи долю разогрева"), t


# --- softmax ------------------------------------------------------------


def softmax_sample(rng):
    logits = [2, 1, 0.5, 0, -1]
    if rng.random() < 0.4:
        logits = rng.choice([[3, 1, 0.2], [1, 2, 3, 4], [5, 2, 1, 0, -2], [0.5, 0.4, 0.1], [4, 3.5, 1, -1]])
    return {"T": rng.choice([0.1, 0.2, 0.5, 0.7, 1, 1, 1.5, 2, 3]), "logits": logits, "entropy": False}


def softmax_render(s):
    lines = [
        header(s, "softmax", "Softmax temperature", "flame", "orange"),
        f'slider T "Temperature" 0.1..5 step=0.1 = {num(s["T"])}',
        f'list logits "Logits" = [{", ".join(num(v) for v in s["logits"])}]',
        "let p = softmax(logits / T)",
        'bar probs "Probabilities" = p labels=logits format=0.00',
        'stat top "Top probability" = max(p) format=0.00',
    ]
    if s["entropy"]:
        lines.append('stat entropy "Entropy" = -sum(p * log(p)) unit=nats format=0.00')
    lines.append('note "Higher temperature flattens the distribution."')
    return lines


def _logits(s, lang):
    if s["logits"] == [2, 1, 0.5, 0, -1]:
        return ""
    return f", logits {', '.join(num(v) for v in s['logits'])}" if lang == "en" else f", логиты {', '.join(num(v) for v in s['logits'])}"


SOFTMAX_Q = {
    "en": [
        lambda r, s: f"softmax temperature playground, start at T={num(s['T'])}{_logits(s, 'en')}",
        lambda r, s: f"what does sampling temperature do? temperature {num(s['T'])}{_logits(s, 'en')}",
        lambda r, s: f"show softmax probabilities at temperature {num(s['T'])}{_logits(s, 'en')}",
        lambda r, s: f"explain temperature in LLM sampling with a slider, default {num(s['T'])}{_logits(s, 'en')}",
        lambda r, s: f"how does T={num(s['T'])} change the distribution{_logits(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"песочница температуры softmax, T={num(s['T'])}{_logits(s, 'ru')}",
        lambda r, s: f"что делает температура при сэмплировании? температура {num(s['T'])}{_logits(s, 'ru')}",
        lambda r, s: f"покажи вероятности softmax при температуре {num(s['T'])}{_logits(s, 'ru')}",
        lambda r, s: f"объясни температуру в LLM с ползунком, по умолчанию {num(s['T'])}{_logits(s, 'ru')}",
    ],
}


def softmax_entropy(rng, s, lang):
    if s["entropy"]:
        return None
    t = copy.deepcopy(s)
    t["entropy"] = True
    return rng.choice(["add entropy", "show the entropy too"] if lang == "en" else ["добавь энтропию", "покажи энтропию"]), t


# --- precision / recall -------------------------------------------------


def metrics_sample(rng):
    tp = rng.choice([30, 50, 80, 120, 300, 450, 900])
    return {"tp": tp, "fp": rng.choice([2, 5, 10, 20, 40, 80]), "fn": rng.choice([3, 10, 15, 25, 60]),
            "tn": rng.choice([100, 400, 890, 2000, 9000]), "spec": False}


def metrics_render(s):
    lines = [
        header(s, "metrics", "Precision, recall and F1", "target", "pink"),
        f'number tp "True positives" = {s["tp"]}',
        f'number fp "False positives" = {s["fp"]}',
        f'number fn "False negatives" = {s["fn"]}',
        f'number tn "True negatives" = {s["tn"]}',
        'stat precision "Precision" = tp / (tp + fp) format=0.000',
        'stat recall "Recall" = tp / (tp + fn) format=0.000',
        'stat f1 "F1" = 2 * precision * recall / (precision + recall) format=0.000',
        'stat accuracy "Accuracy" = (tp + tn) / (tp + fp + fn + tn) format=0.000',
    ]
    if s["spec"]:
        lines.append('stat specificity "Specificity" = tn / (tn + fp) format=0.000')
    return lines


METRICS_Q = {
    "en": [
        lambda r, s: f"precision recall and F1 for TP {s['tp']}, FP {s['fp']}, FN {s['fn']}, TN {s['tn']}",
        lambda r, s: f"my classifier got {s['tp']} true positives, {s['fp']} false positives, {s['fn']} false negatives and {s['tn']} true negatives, how good is it",
        lambda r, s: f"confusion matrix tp={s['tp']} fp={s['fp']} fn={s['fn']} tn={s['tn']}, compute the metrics",
        lambda r, s: f"what's the difference between precision and recall? use {s['tp']} TP, {s['fp']} FP, {s['fn']} FN, {s['tn']} TN",
        lambda r, s: f"F1 score calculator: {s['tp']} / {s['fp']} / {s['fn']} / {s['tn']} (tp fp fn tn)",
    ],
    "ru": [
        lambda r, s: f"точность, полнота и F1 для TP {s['tp']}, FP {s['fp']}, FN {s['fn']}, TN {s['tn']}",
        lambda r, s: f"у классификатора {s['tp']} истинно положительных, {s['fp']} ложно положительных, {s['fn']} ложно отрицательных и {s['tn']} истинно отрицательных",
        lambda r, s: f"матрица ошибок tp={s['tp']} fp={s['fp']} fn={s['fn']} tn={s['tn']}, посчитай метрики",
        lambda r, s: f"в чем разница precision и recall? возьми {s['tp']} TP, {s['fp']} FP, {s['fn']} FN, {s['tn']} TN",
    ],
}


def metrics_specificity(rng, s, lang):
    if s["spec"]:
        return None
    t = copy.deepcopy(s)
    t["spec"] = True
    return ("add specificity" if lang == "en" else "добавь специфичность"), t


# --- token cost ---------------------------------------------------------


def cost_sample(rng):
    priced = rng.random() < 0.7
    return {"inp": rng.choice([100000, 500000, 1000000, 2000000, 10000000]),
            "out": rng.choice([20000, 100000, 200000, 500000, 1000000]),
            "pin": rng.choice([0.15, 0.5, 1, 2.5, 3, 5]) if priced else 1,
            "pout": rng.choice([0.6, 2, 4, 10, 15]) if priced else 4, "priced": priced, "days": None}


def cost_render(s):
    lines = [
        header(s, "cost", "Token cost", "coin", "yellow"),
        f'number input_tokens "Input tokens" = {s["inp"]}',
        f'number output_tokens "Output tokens" = {s["out"]}',
        f'number input_price "Input price per million" = {num(s["pin"])} unit=USD',
        f'number output_price "Output price per million" = {num(s["pout"])} unit=USD',
    ]
    if s["days"] is not None:
        lines.append(f'number days "Days" = {s["days"]}')
    lines += [
        "let input_cost = input_tokens * input_price / 1e6",
        "let output_cost = output_tokens * output_price / 1e6",
        'stat total "Total cost" = input_cost + output_cost unit=USD format=0.00',
        'bar split "Cost split, USD" = [input_cost, output_cost] labels=["Input", "Output"] format=0.00',
    ]
    if s["days"] is not None:
        lines.append('stat over_period "Cost over the period" = total * days unit=USD format=0.00')
    lines.append(
        'note "Default prices are placeholders. Enter the rates of your model."'
        if not s["priced"]
        else 'note "Prices as entered. Check your provider for current rates."'
    )
    return lines


def _prices(r, s, lang):
    if not s["priced"]:
        return ""
    if lang == "en":
        return f" at ${num(s['pin'])} per million input and ${num(s['pout'])} per million output"
    return f", цена ${num(s['pin'])} за миллион входных и ${num(s['pout'])} за миллион выходных"


COST_Q = {
    "en": [
        lambda r, s: f"how much will {millions(r, s['inp'], 'en')} input tokens and {millions(r, s['out'], 'en')} output tokens cost{_prices(r, s, 'en')}",
        lambda r, s: f"API cost calculator: {millions(r, s['inp'], 'en')} in, {millions(r, s['out'], 'en')} out{_prices(r, s, 'en')}",
        lambda r, s: f"token bill for {millions(r, s['inp'], 'en')} prompt tokens plus {millions(r, s['out'], 'en')} completion tokens{_prices(r, s, 'en')}",
        lambda r, s: f"estimate LLM spend, input {millions(r, s['inp'], 'en')}, output {millions(r, s['out'], 'en')}{_prices(r, s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"сколько стоят {millions(r, s['inp'], 'ru')} входных и {millions(r, s['out'], 'ru')} выходных токенов{_prices(r, s, 'ru')}",
        lambda r, s: f"калькулятор стоимости API: {millions(r, s['inp'], 'ru')} на вход, {millions(r, s['out'], 'ru')} на выход{_prices(r, s, 'ru')}",
        lambda r, s: f"оцени расходы на LLM, вход {millions(r, s['inp'], 'ru')}, выход {millions(r, s['out'], 'ru')}{_prices(r, s, 'ru')}",
    ],
}


def cost_days(rng, s, lang):
    if s["days"] is not None:
        return None
    t = copy.deepcopy(s)
    t["days"] = rng.choice([7, 30, 365])
    return (f"what about over {t['days']} days" if lang == "en" else f"а за {t['days']} дней?"), t


# --- concept: sigmoid ---------------------------------------------------


def sigmoid_sample(rng):
    return {"w": rng.choice([0.5, 1, 1, 2, 3]), "b": rng.choice([0, 0, -2, 1, 2]), "at2": False}


def sigmoid_render(s):
    lines = [
        header(s, "sigmoid", "Sigmoid", "wave", "blue"),
        f'slider w "Weight" -5..5 step=0.1 = {num(s["w"])}',
        f'slider b "Bias" -5..5 step=0.1 = {num(s["b"])}',
        'line curve "Output" x=-6..6 y=1 / (1 + exp(-(w * x + b)))',
        'stat at_zero "Output at x = 0" = 1 / (1 + exp(-b)) format=0.00',
    ]
    if s["at2"]:
        lines.append('stat at_two "Output at x = 2" = 1 / (1 + exp(-(w * 2 + b))) format=0.00')
    lines.append('note "The weight sets how steep the curve is. The bias shifts it."')
    return lines


def _wb(s, lang):
    if s["w"] == 1 and s["b"] == 0:
        return ""
    return f", weight {num(s['w'])}, bias {num(s['b'])}" if lang == "en" else f", вес {num(s['w'])}, смещение {num(s['b'])}"


SIGMOID_Q = {
    "en": [
        lambda r, s: f"what is a sigmoid{_wb(s, 'en')}",
        lambda r, s: f"sigmoid activation playground{_wb(s, 'en')}",
        lambda r, s: f"how do weight and bias change a logistic curve{_wb(s, 'en')}",
        lambda r, s: f"explain the logistic function like i'm new to ML{_wb(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"что такое сигмоида{_wb(s, 'ru')}",
        lambda r, s: f"как вес и смещение меняют логистическую кривую{_wb(s, 'ru')}",
        lambda r, s: f"объясни сигмоиду новичку{_wb(s, 'ru')}",
    ],
}


def sigmoid_at2(rng, s, lang):
    if s["at2"]:
        return None
    t = copy.deepcopy(s)
    t["at2"] = True
    return ("show the value at x = 2 too" if lang == "en" else "покажи значение при x = 2"), t


# --- concept: gradient descent ------------------------------------------


def descent_sample(rng):
    return {"lr": rng.choice([0.01, 0.05, 0.1, 0.3, 0.5, 0.9, 1.05]), "start": rng.choice([8, 5, -6, 10])}


def descent_render(s):
    return [
        header(s, "descent", "Gradient descent on a parabola", "chart", "green"),
        f'slider lr "Learning rate" 0.01..1.2 step=0.01 = {num(s["lr"])}',
        f'slider start "Starting point" -10..10 step=0.5 = {num(s["start"])}',
        'line loss "Loss by step" x=0..30 y=start^2 * abs(1 - 2 * lr)^(2 * x)',
        'stat after "Loss after 30 steps" = start^2 * abs(1 - 2 * lr)^60 format=0.000',
        'note "The loss is x squared. Above a learning rate of 1 each step overshoots and the loss grows."',
    ]


def _lr(s, lang):
    return f" with learning rate {num(s['lr'])}" if lang == "en" else f" с learning rate {num(s['lr'])}"


DESCENT_Q = {
    "en": [
        lambda r, s: f"why does training diverge when the learning rate is too high{_lr(s, 'en')}",
        lambda r, s: f"show gradient descent on a simple loss{_lr(s, 'en')}",
        lambda r, s: f"learning rate too big vs too small, interactive{_lr(s, 'en')}",
        lambda r, s: f"what does the learning rate actually do{_lr(s, 'en')}",
    ],
    "ru": [
        lambda r, s: f"почему обучение расходится при большом learning rate{_lr(s, 'ru')}",
        lambda r, s: f"покажи градиентный спуск на простой функции потерь{_lr(s, 'ru')}",
        lambda r, s: f"что на самом деле делает шаг обучения{_lr(s, 'ru')}",
    ],
}


# --- concept: perplexity ------------------------------------------------


def perplexity_sample(rng):
    return {"loss": rng.choice([0.5, 1, 1.5, 2, 2.3, 3, 4]), "bits": False}


def perplexity_render(s):
    lines = [
        header(s, "perplexity", "Perplexity from loss", "chart", "purple"),
        f'slider loss "Cross-entropy loss" 0..6 step=0.05 = {num(s["loss"])}',
        'stat ppl "Perplexity" = exp(loss) format=0.0',
    ]
    if s["bits"]:
        lines.append('stat bits "Bits per token" = loss / log(2) format=0.00')
    lines += [
        'line curve "Perplexity by loss" x=0..6 y=exp(x)',
        'note "Perplexity is exp of the average loss in nats. Lower is better."',
    ]
    return lines


PERPLEXITY_Q = {
    "en": [
        lambda r, s: f"convert loss {num(s['loss'])} to perplexity",
        lambda r, s: f"what is perplexity? my eval loss is {num(s['loss'])}",
        lambda r, s: f"relationship between cross entropy and perplexity, loss {num(s['loss'])}",
        lambda r, s: f"is a validation loss of {num(s['loss'])} good? show perplexity",
    ],
    "ru": [
        lambda r, s: f"переведи лосс {num(s['loss'])} в перплексию",
        lambda r, s: f"что такое перплексия? у меня лосс {num(s['loss'])}",
        lambda r, s: f"связь кросс-энтропии и перплексии, лосс {num(s['loss'])}",
    ],
}


def perplexity_bits(rng, s, lang):
    if s["bits"]:
        return None
    t = copy.deepcopy(s)
    t["bits"] = True
    return ("add bits per token" if lang == "en" else "добавь биты на токен"), t


# --- concept: accuracy in plain words -----------------------------------


def accuracy_sample(rng):
    total = rng.choice([50, 100, 200, 500, 1000])
    return {"correct": int(total * rng.choice([0.6, 0.72, 0.85, 0.9, 0.95, 0.99])), "total": total}


def accuracy_render(s):
    return [
        header(s, "accuracy", "Accuracy, out of 100", "target", "pink"),
        f'number correct "Correct answers" = {s["correct"]}',
        f'number total "Total answers" = {s["total"]}',
        'stat acc "Accuracy" = correct / total * 100 unit="%" format=0.0',
        'stat right "Right out of every 100" = round(correct / total * 100) format=0',
        'stat wrong "Wrong out of every 100" = 100 - round(correct / total * 100) format=0',
    ]


ACCURACY_Q = {
    "en": [
        lambda r, s: f"my model got {s['correct']} out of {s['total']} right, explain it simply",
        lambda r, s: f"what does accuracy mean if {s['correct']} of {s['total']} answers are correct",
        lambda r, s: f"eval result: {s['correct']}/{s['total']} correct. what does that mean in plain words",
        lambda r, s: f"accuracy for {s['correct']} correct predictions out of {s['total']}",
    ],
    "ru": [
        lambda r, s: f"моя модель ответила верно {s['correct']} из {s['total']}, объясни просто",
        lambda r, s: f"что значит точность, если {s['correct']} из {s['total']} ответов правильные",
        lambda r, s: f"результат эвала: {s['correct']}/{s['total']}. что это значит простыми словами",
    ],
}


# --- concept: parameter count -------------------------------------------


def params_sample(rng):
    named = rng.random() < 0.5
    model = rng.choice(list(MODELS)) if named else None
    if model:
        m = MODELS[model]
        return {"model": model, "layers": m["layers"], "d": m["hidden"], "vocab": m["vocab"], "title": f"Parameters, {model}"}
    return {"model": None, "layers": rng.choice([12, 24, 32, 48]), "d": rng.choice([768, 1024, 2048, 4096]),
            "vocab": rng.choice([32000, 50257, 128256])}


def params_render(s):
    return [
        header(s, "params", "Transformer parameter count", "layers", "blue"),
        f'slider layers "Layers" 1..128 step=1 = {s["layers"]}',
        f'number d_model "Hidden size" = {s["d"]}',
        f'number vocab "Vocabulary size" = {s["vocab"]}',
        'stat total "Parameters" = (12 * layers * d_model^2 + vocab * d_model) / 1e9 unit=B format=0.00',
        'note "Approximate: 12 times layers times hidden size squared, plus embeddings. Ignores biases and norms."',
    ]


def _parch(r, s, lang):
    if s["model"]:
        return r.choice(MODEL_ALIASES[s["model"]])
    if lang == "en":
        return f"a transformer with {s['layers']} layers, d_model {s['d']}, vocab {s['vocab']}"
    return f"трансформера с {s['layers']} слоями, d_model {s['d']}, словарь {s['vocab']}"


PARAMS_Q = {
    "en": [
        lambda r, s: f"estimate the parameter count of {_parch(r, s, 'en')}",
        lambda r, s: f"where do the parameters of {_parch(r, s, 'en')} come from",
        lambda r, s: f"how many params does {_parch(r, s, 'en')} have, roughly",
    ],
    "ru": [
        lambda r, s: f"оцени число параметров {_parch(r, s, 'ru')}",
        lambda r, s: f"откуда берутся параметры у {_parch(r, s, 'ru')}",
    ],
}


# --- concept: full fine-tuning memory ----------------------------------


def trainmem_sample(rng):
    return {"params": rng.choice([0.5, 1, 1.5, 3, 7, 8, 13, 70])}


def trainmem_render(s):
    hi = max(70, nice_ceil(s["params"] * 1.5))
    return [
        header(s, "trainmem", "Full fine-tuning memory", "memory", "blue"),
        f'slider params "Parameters" 0.1..{num(hi)} step=0.1 = {num(s["params"])} unit=B',
        'stat weights "Weights, bf16" = params * 2 unit=GB format=0.0',
        'stat grads "Gradients, bf16" = params * 2 unit=GB format=0.0',
        'stat optim "Adam state and fp32 copy" = params * 12 unit=GB format=0.0',
        'stat total "Total before activations" = params * 16 unit=GB format=0.0',
        'note "Mixed precision with Adam: about 16 bytes per parameter, plus activations. Approximate."',
    ]


TRAINMEM_Q = {
    "en": [
        lambda r, s: f"how much GPU memory to fully fine-tune a {billions(r, s['params'], 'en')} model with Adam",
        lambda r, s: f"why does full fine-tuning of {billions(r, s['params'], 'en')} need so much memory",
        lambda r, s: f"memory breakdown for training a {billions(r, s['params'], 'en')} model, weights gradients optimizer",
    ],
    "ru": [
        lambda r, s: f"сколько видеопамяти нужно на полный файнтюн модели {billions(r, s['params'], 'ru')} с Adam",
        lambda r, s: f"почему полное дообучение {billions(r, s['params'], 'ru')} требует столько памяти",
    ],
}


# --- concept: generation time ------------------------------------------


def gentime_sample(rng):
    return {"tokens": rng.choice([100, 250, 500, 1000, 2000, 4000]), "tps": rng.choice([10, 20, 40, 60, 100, 150]),
            "ttft": rng.choice([0.1, 0.2, 0.3, 0.5, 1])}


def gentime_render(s):
    return [
        header(s, "gentime", "Generation time", "clock", "graphite"),
        f'number tokens "Tokens to generate" = {s["tokens"]}',
        f'number tps "Tokens per second" = {s["tps"]}',
        f'number ttft "Time to first token" = {num(s["ttft"])} unit=s',
        'stat time "Total time" = ttft + tokens / tps unit=s format=0.0',
    ]


GENTIME_Q = {
    "en": [
        lambda r, s: f"how long to generate {s['tokens']} tokens at {s['tps']} tokens per second with {num(s['ttft'])}s to first token",
        lambda r, s: f"response time for {s['tokens']} output tokens, {s['tps']} tok/s, TTFT {num(s['ttft'])} s",
        lambda r, s: f"latency estimate: {s['tps']} tokens/sec, {s['tokens']} tokens, first token after {num(s['ttft'])}s",
    ],
    "ru": [
        lambda r, s: f"сколько времени генерировать {s['tokens']} токенов при {s['tps']} токенах в секунду и {num(s['ttft'])} с до первого токена",
        lambda r, s: f"оценка задержки: {s['tps']} ток/с, {s['tokens']} токенов, первый токен через {num(s['ttft'])} с",
    ],
}


def rename(rng, s, lang, title_of):
    t = copy.deepcopy(s)
    titles = {
        "weights": ["Will it fit?", "Weights in memory"], "kvcache": ["Context memory", "Cache budget"],
        "lora": ["Adapter size", "LoRA size"], "training": ["Fine-tune plan", "Run length"],
        "schedule": ["Learning rate plan", "LR curve"], "softmax": ["Temperature", "Sampling heat"],
        "metrics": ["Classifier scores", "Eval metrics"], "cost": ["API bill", "Token budget"],
        "sigmoid": ["Logistic curve", "Squashing function"], "descent": ["Learning rate lab", "Step size"],
        "perplexity": ["Loss to perplexity", "Perplexity"], "accuracy": ["Eval in plain words", "Score"],
        "params": ["Model size", "Where parameters live"], "trainmem": ["Training memory", "Fine-tune budget"],
        "gentime": ["Latency", "Answer time"],
    }
    t["title"] = rng.choice(titles[title_of])
    return (f'rename it to "{t["title"]}"' if lang == "en" else f'переименуй в "{t["title"]}"'), t


def recolor(rng, s, lang, current):
    t = copy.deepcopy(s)
    t["tint"] = rng.choice([c for c in TINTS if c != current])
    names = {"graphite": "graphite", "green": "green", "orange": "orange", "purple": "purple",
             "pink": "pink", "blue": "blue", "yellow": "yellow"}
    ru = {"graphite": "графитовый", "green": "зеленый", "orange": "оранжевый", "purple": "фиолетовый",
          "pink": "розовый", "blue": "синий", "yellow": "желтый"}
    return (f"make it {names[t['tint']]}" if lang == "en" else f"сделай {ru[t['tint']]}"), t


FAMILIES = [
    Family("weights", weights_sample, weights_render, WEIGHTS_Q, [weights_add_fp8, weights_gpu, weights_no_bar, weights_default]),
    Family("kvcache", kv_sample, kv_render, KV_Q, [kv_int4, kv_seq]),
    Family("lora", lora_sample, lora_render, LORA_Q, [lora_rank]),
    Family("training", training_sample, training_render, TRAINING_Q, [training_price]),
    Family("schedule", schedule_sample, schedule_render, SCHEDULE_Q, [schedule_share]),
    Family("softmax", softmax_sample, softmax_render, SOFTMAX_Q, [softmax_entropy]),
    Family("metrics", metrics_sample, metrics_render, METRICS_Q, [metrics_specificity]),
    Family("cost", cost_sample, cost_render, COST_Q, [cost_days]),
    Family("sigmoid", sigmoid_sample, sigmoid_render, SIGMOID_Q, [sigmoid_at2]),
    Family("descent", descent_sample, descent_render, DESCENT_Q),
    Family("perplexity", perplexity_sample, perplexity_render, PERPLEXITY_Q, [perplexity_bits]),
    Family("accuracy", accuracy_sample, accuracy_render, ACCURACY_Q),
    Family("params", params_sample, params_render, PARAMS_Q),
    Family("trainmem", trainmem_sample, trainmem_render, TRAINMEM_Q),
    Family("gentime", gentime_sample, gentime_render, GENTIME_Q),
]
DEFAULT_TINT = {"weights": "blue", "kvcache": "green", "lora": "purple", "training": "graphite", "schedule": "graphite",
                "softmax": "orange", "metrics": "pink", "cost": "yellow", "sigmoid": "blue", "descent": "green",
                "perplexity": "purple", "accuracy": "pink", "params": "blue", "trainmem": "blue", "gentime": "graphite"}


# ---------------------------------------------------------------- patches as diffs


def node_id(line: str) -> str | None:
    words = line.split()
    if words[0] == "note":
        return None
    return words[1]


def diff(before: list[str], after: list[str]) -> list[str]:
    old = {node_id(l): l for l in before if node_id(l)}
    new = {node_id(l): l for l in after if node_id(l)}
    notes_before = [l for l in before if not node_id(l)]
    notes_after = [l for l in after if not node_id(l)]
    if notes_before != notes_after:
        raise ValueError("Notes cannot be patched")
    ops = []
    for i, l in new.items():
        if i in old and old[i] != l:
            if i == next(iter(new)) and old[i].split('"')[0] == l.split('"')[0] and old[i].split('"')[1] == l.split('"')[1]:
                ops.append(f"~ {i} {' '.join(w for w in l.split() if w.startswith('tint='))}")
            else:
                ops.append(f"= {l}")
    ops += [f"- {i}" for i in old if i not in new]
    ops += [f"+ {l}" for i, l in new.items() if i not in old]
    return ops


# ---------------------------------------------------------------- prompt format


def build_prompt(query: str) -> str:
    return query


def patch_prompt(spec: str, change: str) -> str:
    return f"{spec.rstrip()}\n---\n{change}"


# ---------------------------------------------------------------- generation


def make_build(rng: random.Random, fam: Family, lang: str, split: str) -> dict:
    s = fam.sample(rng)
    templates = fam.queries[lang]
    pool = templates[-1:] if split == "test" else templates[:-1]
    query = finish(rng, rng.choice(pool)(rng, s), lang)
    spec = "\n".join(fam.render(s)) + "\n"
    return {"task": "build", "family": fam.name, "lang": lang, "input": build_prompt(query), "output": spec}


def set_input(rng: random.Random, lines: list[str], lang: str) -> tuple[str, list[str]] | None:
    sliders = [i for i, l in enumerate(lines) if l.startswith("slider ")]
    if not sliders:
        return None
    at = rng.choice(sliders)
    head, label, tail = lines[at].split('"', 2)
    words = tail.split()
    low, high = (float(v) for v in words[0].split(".."))
    step = float(next(w for w in words if w.startswith("step="))[5:])
    current = float(words[words.index("=") + 1])
    grid = int(round((high - low) / step))
    value = low + rng.randint(0, grid) * step
    value = round(value, 6)
    if value == current:
        return None
    words[words.index("=") + 1] = num(value)
    after = list(lines)
    after[at] = f'{head}"{label}" {" ".join(words)}'
    unit = next((w[5:].strip('"') for w in words if w.startswith("unit=")), "")
    shown = num(value) + (unit if unit in ("B", "%") else "")
    name = label.lower()
    if lang == "en":
        text = rng.choice([f"set {name} to {shown}", f"move {name} to {shown}", f"{name} {shown}"])
    else:
        text = rng.choice([f"поставь {name} {shown}", f"{name} = {shown}"])
    return text, after


def make_patch(rng: random.Random, fam: Family, lang: str, split: str) -> dict | None:
    s = fam.sample(rng)
    before = fam.render(s)
    specific = [lambda r, st, lg, c=c: _rendered(fam, c(r, st, lg)) for c in fam.changes]
    rng.shuffle(specific)
    generic = [
        lambda r, st, lg: _rendered(fam, rename(r, st, lg, fam.name)),
        lambda r, st, lg: _rendered(fam, recolor(r, st, lg, st.get("tint", DEFAULT_TINT[fam.name]))),
        lambda r, st, lg: set_input(r, before, lg),
    ]
    generic = rng.choices(generic, [1, 1, 3], k=3)
    options = generic + specific if rng.random() < 0.4 or not specific else specific + generic
    for change in options:
        result = change(rng, s, lang)
        if result is None:
            continue
        text, after = result
        ops = diff(before, after)
        if not ops:
            continue
        spec = "\n".join(before) + "\n"
        return {"task": "patch", "family": fam.name, "lang": lang,
                "input": patch_prompt(spec, finish(rng, text, lang)), "output": "\n".join(ops) + "\n"}
    return None


def _rendered(fam: Family, result: tuple[str, dict] | None) -> tuple[str, list[str]] | None:
    if result is None:
        return None
    text, state = result
    return text, fam.render(state)


def generate(seed: int = SEED) -> dict[str, list[dict]]:
    rng = random.Random(seed)
    lang_of = lambda: rng.choices(["en", "ru"], [0.6, 0.4])[0]
    splits: dict[str, list[dict]] = {"train": [], "val": [], "test": []}
    seen: set[str] = set()

    def add(split: str, row: dict | None):
        if row and row["input"] not in seen:
            seen.add(row["input"])
            splits[split].append(row)

    while len(splits["train"]) < N_BUILD + N_PATCH:
        fam = rng.choice(FAMILIES)
        if rng.random() < N_PATCH / (N_BUILD + N_PATCH):
            add("train", make_patch(rng, fam, lang_of(), "train"))
        else:
            add("train", make_build(rng, fam, lang_of(), "train"))
    rng.shuffle(splits["train"])
    cut = len(splits["train"]) // 20
    splits["val"], splits["train"] = splits["train"][:cut], splits["train"][cut:]
    while len(splits["test"]) < N_TEST:
        fam = rng.choice(FAMILIES)
        add("test", make_build(rng, fam, lang_of(), "test") if rng.random() < 0.75 else make_patch(rng, fam, lang_of(), "train"))
    return splits


def main(out_dir: str = "research/data/orbit_v1") -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    splits = generate()
    for name, rows in splits.items():
        with open(out / f"{name}.jsonl", "w", encoding="utf8") as f:
            for row in rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
    counts = {name: len(rows) for name, rows in splits.items()}
    print(json.dumps(counts))


if __name__ == "__main__":
    main(*sys.argv[1:])
