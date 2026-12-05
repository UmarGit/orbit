"""Training dynamics: batch, time, schedules, optimizer behaviour, losses."""

import math

from core import (Family, bar, copy_state, header, k, let, line, note, num, number, pick,
                  register, say, sci, select, slider, stat, strings, sweep)


# --- effective batch -------------------------------------------------------


def batch_sample(r):
    return {"micro": r.choice([1, 2, 4, 8, 16, 32]), "accum": r.choice([1, 2, 4, 8, 16, 32]),
            "gpus": r.choice([1, 1, 2, 4, 8, 8, 16, 32, 64]), "examples": r.choice([20000, 50000, 120000, 500000, 2000000]),
            "seq": r.choice([None, None, 512, 1024, 2048, 4096, 8192])}


def batch_render(s):
    lines = [
        header(s, "batch", "Effective batch size", "layers", "graphite"),
        slider("micro", "Per-device batch", 1, 64, 1, s["micro"]),
        slider("accum", "Gradient accumulation", 1, 64, 1, s["accum"]),
        slider("gpus", "GPUs", 1, 64, 1, s["gpus"]),
        number("examples", "Training examples", s["examples"]),
    ]
    if s["seq"]:
        lines.append(number("seq", "Sequence length", s["seq"], "tokens"))
    lines += [
        stat("effective", "Effective batch", "micro * accum * gpus", None, "0"),
        stat("steps", "Optimizer steps per epoch", "ceil(examples / (micro * accum * gpus))", None, "0"),
    ]
    if s["seq"]:
        lines.append(stat("tokens", "Tokens per step", "micro * accum * gpus * seq", None, "0"))
    lines.append(sweep(lines, "steps", "accum", "Steps per epoch by accumulation"))
    lines.append(note("Effective batch = per-device batch x accumulation steps x GPUs."))
    return lines


def _seq(r, s):
    return f", seq len {s['seq']}" if s["seq"] else ""


BATCH_Q = [
    lambda r, s: f"what's my effective batch size with batch {s['micro']} per gpu, grad accum {s['accum']}, {s['gpus']} gpus and {k(r, s['examples'])} examples{_seq(r, s)}",
    lambda r, s: f"per_device_train_batch_size: {s['micro']}\ngradient_accumulation_steps: {s['accum']}\nnum_gpus: {s['gpus']}\ndataset size {s['examples']}{_seq(r, s)}\nhow many steps per epoch?",
    lambda r, s: f"{s['gpus']}x GPU, micro batch {s['micro']}, accumulation {s['accum']}. dataset has {k(r, s['examples'])} rows{_seq(r, s)}. global batch?",
    lambda r, s: f"how does gradient accumulation change the number of steps? {k(r, s['examples'])} samples, bs {s['micro']}, accum {s['accum']}, {s['gpus']} devices{_seq(r, s)}",
    lambda r, s: f"global batch and steps/epoch for micro_bs={s['micro']} grad_accum={s['accum']} world_size={s['gpus']} n={s['examples']}{_seq(r, s)}",
]


def batch_seq(r, s):
    if s["seq"]:
        return None
    t = copy_state(s)
    t["seq"] = r.choice([1024, 2048, 4096])
    return pick(r, f"also show tokens per step at {t['seq']} tokens", f"add sequence length {t['seq']} and tokens per step"), t


register(Family("batch", "training", batch_sample, batch_render, BATCH_Q, [batch_seq], 1.2, [("steps", "micro"), ("steps", "gpus"), ("effective", "gpus")]))


# --- training time ------------------------------------------------------------


def time_sample(r):
    return {"examples": r.choice([5000, 20000, 50000, 100000, 250000, 1000000]), "batch": r.choice([8, 16, 32, 64, 128, 256]),
            "epochs": r.choice([1, 2, 3, 3, 5]), "sps": r.choice([0.3, 0.5, 0.8, 1.2, 2, 3.5]),
            "price": r.choice([None, None, 0.6, 1.2, 2.5, 4])}


def time_render(s):
    lines = [
        header(s, "train_time", "Training time", "clock", "graphite"),
        number("examples", "Training examples", s["examples"]),
        slider("batch", "Effective batch", 1, 512, 1, s["batch"]),
        slider("epochs", "Epochs", 1, 10, 1, s["epochs"]),
        number("sps", "Seconds per step", s["sps"], "s"),
    ]
    if s["price"]:
        lines.append(number("price", "Cost per hour", s["price"], "USD"))
    lines += [
        stat("steps", "Optimizer steps", "ceil(examples / batch) * epochs", None, "0"),
        stat("hours", "Training time", "ceil(examples / batch) * epochs * sps / 3600", "h", "0.0"),
    ]
    if s["price"]:
        lines.append(stat("cost", "Compute cost", "ceil(examples / batch) * epochs * sps / 3600 * price", "USD", "0.00"))
    lines.append(sweep(lines, "hours", "batch", "Hours by batch size"))
    lines.append(note("Measure seconds per step on your hardware first. Approximate."))
    return lines


def _price(r, s):
    return f", gpu costs ${num(s['price'])}/h" if s["price"] else ""


TIME_Q = [
    lambda r, s: f"how long will training take: {k(r, s['examples'])} examples, batch {s['batch']}, {s['epochs']} epochs, {num(s['sps'])}s per step{_price(r, s)}",
    lambda r, s: f"step time is {num(s['sps'])} sec, global batch {s['batch']}, {s['epochs']} epochs over {k(r, s['examples'])} samples{_price(r, s)}. eta?",
    lambda r, s: f"estimate hours for {s['epochs']} epochs on {k(r, s['examples'])} rows at batch size {s['batch']} ({num(s['sps'])} s/it){_price(r, s)}",
    lambda r, s: f"[step 10/?] {num(s['sps'])}s/it | batch {s['batch']} | dataset {s['examples']} | epochs {s['epochs']}{_price(r, s)} -- when does it finish",
    lambda r, s: f"training eta calculator: {k(r, s['examples'])} examples, bs {s['batch']}, {s['epochs']} epochs, {num(s['sps'])} seconds each step{_price(r, s)}",
]


def time_price(r, s):
    if s["price"]:
        return None
    t = copy_state(s)
    t["price"] = r.choice([0.8, 1.5, 2, 3])
    return pick(r, f"add cost at ${num(t['price'])} per hour", f"how much does it cost at {num(t['price'])} usd/hour"), t


register(Family("train_time", "training", time_sample, time_render, TIME_Q, [time_price], 1.2, [("hours", "batch"), ("steps", "batch")]))


# --- learning rate schedule --------------------------------------------------


def schedule_sample(r):
    total = r.choice([1000, 2000, 5000, 10000, 20000, 50000])
    choose = r.random() < 0.5
    kind = r.choice(["cosine", "linear"] if choose else ["cosine", "cosine", "linear", "constant"])
    warmup = min(total // 4, r.choice([100, 200, 500, 1000, 2000] if kind == "constant" else [0, 100, 200, 500, 1000, 2000]))
    return {"peak": r.choice([0.5, 1, 2, 3, 5, 6, 10]), "warmup": warmup,
            "total": total, "final": r.choice([0, 0, 10, 10, 20]), "kind": kind,
            "choose": choose, "probe": None if kind == "constant" else r.choice([None, None, total // 2, total // 4, int(total * 0.8)])}


def _lr_expr(s, at):
    cosine = f"min_lr + (peak - min_lr) * 0.5 * (1 + cos(pi * ({at} - warmup) / (total - warmup)))"
    linear = f"min_lr + (peak - min_lr) * (1 - ({at} - warmup) / (total - warmup))"
    if s["choose"]:
        decay = f'if(kind == "cosine", {cosine}, {linear})'
    else:
        decay = {"cosine": cosine, "linear": linear, "constant": "peak"}[s["kind"]]
    return f"if({at} < warmup, peak * {at} / warmup, {decay})"


def schedule_render(s):
    names = {"cosine": "Cosine", "linear": "Linear", "constant": "Constant"}
    title = "LR schedule" if s["choose"] else f"{names[s['kind']]} LR schedule"
    lines = [
        header(s, "schedule", title, "wave", "graphite", "l"),
        slider("peak", "Peak LR", 0.1, 10, 0.1, s["peak"], "e-4"),
        slider("warmup", "Warmup steps", 0, 5000, 50, s["warmup"]),
        slider("total", "Total steps", 500, 50000, 500, s["total"]),
    ]
    if s["kind"] != "constant" or s["choose"]:
        lines.append(slider("final", "Final LR", 0, 50, 5, s["final"], "%"))
    if s["choose"]:
        lines.append(select("kind", "Decay", ["cosine", "linear"], s["kind"]))
    if s["probe"]:
        lines.append(slider("at", "Look at step", 0, 50000, 100, s["probe"]))
    lines.append(let("min_lr", "peak * final / 100" if s["kind"] != "constant" or s["choose"] else "peak"))
    lines.append(line("lr", "Learning rate, 1e-4", 0, "total", _lr_expr(s, "x")))
    if s["probe"]:
        lines.append(stat("lr_at", "LR at that step", _lr_expr(s, "min(at, total)"), "e-4", "0.000"))
    lines.append(stat("warm_share", "Warmup share", "warmup / total * 100", "%", "0.0"))
    lines.append(note("Linear warmup to the peak, then the learning rate stays there." if s["kind"] == "constant" and not s["choose"]
                      else "Linear warmup to the peak, then decay down to the final LR."))
    return lines


def _final(r, s):
    if s["kind"] == "constant" and not s["choose"]:
        return ""
    return f", decay to {s['final']}% of peak" if s["final"] else ""


def _probe(r, s):
    return f", what's the lr at step {s['probe']}" if s["probe"] else ""


def _ask_probe(s):
    return f"lr at step {s['probe']}?" if s["probe"] else "plot it"


def _kind(r, s):
    if s["choose"]:
        return pick(r, "compare cosine vs linear decay", "lr schedule with a choice of decay")
    return {"cosine": pick(r, "cosine schedule", "cosine decay", "warmup + cosine annealing"),
            "linear": pick(r, "linear decay schedule", "linear lr decay", "warmup then linear decay"),
            "constant": pick(r, "constant lr with warmup", "warmup then constant learning rate")}[s["kind"]]


SCHEDULE_Q = [
    lambda r, s: f"{_kind(r, s)}, peak {sci(r, s['peak'] * 1e-4)}, {s['warmup']} warmup, {k(r, s['total'])} steps{_final(r, s)}{_probe(r, s)}",
    lambda r, s: f"lr_scheduler_type: {s['kind']}\nlearning_rate: {sci(r, s['peak'] * 1e-4)}\nwarmup_steps: {s['warmup']}\nmax_steps: {s['total']}\n{_ask_probe(s)}",
    lambda r, s: f"plot the learning rate for {_kind(r, s)}: max lr {sci(r, s['peak'] * 1e-4)}, warmup {s['warmup']} steps, total {s['total']}{_final(r, s)}{_probe(r, s)}",
    lambda r, s: f"what does my lr look like over training? {_kind(r, s)}, {sci(r, s['peak'] * 1e-4)} peak, {s['warmup']} warmup of {k(r, s['total'])}{_final(r, s)}{_probe(r, s)}",
    lambda r, s: f"visualize {_kind(r, s)} with lr={sci(r, s['peak'] * 1e-4)} warmup={s['warmup']} steps={s['total']}{_final(r, s)}{_probe(r, s)}",
]


def schedule_probe(r, s):
    if s["probe"] or s["kind"] == "constant":
        return None
    t = copy_state(s)
    t["probe"] = s["total"] // 2
    return pick(r, f"what's the lr at step {t['probe']}", f"add the lr at step {t['probe']}"), t


def schedule_choose(r, s):
    if s["choose"]:
        return None
    t = copy_state(s)
    t["choose"] = True
    if t["kind"] == "constant":
        t["kind"] = "cosine"
    return pick(r, "let me switch between cosine, linear and constant", "add a decay type selector"), t


register(Family("schedule", "training", schedule_sample, schedule_render, SCHEDULE_Q, [schedule_probe, schedule_choose], 1.3, [("lr_at", "at"), ("warm_share", "warmup")]))


# --- LR scaling with batch size ----------------------------------------------


def lr_scale_sample(r):
    base = r.choice([32, 64, 128, 256])
    return {"lr": r.choice([1, 2, 3, 5]), "base": base, "new": base * r.choice([2, 4, 8, 16]),
            "rule": r.choice(["linear", "sqrt"]), "choose": r.random() < 0.6}


def lr_scale_render(s):
    rule = 'if(rule == "linear", new_batch / base_batch, sqrt(new_batch / base_batch))' if s["choose"] else \
        ("new_batch / base_batch" if s["rule"] == "linear" else "sqrt(new_batch / base_batch)")
    lines = [
        header(s, "lr_scale", "LR for a bigger batch", "wave", "purple"),
        slider("lr", "Tuned LR", 0.1, 10, 0.1, s["lr"], "e-4"),
        number("base_batch", "Batch it was tuned at", s["base"]),
        slider("new_batch", "New batch", 8, 4096, 8, s["new"]),
    ]
    if s["choose"]:
        lines.append(select("rule", "Scaling rule", ["linear", "sqrt"], s["rule"]))
    lines += [
        let("factor", rule),
        stat("new_lr", "Suggested LR", "lr * factor", "e-4", "0.00"),
        stat("factor_shown", "Multiplier", "factor", "x", "0.00"),
    ]
    lines.append(sweep(lines, "new_lr", "new_batch", "Suggested LR by batch, 1e-4"))
    lines.append(note("Linear scaling is common for SGD, square root for Adam. A starting point, not a guarantee."))
    return lines


LR_SCALE_Q = [
    lambda r, s: f"i tuned lr {sci(r, s['lr'] * 1e-4)} at batch {s['base']}, what lr for batch {s['new']}{' with sqrt scaling' if s['rule'] == 'sqrt' and not s['choose'] else ''}",
    lambda r, s: f"how should learning rate scale when i go from batch size {s['base']} to {s['new']}? current lr {sci(r, s['lr'] * 1e-4)}",
    lambda r, s: f"{'linear' if s['rule'] == 'linear' else 'square root'} lr scaling rule: base {sci(r, s['lr'] * 1e-4)} @ bs {s['base']} -> bs {s['new']}",
    lambda r, s: f"increasing batch from {s['base']} to {s['new']}, do i need to change lr ({sci(r, s['lr'] * 1e-4)})?",
    lambda r, s: f"lr batch size scaling calculator, lr={sci(r, s['lr'] * 1e-4)}, from {s['base']} to {s['new']}",
]

register(Family("lr_scale", "training", lr_scale_sample, lr_scale_render, LR_SCALE_Q, [], 0.8, [("new_lr", "lr")]))


# --- gradient clipping -------------------------------------------------------


def clip_sample(r):
    return {"norm": r.choice([0.5, 1.5, 3, 8, 12, 40]), "clip": r.choice([0.5, 1, 1, 1, 2, 5])}


def clip_render(s):
    lines = [
        header(s, "clipping", "Gradient clipping", "target", "orange"),
        slider("norm", "Gradient norm", 0.1, 50, 0.1, s["norm"]),
        slider("clip", "Clip threshold", 0.1, 10, 0.1, s["clip"]),
        stat("scale", "Scale applied", "min(1, clip / norm)", "x", "0.000"),
        stat("after", "Norm after clipping", "norm * min(1, clip / norm)", None, "0.00"),
        line("scale_curve", "Scale by gradient norm", 0.1, 50, "min(1, clip / x)"),
        note("All gradients are multiplied by clip / norm when the norm is above the threshold."),
    ]
    return lines


CLIP_Q = [
    lambda r, s: f"my grad norm is {num(s['norm'])} and max_grad_norm={num(s['clip'])}, what does clipping do",
    lambda r, s: f"gradient clipping at {num(s['clip'])} with a norm of {num(s['norm'])}: how much are gradients scaled?",
    lambda r, s: f"step 840 | loss 2.41 | grad_norm {num(s['norm'])} | clip {num(s['clip'])}\nis clipping kicking in?",
    lambda r, s: f"explain clip_grad_norm_ with threshold {num(s['clip'])}, current norm {num(s['norm'])}",
    lambda r, s: f"how does max grad norm {num(s['clip'])} affect a gradient with norm {num(s['norm'])}",
]

register(Family("clip", "training", clip_sample, clip_render, CLIP_Q, [], 0.7, [("after", "norm")]))


# --- Adam bias correction ----------------------------------------------------


def adam_sample(r):
    return {"beta1": r.choice([0.9, 0.9, 0.95]), "beta2": r.choice([0.95, 0.98, 0.999, 0.999]), "step": r.choice([1, 10, 50, 100, 300])}


def adam_render(s):
    return [
        header(s, "adam", "Adam bias correction", "wave", "blue"),
        slider("beta1", "Beta 1", 0.5, 0.999, 0.001, s["beta1"]),
        slider("beta2", "Beta 2", 0.9, 0.9999, 0.0001, s["beta2"]),
        slider("step", "Step", 1, 5000, 1, s["step"]),
        stat("c1", "First moment correction", "1 / (1 - beta1^step)", "x", "0.000"),
        stat("c2", "Second moment correction", "1 / (1 - beta2^step)", "x", "0.000"),
        stat("ratio", "Effective step multiplier", "sqrt(1 - beta2^step) / (1 - beta1^step)", "x", "0.000"),
        line("ratio_curve", "Step multiplier over training", 1, 5000, "sqrt(1 - beta2^x) / (1 - beta1^x)"),
        note("Without correction the moving averages start near zero, so early updates would be too small."),
    ]


ADAM_Q = [
    lambda r, s: f"why does adam need bias correction? beta1 {num(s['beta1'])}, beta2 {num(s['beta2'])}, at step {s['step']}",
    lambda r, s: f"adam betas=({num(s['beta1'])}, {num(s['beta2'])}), how big is the bias correction at step {s['step']}",
    lambda r, s: f"show the effect of beta2={num(s['beta2'])} on early adam steps (beta1 {num(s['beta1'])}), step {s['step']}",
    lambda r, s: f"adamw early training instability, betas {num(s['beta1'])} {num(s['beta2'])}, step {s['step']}",
]

register(Family("adam", "training", adam_sample, adam_render, ADAM_Q, [], 0.6, [("c1", "beta1"), ("c2", "beta2")]))


# --- EMA / loss smoothing ----------------------------------------------------


def ema_sample(r):
    return {"beta": r.choice([0.6, 0.8, 0.9, 0.95, 0.99, 0.999]), "use": r.choice(["smoothing", "weights"])}


def ema_render(s):
    title = "Loss curve smoothing" if s["use"] == "smoothing" else "EMA of weights"
    return [
        header(s, "ema", title, "wave", "green"),
        slider("beta", "Decay", 0.5, 0.999, 0.001, s["beta"]),
        let("span", "ceil(3 / (1 - beta))"),
        stat("window", "Effective window", "1 / (1 - beta)", "steps", "0"),
        stat("recent", "Weight of the last 10 steps", "(1 - beta^10) * 100", "%", "0.0"),
        line("weights", "Weight by steps ago", 0, "span", "(1 - beta) * beta^x"),
        note("An exponential moving average mostly remembers the last 1 / (1 - decay) steps."),
    ]


EMA_Q = [
    lambda r, s: f"what does {'tensorboard smoothing' if s['use'] == 'smoothing' else 'ema decay'} {num(s['beta'])} mean",
    lambda r, s: f"exponential moving average with beta {num(s['beta'])}, how many steps does it average over",
    lambda r, s: f"{'wandb smoothing' if s['use'] == 'smoothing' else 'model ema'} = {num(s['beta'])}, effective window?",
    lambda r, s: f"visualize ema weights for decay={num(s['beta'])}",
]

register(Family("ema", "training", ema_sample, ema_render, EMA_Q, [], 0.6, [("window", "beta"), ("recent", "beta")]))


# --- weight decay -------------------------------------------------------------


def wd_sample(r):
    return {"lr": r.choice([1, 2, 3, 5, 10]), "wd": r.choice([0.01, 0.05, 0.1, 0.1, 0.2]), "steps": r.choice([1000, 5000, 10000, 50000])}


def wd_render(s):
    lines = [
        header(s, "decay", "Weight decay shrink", "wave", "orange"),
        slider("lr", "Learning rate", 0.1, 10, 0.1, s["lr"], "e-4"),
        slider("wd", "Weight decay", 0, 0.5, 0.01, s["wd"]),
        slider("steps", "Steps", 100, 100000, 100, s["steps"]),
        stat("kept", "Weight left with zero gradient", "(1 - lr * 1e-4 * wd)^steps * 100", "%", "0.0"),
        line("kept_curve", "Weight left over training, %", 0, "steps", "(1 - lr * 1e-4 * wd)^x * 100"),
        note("Decoupled weight decay, as in AdamW: each step multiplies weights by 1 - lr x decay."),
    ]
    return lines


WD_Q = [
    lambda r, s: f"how much does weight_decay={num(s['wd'])} shrink weights over {k(r, s['steps'])} steps at lr {sci(r, s['lr'] * 1e-4)}",
    lambda r, s: f"adamw weight decay {num(s['wd'])}, lr {sci(r, s['lr'] * 1e-4)}: what fraction of a weight survives {s['steps']} steps",
    lambda r, s: f"intuition for weight decay {num(s['wd'])} with learning rate {sci(r, s['lr'] * 1e-4)} over {k(r, s['steps'])} steps",
    lambda r, s: f"is wd {num(s['wd'])} strong? lr {sci(r, s['lr'] * 1e-4)}, {k(r, s['steps'])} steps",
]

register(Family("decay", "training", wd_sample, wd_render, WD_Q, [], 0.6, [("kept", "wd"), ("kept", "lr")]))


# --- dropout -----------------------------------------------------------------


def dropout_sample(r):
    return {"p": r.choice([0.05, 0.1, 0.1, 0.2, 0.3, 0.5]), "units": r.choice([128, 512, 768, 1024, 4096])}


def dropout_render(s):
    return [
        header(s, "dropout", "Dropout", "layers", "pink"),
        slider("p", "Drop probability", 0, 0.9, 0.01, s["p"]),
        number("units", "Units in the layer", s["units"]),
        stat("active", "Active units on average", "units * (1 - p)", None, "0"),
        stat("scale", "Scale on kept units", "1 / (1 - p)", "x", "0.00"),
        bar("split", "Units per forward pass", "[units * (1 - p), units * p]", strings("Kept", "Dropped"), None, "0"),
        line("scale_curve", "Scale by drop probability", 0, 0.9, "1 / (1 - x)"),
        note("Kept units are scaled up during training so the expected output matches inference."),
    ]


DROPOUT_Q = [
    lambda r, s: f"what does dropout {num(s['p'])} do to a layer with {s['units']} units",
    lambda r, s: f"explain dropout p={num(s['p'])}, hidden size {s['units']}",
    lambda r, s: f"why are activations scaled by 1/(1-p) with dropout {num(s['p'])}? {s['units']} neurons",
    lambda r, s: f"dropout rate {num(s['p'])} on {s['units']} units, how many are active",
]

register(Family("dropout", "training", dropout_sample, dropout_render, DROPOUT_Q, [], 0.6, [("active", "p")]))


# --- label smoothing ----------------------------------------------------------


def smooth_sample(r):
    return {"eps": r.choice([0.05, 0.1, 0.1, 0.2]), "classes": r.choice([2, 10, 100, 1000])}


def smooth_render(s):
    return [
        header(s, "smoothing", "Label smoothing", "target", "purple"),
        slider("eps", "Smoothing", 0.01, 0.5, 0.01, s["eps"]),
        slider("classes", "Classes", 2, 1000, 1, s["classes"]),
        stat("correct", "Target for the right class", "1 - eps + eps / classes", None, "0.000"),
        stat("other", "Target for each other class", "eps / classes", None, "0.0000"),
        bar("target", "Target probabilities", "[1 - eps + eps / classes, eps / classes]", strings("Right class", "Each other"), None, "0.000"),
        line("other_by_classes", "Target for each other class by classes", 2, 1000, "eps / x"),
        note("The model is never asked to be fully certain, which tends to improve calibration."),
    ]


SMOOTH_Q = [
    lambda r, s: f"label_smoothing={num(s['eps'])} with {s['classes']} classes, what are the targets",
    lambda r, s: f"what does label smoothing {num(s['eps'])} do for a {s['classes']}-class problem",
    lambda r, s: f"cross entropy with label smoothing {num(s['eps'])}, {s['classes']} labels, explain",
    lambda r, s: f"smoothed one-hot targets, eps {num(s['eps'])}, {s['classes']} classes",
]

register(Family("smoothing", "training", smooth_sample, smooth_render, SMOOTH_Q, [], 0.5, [("other", "classes"), ("correct", "classes")]))


# --- initial loss -------------------------------------------------------------


def init_loss_sample(r):
    classes = r.choice([2, 10, 100, 1000, 32000, 50257, 128256, 151936])
    return {"classes": classes, "loss": r.choice([None, None, round(math.log(classes) * r.choice([0.3, 0.5, 0.8, 1.05]), 2)])}


def init_loss_render(s):
    lines = [
        header(s, "init_loss", "Loss at initialization", "chart", "orange"),
        number("classes", "Classes or vocabulary size", s["classes"]),
    ]
    if s["loss"] is not None:
        lines.append(slider("loss", "Your loss", 0, 15, 0.01, s["loss"]))
    lines.append(stat("expected", "Expected loss at random", "log(classes)", None, "0.00"))
    if s["loss"] is not None:
        lines.append(stat("ppl", "Your perplexity", "exp(loss)", None, "0.0"))
        lines.append(stat("vs_random", "Effective choices vs random", "exp(loss) / classes * 100", "%", "0.00"))
    lines.append(line("by_classes", "Random-guess loss by classes", 2, "classes", "log(x)"))
    lines.append(note("A model that guesses uniformly has loss ln(classes). Training should start near it."))
    return lines


def _loss(r, s):
    return f", my loss is {num(s['loss'])}" if s["loss"] is not None else ""


INIT_LOSS_Q = [
    lambda r, s: f"why does my loss start at {num(round(math.log(s['classes']), 2))}? vocab {s['classes']}{_loss(r, s)}",
    lambda r, s: f"what loss should a random model have with {s['classes']} classes{_loss(r, s)}",
    lambda r, s: f"expected initial cross entropy for vocab size {s['classes']}{_loss(r, s)}",
    lambda r, s: f"is my model learning? {s['classes']} classes{_loss(r, s) or ', loss barely moved'}",
    lambda r, s: f"sanity check initial loss, num_labels={s['classes']}{_loss(r, s)}",
]

register(Family("init_loss", "training", init_loss_sample, init_loss_render, INIT_LOSS_Q, [], 0.7, [("ppl", "loss")]))


# --- perplexity ---------------------------------------------------------------


def ppl_sample(r):
    return {"loss": r.choice([0.8, 1.2, 1.8, 2.1, 2.5, 3.2, 4.0]), "other": r.choice([None, None, 1.9, 2.3, 2.8])}


def ppl_render(s):
    run = s.get("run")
    lines = [
        header(s, "perplexity", "Training run, perplexity" if run else "Perplexity from loss", "chart", "purple"),
        slider("loss", "Loss now" if run else "Loss, nats per token", 0, 12, 0.01, s["loss"]),
    ]
    if s["other"]:
        lines.append(slider("other", "Loss at the start" if run else "Other model loss", 0, 12, 0.01, s["other"]))
    lines += [
        stat("ppl", "Perplexity", "exp(loss)", None, "0.00"),
        stat("bits", "Bits per token", "loss / log(2)", None, "0.00"),
    ]
    if s["other"]:
        lines.append(stat("ratio", "Perplexity drop" if run else "Perplexity ratio", "exp(other) / exp(loss)", "x", "0.00"))
        lines.append(bar("compare", "Perplexity", "[exp(loss), exp(other)]",
                         strings("Now", "At the start") if run else strings("This model", "Other"), None, "0.0"))
    if run:
        lines.append(say("plain", "The model now picks among about {round(exp(loss))} likely tokens, down from {round(exp(other))} at the start."))
    lines.append(line("curve", "Perplexity by loss", 0, 8 if s["loss"] <= 8 else 12, "exp(x)"))
    lines.append(note("Perplexity is exp of the mean cross-entropy in nats: the effective number of choices."))
    return lines


def _other(r, s):
    return f", compare with {num(s['other'])}" if s["other"] else ""


PPL_Q = [
    lambda r, s: f"convert eval loss {num(s['loss'])} to perplexity{_other(r, s)}",
    lambda r, s: f"eval_loss: {num(s['loss'])}\nwhat's the perplexity{_other(r, s)}",
    lambda r, s: f"what does a validation loss of {num(s['loss'])} mean in perplexity and bits{_other(r, s)}",
    lambda r, s: f"is perplexity {num(round(math.exp(s['loss']), 1))} good? loss {num(s['loss'])}{_other(r, s)}",
    lambda r, s: f"loss {num(s['loss'])} -> ppl{_other(r, s)}",
]


def ppl_other(r, s):
    if s["other"]:
        return None
    t = copy_state(s)
    t["other"] = round(s["loss"] + r.choice([-0.3, 0.2, 0.5]), 2)
    if t["other"] <= 0:
        return None
    return pick(r, f"compare with a model at loss {num(t['other'])}", f"add a second model with loss {num(t['other'])}"), t


register(Family("perplexity", "training", ppl_sample, ppl_render, PPL_Q, [ppl_other], 0.8, [("bits", "loss"), ("ratio", "other")]))

