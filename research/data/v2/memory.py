"""GPU memory: weights, fine-tuning, sharding, activations, KV cache, adapters, concurrency."""

from core import (Family, bar, billions, copy_state, header, let, line, note, num, number, pick, register, select,
                  slider, stat, strings)

# Public architecture facts only.
MODELS = {
    "Llama 3 8B": dict(params=8, layers=32, hidden=4096, heads=32, kv_heads=8, head_dim=128),
    "Llama 3 70B": dict(params=70, layers=80, hidden=8192, heads=64, kv_heads=8, head_dim=128),
    "Llama 2 7B": dict(params=7, layers=32, hidden=4096, heads=32, kv_heads=32, head_dim=128),
    "Mistral 7B": dict(params=7, layers=32, hidden=4096, heads=32, kv_heads=8, head_dim=128),
    "Qwen2.5 7B": dict(params=7, layers=28, hidden=3584, heads=28, kv_heads=4, head_dim=128),
}
ALIASES = {
    "Llama 3 8B": ["Llama 3 8B", "llama-3-8b", "Llama3 8B", "llama 3 8b"],
    "Llama 3 70B": ["Llama 3 70B", "llama-3-70b", "Llama3 70B"],
    "Llama 2 7B": ["Llama 2 7B", "llama-2-7b", "Llama2 7B"],
    "Mistral 7B": ["Mistral 7B", "mistral-7b", "mistral 7b"],
    "Qwen2.5 7B": ["Qwen2.5 7B", "qwen2.5-7b", "Qwen 2.5 7B"],
}
GPUS = {"T4": 16, "L4": 24, "A10G": 24, "RTX 3090": 24, "RTX 4090": 24, "A100 40GB": 40, "A100 80GB": 80, "H100": 80}
BITS = {"fp32": 32, "bf16": 16, "fp16": 16, "fp8": 8, "int8": 8, "int4": 4}


def gpu_text(r, name):
    return pick(r, name, f"an {name}" if name[0] in "AEIOH" else f"a {name}", f"one {name}")


def gpu_chain(names):
    expr = num(GPUS[names[-1]])
    for n in reversed(names[:-1]):
        expr = f'if(gpu == "{n}", {GPUS[n]}, {expr})'
    return expr


# --- weights ---------------------------------------------------------------------


def weights_sample(r):
    named = r.random() < 0.35
    model = r.choice(list(MODELS)) if named else None
    params = MODELS[model]["params"] if model else r.choice([0.5, 1, 1.5, 3, 7, 8, 13, 14, 32, 34, 70, 72, 405])
    options = ["fp32", "bf16", "fp8", "int8", "int4"] if r.random() < 0.5 else ["fp32", "bf16", "int8", "int4"]
    precision = r.choice(options)
    gpu = r.choice([None, None, "T4", "L4", "RTX 4090", "A100 40GB", "A100 80GB", "H100"])
    return {"model": model, "params": params, "options": options, "precision": precision, "gpu": gpu}


def weights_render(s):
    opts = s["options"]
    bits = num(BITS[opts[-1]])
    for o in reversed(opts[:-1]):
        bits = f'if(precision == "{o}", {BITS[o]}, {bits})'
    lines = [
        header(s, "weights", f"Weights, {s['model']}" if s["model"] else "Model weight memory", "memory", "blue"),
        slider("params", "Parameters", 0.1, 80, 0.1, s["params"], "B"),
        select("precision", "Precision", opts, s["precision"]),
    ]
    gpus = ["T4", "L4", "RTX 4090", "A100 40GB", "A100 80GB", "H100"]
    if s["gpu"]:
        lines.append(select("gpu", "GPU", [f'"{g}"' if " " in g else g for g in gpus], f'"{s["gpu"]}"' if " " in s["gpu"] else s["gpu"]))
    lines.append(let("bits", bits))
    lines.append(stat("memory", "Weight memory", "params * bits / 8", "GB", "0.0"))
    if s["gpu"]:
        lines.append(let("vram", gpu_chain(gpus)))
        lines.append(stat("free", "Left for activations and cache", "vram - params * bits / 8", "GB", "0.0"))
    labels = strings(*opts)
    sizes = ", ".join(str(BITS[o]) for o in opts)
    lines.append(bar("by_precision", "Memory by precision, GB", f"params * [{sizes}] / 8", labels, None, "0.0"))
    lines.append(note("Weights only. Activations, KV cache and framework overhead come on top. Approximate."))
    return lines


def _wmodel(r, s):
    return r.choice(ALIASES[s["model"]]) if s["model"] else f"a {billions(r, s['params'])} model"


def _wgpu(r, s):
    return f", will it fit on {gpu_text(r, s['gpu'])}" if s["gpu"] else ""


WEIGHTS_Q = [
    lambda r, s: f"how much VRAM do the weights of {_wmodel(r, s)} need in {s['precision']}{_wgpu(r, s)}",
    lambda r, s: f"{_wmodel(r, s)} in {s['precision']}, how many GB{_wgpu(r, s)}",
    lambda r, s: f"memory to load {_wmodel(r, s)} at {s['precision']} precision{_wgpu(r, s)}",
    lambda r, s: f"what does quantizing {_wmodel(r, s)} to {s['precision']} save{_wgpu(r, s)}",
    lambda r, s: f"model size calculator: {_wmodel(r, s)}, dtype {s['precision']}{_wgpu(r, s)}",
]


def weights_gpu(r, s):
    if s["gpu"]:
        return None
    t = copy_state(s)
    t["gpu"] = r.choice(["L4", "RTX 4090", "A100 80GB", "H100"])
    return pick(r, f"will it fit on {gpu_text(r, t['gpu'])}?", f"add a GPU picker, start with {t['gpu']}"), t


def weights_fp8(r, s):
    if "fp8" in s["options"]:
        return None
    t = copy_state(s)
    t["options"] = ["fp32", "bf16", "fp8", "int8", "int4"]
    return pick(r, "add fp8", "include fp8 as an option"), t


register(Family("weights", "memory", weights_sample, weights_render, WEIGHTS_Q, [weights_gpu, weights_fp8], 1.3,
                [("memory", "params")]))


# --- full fine-tuning memory ------------------------------------------------------

OPT_BYTES = {"adamw": 12, "adamw_8bit": 6, "sgd": 8}


def ft_sample(r):
    return {"params": r.choice([0.5, 1, 1.5, 3, 7, 8, 13]), "optimizer": r.choice(["adamw", "adamw", "adamw_8bit", "sgd"]),
            "gpus": r.choice([1, 1, 2, 4, 8])}


def ft_render(s):
    return [
        header(s, "finetune_mem", "Full fine-tuning memory", "memory", "blue"),
        slider("params", "Parameters", 0.1, 80, 0.1, s["params"], "B"),
        select("optimizer", "Optimizer", ["adamw", "adamw_8bit", "sgd"], s["optimizer"]),
        let("opt_bytes", 'if(optimizer == "adamw", 12, if(optimizer == "adamw_8bit", 6, 8))'),
        stat("total", "Before activations", "params * (2 + 2 + opt_bytes)", "GB", "0.0"),
        stat("per_param", "Bytes per parameter", "2 + 2 + opt_bytes", "B", "0"),
        bar("parts", "Memory by part, GB", "[params * 2, params * 2, params * opt_bytes]",
            strings("Weights", "Gradients", "Optimizer"), None, "0.0"),
        line("by_size", "Memory by model size, GB", 0.1, 80, "x * (2 + 2 + opt_bytes)"),
        note("bf16 weights and gradients plus an fp32 master copy in the optimizer state. Activations not included."),
    ]


FT_Q = [
    lambda r, s: f"how much GPU memory to fully fine-tune a {billions(r, s['params'])} model with {s['optimizer']}",
    lambda r, s: f"full finetune {billions(r, s['params'])}, optimizer {s['optimizer']}: memory breakdown",
    lambda r, s: f"why does training a {billions(r, s['params'])} model need way more memory than inference? ({s['optimizer']})",
    lambda r, s: f"optim: {s['optimizer']}\nmodel: {billions(r, s['params'])} params\nbf16 mixed precision\nhow much vram before activations?",
    lambda r, s: f"bytes per parameter for full training with {s['optimizer']}, {billions(r, s['params'])} model",
]

register(Family("finetune_mem", "memory", ft_sample, ft_render, FT_Q, [], 1.0, [("total", "params")]))


# --- ZeRO sharding -------------------------------------------------------------------


def zero_sample(r):
    return {"params": r.choice([1, 3, 7, 8, 13, 34, 70]), "gpus": r.choice([2, 4, 8, 8, 16, 64]), "stage": r.choice([1, 2, 3, 3])}


def zero_render(s):
    return [
        header(s, "zero", "ZeRO memory per GPU", "layers", "purple", "l"),
        slider("params", "Parameters", 0.1, 200, 0.1, s["params"], "B"),
        slider("gpus", "GPUs", 1, 256, 1, s["gpus"]),
        select("stage", "ZeRO stage", [0, 1, 2, 3], s["stage"]),
        let("per_gpu", "if(stage == 0, 16 * params, if(stage == 1, 4 * params + 12 * params / gpus, "
                       "if(stage == 2, 2 * params + 14 * params / gpus, 16 * params / gpus)))"),
        stat("memory", "Model state per GPU", "per_gpu", "GB", "0.0"),
        stat("saved", "Saved vs no sharding", "(1 - per_gpu / (16 * params)) * 100", "%", "0"),
        bar("stages", "Per GPU by stage, GB",
            "[16 * params, 4 * params + 12 * params / gpus, 2 * params + 14 * params / gpus, 16 * params / gpus]",
            strings("Stage 0", "Stage 1", "Stage 2", "Stage 3"), None, "0.0"),
        line("by_gpus", "Per GPU by number of GPUs, GB", 1, 256,
             "if(stage == 0, 16 * params, if(stage == 1, 4 * params + 12 * params / x, "
             "if(stage == 2, 2 * params + 14 * params / x, 16 * params / x)))"),
        note("Mixed-precision Adam, 16 bytes per parameter. Stage 1 shards optimizer state, 2 adds gradients, 3 adds weights."),
    ]


ZERO_Q = [
    lambda r, s: f"deepspeed zero stage {s['stage']} with {s['gpus']} gpus for a {billions(r, s['params'])} model, memory per gpu?",
    lambda r, s: f"zero_optimization:\n  stage: {s['stage']}\n{s['gpus']} GPUs, model {billions(r, s['params'])}\nper-device memory?",
    lambda r, s: f"compare zero 1/2/3 for {billions(r, s['params'])} params on {s['gpus']} GPUs (currently stage {s['stage']})",
    lambda r, s: f"how much does fsdp full sharding save on {s['gpus']} gpus, {billions(r, s['params'])} model, zero-{s['stage']}",
    lambda r, s: f"model states per GPU, ZeRO-{s['stage']}, N={s['gpus']}, {billions(r, s['params'])}",
]

register(Family("zero", "memory", zero_sample, zero_render, ZERO_Q, [], 0.9, [("memory", "params")]))


# --- activation memory ----------------------------------------------------------------


def act_sample(r):
    named = r.random() < 0.5
    model = r.choice(list(MODELS)) if named else None
    arch = MODELS[model] if model else dict(layers=r.choice([12, 24, 32]), hidden=r.choice([768, 1024, 2048, 4096]),
                                             heads=r.choice([12, 16, 32]))
    return {"model": model, "layers": arch["layers"], "hidden": arch["hidden"], "heads": arch["heads"],
            "seq": r.choice([512, 1024, 2048, 4096, 8192]), "batch": r.choice([1, 2, 4, 8, 16]),
            "recompute": r.choice(["none", "none", "full"])}


def act_render(s):
    return [
        header(s, "activations", f"Activation memory, {s['model']}" if s["model"] else "Activation memory", "memory", "orange", "l"),
        slider("seq", "Sequence length", 128, 32768, 128, s["seq"]),
        slider("batch", "Micro batch", 1, 64, 1, s["batch"]),
        number("hidden", "Hidden size", s["hidden"]),
        number("heads", "Attention heads", s["heads"]),
        slider("layers", "Layers", 1, 128, 1, s["layers"]),
        select("recompute", "Recomputation", ["none", "full"], s["recompute"]),
        let("per_layer", 'if(recompute == "none", seq * batch * hidden * (34 + 5 * heads * seq / hidden), 2 * seq * batch * hidden)'),
        stat("total", "Activations", "per_layer * layers / 1024^3", "GiB", "0.0"),
        stat("layer", "Per layer", "per_layer / 1024^2", "MiB", "0"),
        bar("compare", "With and without recomputation, GiB",
            "[seq * batch * hidden * (34 + 5 * heads * seq / hidden), 2 * seq * batch * hidden] * layers / 1024^3",
            strings("Store all", "Recompute"), None, "0.0"),
        line("by_seq", "Activations by sequence length, GiB", 128, 32768,
             'if(recompute == "none", x * batch * hidden * (34 + 5 * heads * x / hidden), 2 * x * batch * hidden) * layers / 1024^3'),
        note("Korthikanti et al. 2022 estimate, 16-bit, no tensor parallelism. Attention without flash attention."),
    ]


def _amodel(r, s):
    if s["model"]:
        return r.choice(ALIASES[s["model"]])
    return f"a {s['layers']} layer model with hidden {s['hidden']} and {s['heads']} heads"


ACT_Q = [
    lambda r, s: f"activation memory for {_amodel(r, s)} at seq {s['seq']} batch {s['batch']}{', with gradient checkpointing' if s['recompute'] == 'full' else ''}",
    lambda r, s: f"why do i OOM at {s['seq']} tokens? {_amodel(r, s)}, micro batch {s['batch']}{', checkpointing on' if s['recompute'] == 'full' else ''}",
    lambda r, s: f"how much does gradient checkpointing save for {_amodel(r, s)}, seq len {s['seq']}, bs {s['batch']}",
    lambda r, s: f"max_seq_length: {s['seq']}\nper_device_train_batch_size: {s['batch']}\ngradient_checkpointing: {'true' if s['recompute'] == 'full' else 'false'}\nmodel: {_amodel(r, s)}\nactivation memory?",
    lambda r, s: f"estimate activations for training {_amodel(r, s)} with {s['seq']} context and batch {s['batch']}",
]

register(Family("activations", "memory", act_sample, act_render, ACT_Q, [], 1.0, [("total", "batch"), ("layer", "seq")]))


# --- KV cache ----------------------------------------------------------------------------


def kv_sample(r):
    named = r.random() < 0.65
    model = r.choice(list(MODELS)) if named else None
    arch = MODELS[model] if model else dict(layers=r.choice([16, 24, 28, 32, 40, 48, 80]),
                                             kv_heads=r.choice([1, 2, 4, 8, 16, 32]), head_dim=r.choice([64, 128]),
                                             heads=32)
    return {"model": model, "layers": arch["layers"], "kv_heads": arch["kv_heads"], "head_dim": arch["head_dim"],
            "heads": arch.get("heads", 32), "seq": r.choice([2048, 4096, 8192, 16384, 32768, 65536, 131072]),
            "batch": r.choice([1, 1, 1, 4, 8, 16, 32]), "dtype": r.choice(["fp16", "fp16", "fp8"]),
            "mha": r.random() < 0.3 and arch["kv_heads"] < arch.get("heads", 32)}


def kv_render(s):
    lines = [
        header(s, "kvcache", f"KV cache, {s['model']}" if s["model"] else "KV cache size", "database", "green", "l"),
        slider("seq", "Context length", 512, 131072, 512, s["seq"]),
        slider("batch", "Concurrent sequences", 1, 64, 1, s["batch"]),
        slider("layers", "Layers", 1, 128, 1, s["layers"]),
        slider("kv_heads", "KV heads", 1, 64, 1, s["kv_heads"]),
        select("head_dim", "Head dimension", [64, 128, 256], s["head_dim"]),
        select("dtype", "Cache precision", ["fp16", "fp8"], s["dtype"]),
    ]
    if s["mha"]:
        lines.append(number("heads", "Query heads", s["heads"]))
    lines += [
        let("bytes", 'if(dtype == "fp16", 2, 1)'),
        stat("total", "KV cache", "2 * layers * kv_heads * head_dim * seq * batch * bytes / 1024^3", "GiB", "0.00"),
        stat("per_token", "Per token", "2 * layers * kv_heads * head_dim * bytes / 1024", "KiB", "0.0"),
    ]
    if s["mha"]:
        lines.append(bar("gqa", "With and without grouped KV heads, GiB",
                         "[2 * layers * kv_heads * head_dim * seq * batch * bytes, 2 * layers * heads * head_dim * seq * batch * bytes] / 1024^3",
                         strings("Grouped", "One per query head"), None, "0.0"))
    lines.append(line("by_seq", "KV cache by context, GiB", 512, 131072,
                      "2 * layers * kv_heads * head_dim * x * batch * bytes / 1024^3"))
    lines.append(note("Keys and values for every layer and token. Ignores paging overhead."))
    return lines


def _kmodel(r, s):
    if s["model"]:
        return r.choice(ALIASES[s["model"]])
    return f"{s['layers']} layers, {s['kv_heads']} kv heads, head dim {s['head_dim']}"


def _ctx(r, s):
    return pick(r, f"{s['seq'] // 1024}k", f"{s['seq'] // 1024}K", str(s["seq"]))


def _kbatch(r, s):
    return f", {s['batch']} concurrent requests" if s["batch"] > 1 else ""


KV_Q = [
    lambda r, s: f"kv cache for {_kmodel(r, s)} at {_ctx(r, s)} context{_kbatch(r, s)}{', fp8 cache' if s['dtype'] == 'fp8' else ''}",
    lambda r, s: f"how much memory does the kv cache take: {_kmodel(r, s)}, {_ctx(r, s)} tokens{_kbatch(r, s)}",
    lambda r, s: f"why does long context use so much memory? {_kmodel(r, s)} with {_ctx(r, s)}{_kbatch(r, s)}",
    lambda r, s: f"{'how much does GQA save' if s['mha'] else 'kv cache size'} for {_kmodel(r, s)}, {_ctx(r, s)}{_kbatch(r, s)}",
    lambda r, s: f"vllm max_model_len={s['seq']} max_num_seqs={s['batch']} for {_kmodel(r, s)}, kv cache gb?",
]


def kv_mha(r, s):
    if s["mha"] or s["kv_heads"] >= s["heads"]:
        return None
    t = copy_state(s)
    t["mha"] = True
    return pick(r, "compare with full multi-head attention", "how much does grouped query attention save here"), t


register(Family("kvcache", "memory", kv_sample, kv_render, KV_Q, [kv_mha], 1.3, [("total", "batch"), ("per_token", "layers")]))


# --- LoRA --------------------------------------------------------------------------------

TARGETS = {2: "q and v", 4: "q, k, v and o", 7: "all linear layers"}


def lora_sample(r):
    model = r.choice(list(MODELS)) if r.random() < 0.6 else None
    hidden = MODELS[model]["hidden"] if model else r.choice([1024, 2048, 3072, 4096])
    layers = MODELS[model]["layers"] if model else r.choice([16, 24, 28, 32])
    return {"model": model, "rank": r.choice([4, 8, 16, 16, 32, 64, 128]), "alpha": r.choice([None, 16, 32, 64]),
            "hidden": hidden, "layers": layers, "targets": r.choice([2, 4, 7]),
            "base": MODELS[model]["params"] if model and r.random() < 0.5 else None}


def lora_render(s):
    lines = [
        header(s, "lora", f"LoRA, {s['model']}" if s["model"] else "LoRA adapter size", "layers", "purple"),
        slider("rank", "Rank", 1, 256, 1, s["rank"]),
        number("hidden", "Hidden size", s["hidden"]),
        slider("targets", "Target matrices per layer", 1, 7, 1, s["targets"]),
        slider("layers", "Layers", 1, 128, 1, s["layers"]),
    ]
    if s["alpha"]:
        lines.append(slider("alpha", "Alpha", 1, 256, 1, s["alpha"]))
    if s["base"]:
        lines.append(number("base", "Base model parameters", s["base"], "B"))
    lines += [
        stat("params", "Trainable parameters", "rank * 2 * hidden * targets * layers / 1e6", "M", "0.00"),
        stat("size", "Adapter file, bf16", "rank * 2 * hidden * targets * layers * 2 / 1e6", "MB", "0.0"),
    ]
    if s["alpha"]:
        lines.append(stat("scale", "Update scale", "alpha / rank", "x", "0.00"))
    if s["base"]:
        lines.append(stat("share", "Share of the base model", "rank * 2 * hidden * targets * layers / (base * 1e9) * 100", "%", "0.000"))
    lines.append(line("by_rank", "Trainable parameters by rank, M", 1, 256, "x * 2 * hidden * targets * layers / 1e6"))
    lines.append(note("Assumes square hidden by hidden target matrices. MLP matrices are larger, so this is a lower bound."))
    return lines


def _lmodel(r, s):
    return r.choice(ALIASES[s["model"]]) if s["model"] else f"a {s['layers']} layer model with hidden {s['hidden']}"


def _alpha(r, s):
    return f", alpha {s['alpha']}" if s["alpha"] else ""


def _alpha_arg(s):
    return f"lora_alpha={s['alpha']}, " if s["alpha"] else ""


def _modules(s):
    names = {2: ["q_proj", "v_proj"], 4: ["q_proj", "k_proj", "v_proj", "o_proj"],
             7: ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]}[s["targets"]]
    return ", ".join(f"'{n}'" for n in names)


LORA_Q = [
    lambda r, s: f"lora r={s['rank']}{_alpha(r, s)} on {TARGETS[s['targets']]} of {_lmodel(r, s)}, how many trainable params",
    lambda r, s: f"LoraConfig(r={s['rank']}, {_alpha_arg(s)}target_modules=[{_modules(s)}]) for {_lmodel(r, s)}. trainable params?",
    lambda r, s: f"how big is a rank {s['rank']} adapter for {_lmodel(r, s)} targeting {TARGETS[s['targets']]}{_alpha(r, s)}",
    lambda r, s: f"what does lora rank change? {_lmodel(r, s)}, rank {s['rank']}{_alpha(r, s)}, {TARGETS[s['targets']]}",
    lambda r, s: f"adapter size in MB for r {s['rank']}, {TARGETS[s['targets']]}, {_lmodel(r, s)}{_alpha(r, s)}",
]


def lora_alpha(r, s):
    if s["alpha"]:
        return None
    t = copy_state(s)
    t["alpha"] = s["rank"] * 2
    return pick(r, f"add alpha {t['alpha']}", f"show the scale for lora_alpha={t['alpha']}"), t


def lora_base(r, s):
    if s["base"] or not s["model"]:
        return None
    t = copy_state(s)
    t["base"] = MODELS[s["model"]]["params"]
    return pick(r, "what share of the model is that", "compare with the base model size"), t


register(Family("lora", "memory", lora_sample, lora_render, LORA_Q, [lora_alpha, lora_base], 1.2, [("size", "layers")]))


# --- QLoRA memory -----------------------------------------------------------------------


def qlora_sample(r):
    return {"params": r.choice([1, 3, 7, 8, 13, 14, 32, 70]), "adapter": r.choice([10, 20, 40, 80, 160]),
            "gpu": r.choice([None, "T4", "L4", "A100 40GB", "RTX 4090"])}


def qlora_render(s):
    lines = [
        header(s, "qlora", "QLoRA memory", "memory", "purple"),
        slider("params", "Base parameters", 0.5, 80, 0.5, s["params"], "B"),
        slider("adapter", "Adapter parameters", 1, 500, 1, s["adapter"], "M"),
    ]
    if s["gpu"]:
        lines.append(number("vram", "GPU memory", GPUS[s["gpu"]], "GB"))
    lines += [
        stat("base_mem", "4-bit base weights", "params * 0.5", "GB", "0.0"),
        stat("adapter_mem", "Adapter with optimizer", "adapter * 16 / 1000", "GB", "0.00"),
        stat("total", "Before activations", "params * 0.5 + adapter * 16 / 1000", "GB", "0.0"),
    ]
    if s["gpu"]:
        lines.append(stat("free", "Left for activations", "vram - (params * 0.5 + adapter * 16 / 1000)", "GB", "0.0"))
    lines.append(bar("parts", "Memory by part, GB", "[params * 0.5, adapter * 16 / 1000]", strings("Base, 4-bit", "Adapter"), None, "0.00"))
    lines.append(line("by_base", "Memory by base size, GB", 0.5, 80, "x * 0.5 + adapter * 16 / 1000"))
    lines.append(note("4-bit base at about half a byte per parameter, quantization constants ignored. Approximate."))
    return lines


def _qgpu(r, s, lead):
    return f"{lead}{gpu_text(r, s['gpu'])}" if s["gpu"] else ""


QLORA_Q = [
    lambda r, s: f"qlora on a {billions(r, s['params'])} model with a {s['adapter']}M param adapter, memory?{_qgpu(r, s, ' i have ')}",
    lambda r, s: f"can i qlora a {billions(r, s['params'])} model{_qgpu(r, s, ' on ')}? adapter about {s['adapter']}M params",
    lambda r, s: f"load_in_4bit=True, {billions(r, s['params'])} base, lora adapter {s['adapter']}M trainable params, how much vram",
    lambda r, s: f"memory for 4-bit finetuning of {billions(r, s['params'])} params with {s['adapter']}M adapter weights",
]

register(Family("qlora", "memory", qlora_sample, qlora_render, QLORA_Q, [], 0.8, [("total", "adapter")]))


# --- serving concurrency ------------------------------------------------------------------


def conc_sample(r):
    model = r.choice(list(MODELS))
    bits = r.choice([16, 16, 8, 4])
    room = [g for g in [24, 40, 48, 80, 160, 320] if g > MODELS[model]["params"] * bits / 8 * 1.3]
    return {"model": model, "gpu_mem": r.choice(room), "ctx": r.choice([2048, 4096, 8192, 16384, 32768]), "bits": bits}


def conc_render(s):
    m = MODELS[s["model"]]
    return [
        header(s, "concurrency", f"Concurrent requests, {s['model']}", "database", "green"),
        number("gpu_mem", "GPU memory", s["gpu_mem"], "GB"),
        number("params", "Parameters", m["params"], "B"),
        select("bits", "Weight bits", [16, 8, 4], s["bits"]),
        slider("ctx", "Tokens per request", 256, 131072, 256, s["ctx"]),
        number("layers", "Layers", m["layers"]),
        number("kv_heads", "KV heads", m["kv_heads"]),
        number("head_dim", "Head dimension", m["head_dim"]),
        let("weights", "params * bits / 8"),
        let("per_request", "2 * layers * kv_heads * head_dim * ctx * 2 / 1e9"),
        stat("weights_shown", "Weights", "weights", "GB", "0.0"),
        stat("per_req", "KV cache per request", "per_request", "GB", "0.00"),
        stat("requests", "Requests that fit", "max(0, floor((gpu_mem - weights) / per_request))", None, "0"),
        line("by_ctx", "Requests that fit by context", 256, 131072,
             "max(0, floor((gpu_mem - weights) / (2 * layers * kv_heads * head_dim * x * 2 / 1e9)))"),
        note("fp16 KV cache, no memory reserved for activations or the runtime. An upper bound."),
    ]


CONC_Q = [
    lambda r, s: f"how many concurrent {s['ctx']}-token requests can i serve with {r.choice(ALIASES[s['model']])} on {s['gpu_mem']}GB{' at ' + str(s['bits']) + '-bit' if s['bits'] != 16 else ''}",
    lambda r, s: f"max batch size for {r.choice(ALIASES[s['model']])} serving {s['ctx']} tokens each, {s['gpu_mem']} GB VRAM{', ' + str(s['bits']) + ' bit weights' if s['bits'] != 16 else ''}",
    lambda r, s: f"vllm: how many sequences fit? {r.choice(ALIASES[s['model']])}, gpu {s['gpu_mem']}G, max_model_len {s['ctx']}{', awq ' + str(s['bits']) + 'bit' if s['bits'] == 4 else ''}",
    lambda r, s: f"capacity planning: {r.choice(ALIASES[s['model']])} on {s['gpu_mem']}GB, {s['ctx']} context per user{', ' + str(s['bits']) + '-bit' if s['bits'] != 16 else ''}",
]

register(Family("concurrency", "memory", conc_sample, conc_render, CONC_Q, [], 0.9, [("requests", "ctx")]))

