"""Concept playgrounds: softmax, activations, gradient descent, similarity, attention scaling."""

from core import (Family, bar, copy_state, dots, header, let, line, listed, note, num, pick, register, say, select, slider,
                  stat, strings)


# --- softmax temperature ----------------------------------------------------------------


def softmax_sample(r):
    logits = r.choice([[2, 1, 0.5, 0, -1], [3, 1, 0.2], [1, 2, 3, 4], [5, 2, 1, 0, -2], [4, 3.5, 1, -1]])
    return {"T": r.choice([0.2, 0.5, 0.7, 1, 1, 1.5, 2]), "logits": logits, "entropy": r.random() < 0.4}


def softmax_render(s):
    lines = [
        header(s, "softmax", "Softmax temperature", "flame", "orange", "l"),
        slider("T", "Temperature", 0.05, 5, 0.05, s["T"]),
        listed("logits", "Logits", s["logits"]),
        let("p", "softmax(logits / T)"),
        bar("probs", "Probabilities", "p", "logits", None, "0.00"),
        stat("top", "Top probability", "max(p)", None, "0.00"),
    ]
    if s["entropy"]:
        lines.append(stat("entropy", "Entropy", "-sum(p * log(p))", "nats", "0.00"))
    lines += [
        say("odds", "The top token wins about {round(top * 100)} of every 100 samples. Higher temperature flattens the odds."),
        dots("picks", "Samples that pick the top token, out of 100", "top * 100"),
    ]
    return lines


def _logits(s):
    return ", ".join(num(v) for v in s["logits"])


SOFTMAX_Q = [
    lambda r, s: f"what does temperature {num(s['T'])} do to logits {_logits(s)}",
    lambda r, s: f"softmax with temperature {num(s['T'])}, logits [{_logits(s)}]",
    lambda r, s: f"explain sampling temperature in llms, T={num(s['T'])}",
    lambda r, s: f"why does lowering temperature make outputs deterministic? logits {_logits(s)}, T {num(s['T'])}",
]


def softmax_entropy(r, s):
    if s["entropy"]:
        return None
    t = copy_state(s)
    t["entropy"] = True
    return pick(r, "add entropy", "show how uncertain it is"), t


register(Family("softmax", "concepts", softmax_sample, softmax_render, SOFTMAX_Q, [softmax_entropy], 0.9))


# --- activation functions -----------------------------------------------------------------

ACTS = ["relu", "leaky_relu", "gelu", "silu", "sigmoid", "tanh"]
ACT_EXPR = {
    "relu": "max(0, {x})",
    "leaky_relu": "max(0.01 * {x}, {x})",
    "gelu": "{x} / (1 + exp(-1.702 * {x}))",
    "silu": "{x} / (1 + exp(-{x}))",
    "sigmoid": "1 / (1 + exp(-{x}))",
    "tanh": "2 / (1 + exp(-2 * {x})) - 1",
}


def act_chain(x):
    expr = ACT_EXPR["tanh"].format(x=x)
    for name in reversed(ACTS[:-1]):
        expr = f'if(act == "{name}", {ACT_EXPR[name].format(x=x)}, {expr})'
    return expr


def act_sample(r):
    return {"act": r.choice(ACTS), "x0": r.choice([-2, -1, 0.5, 1, 2])}


def act_render(s):
    return [
        header(s, "activation", "Activation functions", "wave", "blue"),
        select("act", "Function", ACTS, s["act"]),
        slider("x0", "Input", -5, 5, 0.1, s["x0"]),
        stat("y0", "Output", act_chain("x0"), None, "0.000"),
        line("curve", "Output by input", -5, 5, act_chain("x")),
        note("GELU uses the sigmoid approximation x times sigmoid(1.702 x)."),
    ]


ACT_Q = [
    lambda r, s: f"what does {s['act']} look like? input {num(s['x0'])}",
    lambda r, s: f"compare activation functions, start with {s['act']}",
    lambda r, s: f"plot {s['act']} and its value at {num(s['x0'])}",
    lambda r, s: f"relu vs gelu vs silu, show {s['act']} first",
]

register(Family("activation", "concepts", act_sample, act_render, ACT_Q, [], 0.6))


# --- gradient descent on a parabola -----------------------------------------------------


def gd_sample(r):
    return {"lr": r.choice([0.01, 0.05, 0.1, 0.3, 0.4, 0.7, 0.9, 1.05]), "start": r.choice([8, 5, -6, 9])}


def gd_render(s):
    return [
        header(s, "descent", "Gradient descent", "chart", "green"),
        slider("lr", "Learning rate", 0.01, 1.2, 0.01, s["lr"]),
        slider("start", "Starting point", -10, 10, 0.5, s["start"]),
        stat("factor", "Each step multiplies the error by", "abs(1 - 2 * lr)", "x", "0.00"),
        stat("after", "Loss after 20 steps", "start^2 * abs(1 - 2 * lr)^40", None, "0.0000"),
        line("loss", "Loss by step", 0, 30, "start^2 * abs(1 - 2 * lr)^(2 * x)"),
        note("Loss is x squared, so the gradient is 2x. Above a learning rate of 1 every step overshoots and the loss grows."),
    ]


GD_Q = [
    lambda r, s: f"why does training diverge when the learning rate is too high? try lr {num(s['lr'])}",
    lambda r, s: f"gradient descent on x^2 with learning rate {num(s['lr'])} starting at {num(s['start'])}",
    lambda r, s: f"learning rate too big vs too small, interactive, lr={num(s['lr'])}",
    lambda r, s: f"my loss explodes, show me what lr {num(s['lr'])} does",
]

register(Family("descent", "concepts", gd_sample, gd_render, GD_Q, [], 0.7))


# --- cosine similarity -------------------------------------------------------------------


def cos_sample(r):
    pairs = [([1, 2, 3], [2, 4, 6]), ([1, 0, 0], [0, 1, 0]), ([0.2, 0.8, 0.1, 0.4], [0.3, 0.7, 0.0, 0.5]),
             ([1, -1, 2], [-1, 1, -2]), ([3, 1, 0, 2], [1, 1, 1, 1])]
    a, b = r.choice(pairs)
    return {"a": a, "b": b}


def cos_render(s):
    return [
        header(s, "cosine", "Cosine similarity", "target", "purple"),
        listed("a", "Vector A", s["a"]),
        listed("b", "Vector B", s["b"]),
        stat("cos", "Cosine similarity", "sum(a * b) / (sqrt(sum(a * a)) * sqrt(sum(b * b)))", None, "0.000"),
        stat("dot", "Dot product", "sum(a * b)", None, "0.00"),
        bar("parts", "Elementwise products", "a * b", None, None, "0.00"),
        note("1 means same direction, 0 unrelated, -1 opposite. Length does not matter, only direction."),
    ]


def _vec(v):
    return "[" + ", ".join(num(x) for x in v) + "]"


COS_Q = [
    lambda r, s: f"cosine similarity between {_vec(s['a'])} and {_vec(s['b'])}",
    lambda r, s: f"how similar are these embeddings? a={_vec(s['a'])} b={_vec(s['b'])}",
    lambda r, s: f"explain cosine similarity with {_vec(s['a'])} vs {_vec(s['b'])}",
    lambda r, s: f"dot product vs cosine for {_vec(s['a'])} and {_vec(s['b'])}",
]

register(Family("cosine", "concepts", cos_sample, cos_render, COS_Q, [], 0.5))


# --- attention scaling ------------------------------------------------------------------


def attn_sample(r):
    return {"d": r.choice([16, 64, 128, 256]), "scores": r.choice([[12, 8, 4, 0], [20, 15, 10, 5], [6, 5, 4, 3, 2]])}


def attn_render(s):
    return [
        header(s, "attn_scale", "Why attention divides by sqrt(d)", "flame", "orange"),
        select("d", "Head dimension", [16, 32, 64, 128, 256], s["d"]),
        listed("scores", "Raw dot products", s["scores"]),
        let("scaled", "softmax(scores / sqrt(d))"),
        let("raw", "softmax(scores)"),
        bar("with_scale", "Attention weights, scaled", "scaled", "scores", None, "0.00"),
        bar("without", "Attention weights, unscaled", "raw", "scores", None, "0.00"),
        stat("top_scaled", "Top weight, scaled", "max(scaled)", None, "0.00"),
        stat("top_raw", "Top weight, unscaled", "max(raw)", None, "0.00"),
        note("Dot products grow with the head dimension. Unscaled, softmax saturates and gradients vanish."),
    ]


ATTN_Q = [
    lambda r, s: f"why divide by sqrt(d_k) in attention? d={s['d']}, scores {', '.join(num(x) for x in s['scores'])}",
    lambda r, s: f"scaled dot product attention intuition, head dim {s['d']}",
    lambda r, s: f"what happens to softmax without the 1/sqrt(d) scale, d_k={s['d']}",
    lambda r, s: f"attention temperature sqrt({s['d']}), raw scores {', '.join(num(x) for x in s['scores'])}",
]

register(Family("attn_scale", "concepts", attn_sample, attn_render, ATTN_Q, [], 0.5))

