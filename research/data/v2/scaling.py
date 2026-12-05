"""Scaling: compute-optimal data, training compute, parameter counts, power laws."""

from core import Family, bar, billions, copy_state, header, let, line, note, num, number, pick, register, slider, stat, strings


# --- compute-optimal tokens -------------------------------------------------------------


def chin_sample(r):
    return {"params": r.choice([0.5, 1, 3, 7, 13, 70]), "ratio": r.choice([20, 20, 20, 50, 100, 200])}


def chin_render(s):
    return [
        header(s, "chinchilla", "Compute-optimal data", "chart", "purple"),
        slider("params", "Parameters", 0.1, 200, 0.1, s["params"], "B"),
        slider("ratio", "Tokens per parameter", 1, 500, 1, s["ratio"]),
        stat("tokens", "Training tokens", "params * ratio", "B", "0"),
        stat("compute", "Training compute", "6 * params * 1e9 * params * ratio * 1e9 / 1e21", "e21 FLOPs", "0.00"),
        stat("optimal", "Tokens at 20 per parameter", "params * 20", "B", "0"),
        line("by_params", "Training tokens by model size, B", 0.1, 200, "x * ratio"),
        note("Hoffmann et al. 2022 found about 20 tokens per parameter compute-optimal. Small models are often trained far longer."),
    ]


CHIN_Q = [
    lambda r, s: f"how many tokens should i train a {billions(r, s['params'])} model on{', at ' + str(s['ratio']) + ' tokens per parameter' if s['ratio'] != 20 else ''}",
    lambda r, s: f"chinchilla optimal data for {billions(r, s['params'])} params{' vs ' + str(s['ratio']) + ' tokens/param' if s['ratio'] != 20 else ''}",
    lambda r, s: f"is {num(s['params'] * s['ratio'])}B tokens enough for a {billions(r, s['params'])} model",
    lambda r, s: f"training compute in flops for {billions(r, s['params'])} parameters and {s['ratio']} tokens per parameter",
    lambda r, s: f"compute-optimal token count, N = {billions(r, s['params'])}",
]


def chin_ratio(r, s):
    t = copy_state(s)
    t["ratio"] = r.choice([v for v in [20, 100, 200] if v != s["ratio"]])
    return pick(r, f"what about {t['ratio']} tokens per parameter", f"overtrain at {t['ratio']} tokens/param"), t


register(Family("chinchilla", "scaling", chin_sample, chin_render, CHIN_Q, [chin_ratio], 0.8, [("compute", "ratio")]))


# --- training compute and time ------------------------------------------------------------


def compute_sample(r):
    return {"params": r.choice([0.5, 1, 3, 7, 13]), "tokens": r.choice([10, 50, 100, 300, 1000]), "gpus": r.choice([8, 16, 64, 256]),
            "tflops": r.choice([150, 300, 400, 800, 1000]), "mfu": r.choice([30, 35, 40, 50])}


def compute_render(s):
    return [
        header(s, "train_compute", "Pretraining time", "clock", "graphite", "l"),
        slider("params", "Parameters", 0.1, 100, 0.1, s["params"], "B"),
        slider("tokens", "Training tokens", 1, 5000, 1, s["tokens"], "B"),
        slider("gpus", "GPUs", 1, 2048, 1, s["gpus"]),
        number("tflops", "Peak per GPU", s["tflops"], "TFLOPs"),
        slider("mfu", "Utilization, MFU", 5, 70, 1, s["mfu"], "%"),
        let("flops", "6 * params * 1e9 * tokens * 1e9"),
        stat("days", "Training time", "flops / (gpus * tflops * 1e12 * mfu / 100) / 86400", "days", "0.0"),
        stat("gpu_hours", "GPU hours", "flops / (tflops * 1e12 * mfu / 100) / 3600", "h", "0"),
        line("by_gpus", "Days by number of GPUs", 1, 2048, "flops / (x * tflops * 1e12 * mfu / 100) / 86400"),
        note("Compute is about 6 x parameters x tokens. Peak TFLOPs and MFU as entered."),
    ]


COMPUTE_Q = [
    lambda r, s: f"how long to pretrain {billions(r, s['params'])} on {s['tokens']}B tokens with {s['gpus']} gpus at {s['tflops']} tflops peak and {s['mfu']}% mfu",
    lambda r, s: f"gpu hours for {billions(r, s['params'])} params x {s['tokens']}B tokens, {s['tflops']} TFLOPs per gpu, mfu {s['mfu']}%, {s['gpus']} GPUs",
    lambda r, s: f"6ND estimate: N={billions(r, s['params'])}, D={s['tokens']}B, cluster of {s['gpus']} ({s['tflops']} TFLOPS each, {s['mfu']}% util)",
    lambda r, s: f"days of training: {billions(r, s['params'])} model, {s['tokens']} billion tokens, {s['gpus']} accelerators, {s['tflops']} peak tflops, {s['mfu']} percent mfu",
]

register(Family("train_compute", "scaling", compute_sample, compute_render, COMPUTE_Q, [], 0.8, [("days", "mfu"), ("gpu_hours", "tokens")]))


# --- GPT-style parameter count ----------------------------------------------------------

GPT2 = {"GPT-2 small": (12, 768), "GPT-2 medium": (24, 1024), "GPT-2 large": (36, 1280), "GPT-2 XL": (48, 1600)}


def gpt_sample(r):
    name = r.choice([None, None, *GPT2])
    layers, d = GPT2[name] if name else (r.choice([6, 12, 24, 32]), r.choice([512, 768, 1024, 2048]))
    return {"name": name, "layers": layers, "d": d, "vocab": 50257 if name else r.choice([32000, 50257, 100000])}


def gpt_render(s):
    return [
        header(s, "gpt_params", f"Parameters, {s['name']}" if s["name"] else "Where parameters live", "layers", "blue"),
        slider("layers", "Layers", 1, 128, 1, s["layers"]),
        number("d_model", "Hidden size", s["d"]),
        number("vocab", "Vocabulary", s["vocab"]),
        let("attn", "4 * d_model^2 * layers"),
        let("mlp", "8 * d_model^2 * layers"),
        let("emb", "vocab * d_model"),
        stat("total", "Parameters", "(attn + mlp + emb) / 1e6", "M", "0"),
        stat("emb_share", "Share in embeddings", "emb / (attn + mlp + emb) * 100", "%", "0.0"),
        bar("parts", "Parameters by part, M", "[attn, mlp, emb] / 1e6", strings("Attention", "MLP", "Embeddings"), None, "0"),
        line("by_layers", "Parameters by layers, M", 1, 128, "(12 * d_model^2 * x + vocab * d_model) / 1e6"),
        note("GPT-style block with a 4x MLP and tied embeddings. Ignores biases, norms and positions."),
    ]


def _gpt(r, s):
    return s["name"] if s["name"] else f"a {s['layers']} layer transformer with d_model {s['d']} and vocab {s['vocab']}"


GPT_Q = [
    lambda r, s: f"where do the parameters of {_gpt(r, s)} come from",
    lambda r, s: f"parameter count breakdown for {_gpt(r, s)}",
    lambda r, s: f"how many params in {_gpt(r, s)}, attention vs mlp vs embeddings",
    lambda r, s: f"n_layer={s['layers']}, n_embd={s['d']}, vocab_size={s['vocab']}: total params?",
]

register(Family("gpt_params", "scaling", gpt_sample, gpt_render, GPT_Q, [], 0.7, [("emb_share", "layers")]))


# --- power-law scaling ---------------------------------------------------------------------


def law_sample(r):
    return {"n": r.choice([0.1, 1, 7, 70]), "alpha": r.choice([0.07, 0.1, 0.3, 0.34]), "floor": r.choice([1.5, 1.7, 2])}


def law_render(s):
    return [
        header(s, "scaling_law", "Loss vs model size", "chart", "purple"),
        slider("n", "Model size", 0.01, 1000, 0.01, s["n"], "B"),
        slider("a", "Scale constant", 0.1, 10, 0.1, 2),
        slider("alpha", "Exponent", 0.01, 1, 0.01, s["alpha"]),
        slider("floor", "Irreducible loss", 0, 4, 0.05, s["floor"]),
        stat("loss", "Predicted loss", "floor + a / n^alpha", None, "0.000"),
        stat("gain10", "Gain from 10x parameters", "a / n^alpha - a / (10 * n)^alpha", None, "0.000"),
        line("curve", "Loss by model size", 0.01, 1000, "floor + a / x^alpha"),
        note("Illustrative constants. Fit a, the exponent and the floor to your own runs."),
    ]


LAW_Q = [
    lambda r, s: f"show a power law scaling curve, exponent {num(s['alpha'])}, irreducible loss {num(s['floor'])}, at {num(s['n'])}B params",
    lambda r, s: f"how does loss scale with parameters? alpha {num(s['alpha'])}, floor {num(s['floor'])}",
    lambda r, s: f"diminishing returns from 10x more params, scaling exponent {num(s['alpha'])}",
    lambda r, s: f"L(N) = E + A / N^alpha with alpha={num(s['alpha'])}, E={num(s['floor'])}, N={num(s['n'])}B",
]

register(Family("scaling_law", "scaling", law_sample, law_render, LAW_Q, [], 0.5))

