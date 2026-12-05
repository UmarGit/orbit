"""Inference and serving: latency, decode speed, cost, speculative decoding, quantization, context budgets."""

from core import (Family, bar, billions, copy_state, header, k, let, line, note, num, number, pick, preset, register,
                  select, slider, stat, strings)


# --- generation latency ------------------------------------------------------------


def latency_sample(r):
    return {"tokens": r.choice([100, 250, 500, 1000, 2000, 4000]), "tps": r.choice([15, 30, 50, 80, 120, 200]),
            "ttft": r.choice([0.1, 0.2, 0.4, 0.8, 1.5]), "prompt": r.choice([None, None, 1000, 4000, 16000]),
            "prefill": r.choice([2000, 5000, 10000])}


def latency_render(s):
    lines = [
        header(s, "latency", "Response time", "clock", "graphite"),
        slider("tokens", "Output tokens", 10, 8000, 10, s["tokens"]),
        slider("tps", "Decode speed", 1, 500, 1, s["tps"], "tok/s"),
    ]
    if s["prompt"]:
        lines += [slider("prompt", "Prompt tokens", 0, 128000, 500, s["prompt"]),
                  number("prefill", "Prefill speed", s["prefill"], "tok/s"),
                  let("first", "prompt / prefill")]
    else:
        lines += [number("ttft", "Time to first token", s["ttft"], "s"), let("first", "ttft")]
    lines += [
        stat("total", "Total time", "first + tokens / tps", "s", "0.0"),
        stat("first_shown", "Waiting before the first token", "first", "s", "0.00"),
        line("by_tps", "Total time by decode speed, s", 1, 500, "first + tokens / x"),
        note("Assumes a steady decode speed. Real speed drops a little as the context grows."),
    ]
    return lines


def _prompt(r, s):
    return f", prompt is {k(r, s['prompt'])} tokens and prefill runs at {k(r, s['prefill'])} tok/s" if s["prompt"] else \
        f", {num(s['ttft'])}s to first token"


LATENCY_Q = [
    lambda r, s: f"how long to generate {s['tokens']} tokens at {s['tps']} tok/s{_prompt(r, s)}",
    lambda r, s: f"response latency for a {s['tokens']} token answer, decode {s['tps']} tokens per second{_prompt(r, s)}",
    lambda r, s: f"users wait how long? {s['tps']} tok/s, answers around {s['tokens']} tokens{_prompt(r, s)}",
    lambda r, s: f"end to end time: output {s['tokens']}, speed {s['tps']} t/s{_prompt(r, s)}",
    lambda r, s: f"is {s['tps']} tokens/s fast enough for {s['tokens']}-token responses{_prompt(r, s)}",
]

register(Family("latency", "serving", latency_sample, latency_render, LATENCY_Q, [], 1.0, [("total", "tps")]))


# --- memory-bandwidth bound decode ----------------------------------------------------


# Published memory bandwidth, GB/s.
HARDWARE = {"T4": 320, "L4": 300, "RTX 3090": 936, "RTX 4090": 1008, "A100 80GB": 2039, "H100 SXM": 3350}


def decode_sample(r):
    compare = sorted(r.sample(list(HARDWARE), 3), key=HARDWARE.get) if r.random() < 0.25 else None
    bandwidth = HARDWARE[compare[0]] if compare else r.choice([100, 200, 300, 450, 900, 1000, 2000, 3350])
    return {"params": r.choice([1, 3, 7, 8, 13, 34, 70]), "bits": r.choice([16, 8, 4]), "bandwidth": bandwidth,
            "compare": compare}


def _hw_id(name):
    return name.lower().replace(" ", "_")


def decode_render(s):
    return [
        header(s, "decode", "Decode speed limit", "clock", "orange"),
        slider("params", "Parameters", 0.1, 80, 0.1, s["params"], "B"),
        select("bits", "Weight bits", [16, 8, 4], s["bits"]),
        number("bandwidth", "Memory bandwidth", s["bandwidth"], "GB/s"),
        *[preset(_hw_id(n), n, {"bandwidth": HARDWARE[n]}) for n in s.get("compare") or []],
        let("weights", "params * bits / 8"),
        stat("tps", "Upper bound, batch 1", "bandwidth / weights", "tok/s", "0"),
        stat("ms", "Time per token", "weights / bandwidth * 1000", "ms", "0.0"),
        line("by_size", "Upper bound by model size, tok/s", 0.5, 80, "bandwidth / (x * bits / 8)"),
        note("At batch size 1 every token reads all weights once, so bandwidth sets the ceiling."),
    ]


def _hw(r, s):
    if not s.get("compare"):
        return f"{s['bandwidth']} GB/s"
    return pick(r, " vs ".join(s["compare"]), ", ".join(s["compare"][:-1]) + " or " + s["compare"][-1])


DECODE_Q = [
    lambda r, s: f"tokens per second for {billions(r, s['params'])} at {s['bits']} bit on {_hw(r, s)}",
    lambda r, s: f"max tokens per second for a {billions(r, s['params'])} model at {s['bits']}-bit with {s['bandwidth']} GB/s memory bandwidth",
    lambda r, s: f"why is my {billions(r, s['params'])} model slow? {s['bandwidth']} GB/s bandwidth, {s['bits']} bit weights",
    lambda r, s: f"memory bound decode speed, {billions(r, s['params'])} params, int{s['bits']}, {s['bandwidth']}GB/s",
    lambda r, s: f"how fast can a {s['bandwidth']} GB/s machine run {billions(r, s['params'])} in {s['bits']} bits",
]

register(Family("decode", "serving", decode_sample, decode_render, DECODE_Q, [], 0.9, [("tps", "params")]))


# --- token cost ---------------------------------------------------------------------------


def cost_sample(r):
    return {"requests": r.choice([100, 1000, 5000, 20000, 100000]), "inp": r.choice([300, 800, 2000, 6000]),
            "out": r.choice([100, 300, 600, 1500]), "pin": r.choice([0.15, 0.5, 1, 2.5, 3]),
            "pout": r.choice([0.6, 2, 4, 10, 15]), "days": r.choice([30, 30, 7, 365])}


def cost_render(s):
    return [
        header(s, "token_cost", "API cost", "coin", "yellow"),
        slider("requests", "Requests per day", 10, 200000, 10, s["requests"]),
        number("inp", "Input tokens per request", s["inp"]),
        number("out", "Output tokens per request", s["out"]),
        number("pin", "Input price per million", s["pin"], "USD"),
        number("pout", "Output price per million", s["pout"], "USD"),
        number("days", "Days", s["days"]),
        let("daily", "requests * (inp * pin + out * pout) / 1e6"),
        stat("per_day", "Per day", "daily", "USD", "0.00"),
        stat("period", "Over the period", "daily * days", "USD", "0"),
        stat("per_request", "Per request", "(inp * pin + out * pout) / 1e6 * 100", "cents", "0.000"),
        bar("split", "Daily cost split, USD", "[requests * inp * pin / 1e6, requests * out * pout / 1e6]",
            strings("Input", "Output"), None, "0.00"),
        line("out_share", "Output share of the bill by output length, %", 10, 4000, "x * pout / (inp * pin + x * pout) * 100"),
        note("Prices as entered. Check your provider for current rates."),
    ]


COST_Q = [
    lambda r, s: f"api cost for {k(r, s['requests'])} requests a day, {s['inp']} input and {s['out']} output tokens each, ${num(s['pin'])}/M in and ${num(s['pout'])}/M out, over {s['days']} days",
    lambda r, s: f"monthly llm bill: {k(r, s['requests'])} calls/day, prompt {s['inp']} tokens, completion {s['out']}, pricing {num(s['pin'])} / {num(s['pout'])} usd per million{', for ' + str(s['days']) + ' days' if s['days'] != 30 else ''}",
    lambda r, s: f"how much will {k(r, s['requests'])} daily requests cost at ${num(s['pin'])} input and ${num(s['pout'])} output per 1M tokens ({s['inp']} in / {s['out']} out), {s['days']} days",
    lambda r, s: f"budget: {s['days']} days, {k(r, s['requests'])} req/day, avg {s['inp']} in + {s['out']} out tokens, rates {num(s['pin'])} and {num(s['pout'])} $/M",
]

register(Family("token_cost", "serving", cost_sample, cost_render, COST_Q, [], 1.0, [("period", "requests")]))


# --- speculative decoding -----------------------------------------------------------------


def spec_sample(r):
    return {"alpha": r.choice([0.5, 0.6, 0.7, 0.8, 0.9]), "gamma": r.choice([2, 3, 4, 5, 8]), "c": r.choice([0.05, 0.1, 0.2, 0.3])}


def spec_render(s):
    return [
        header(s, "speculative", "Speculative decoding", "wave", "green"),
        slider("alpha", "Acceptance rate", 0.05, 0.99, 0.01, s["alpha"]),
        slider("gamma", "Draft tokens per step", 1, 16, 1, s["gamma"]),
        slider("c", "Draft cost vs target", 0.01, 1, 0.01, s["c"]),
        stat("tokens", "Tokens per target step", "(1 - alpha^(gamma + 1)) / (1 - alpha)", None, "0.00"),
        stat("speedup", "Expected speedup", "(1 - alpha^(gamma + 1)) / ((1 - alpha) * (gamma * c + 1))", "x", "0.00"),
        line("by_gamma", "Speedup by draft length", 1, 16, "(1 - alpha^(x + 1)) / ((1 - alpha) * (x * c + 1))"),
        note("Leviathan et al. 2023. Assumes each draft token is accepted independently."),
    ]


SPEC_Q = [
    lambda r, s: f"speculative decoding speedup with acceptance rate {num(s['alpha'])}, {s['gamma']} draft tokens, draft model costs {num(s['c'])} of the target",
    lambda r, s: f"is speculative decoding worth it? alpha {num(s['alpha'])}, gamma {s['gamma']}, c {num(s['c'])}",
    lambda r, s: f"how many draft tokens should i use? acceptance {num(s['alpha'])}, draft cost ratio {num(s['c'])}, now {s['gamma']}",
    lambda r, s: f"expected tokens per step for draft length {s['gamma']} and acceptance {num(s['alpha'])} (draft is {num(s['c'])}x the cost)",
]

register(Family("speculative", "serving", spec_sample, spec_render, SPEC_Q, [], 0.7, [("tokens", "alpha")]))


# --- quantization error -------------------------------------------------------------------


def quant_sample(r):
    return {"bits": r.choice([2, 3, 4, 4, 8]), "range": r.choice([1, 2, 6, 10])}


def quant_render(s):
    return [
        header(s, "quant_error", "Quantization error", "target", "pink"),
        slider("bits", "Bits", 1, 16, 1, s["bits"]),
        slider("range", "Value range", 0.1, 20, 0.1, s["range"]),
        stat("levels", "Levels", "2^bits", None, "0"),
        stat("step", "Step size", "range / (2^bits - 1)", None, "0.0000"),
        stat("max_err", "Worst rounding error", "range / (2^bits - 1) / 2", None, "0.0000"),
        stat("rms", "Typical error, RMS", "range / (2^bits - 1) / sqrt(12)", None, "0.0000"),
        line("by_bits", "Worst error by bits", 1, 16, "range / (2^x - 1) / 2"),
        note("Uniform quantization over one range. Outliers stretch the range, so per-group scales help."),
    ]


QUANT_Q = [
    lambda r, s: f"how much precision do i lose with {s['bits']}-bit quantization of values in a range of {num(s['range'])}",
    lambda r, s: f"int{s['bits']} rounding error for weights spanning {num(s['range'])}",
    lambda r, s: f"why do outliers hurt quantization? {s['bits']} bits, range {num(s['range'])}",
    lambda r, s: f"quantization step size and error: bits={s['bits']}, range={num(s['range'])}",
]

register(Family("quant_error", "serving", quant_sample, quant_render, QUANT_Q, [], 0.6, [("rms", "range")]))


# --- RAG context budget -----------------------------------------------------------------


def rag_sample(r):
    return {"window": r.choice([4096, 8192, 16384, 32768, 128000]), "system": r.choice([200, 500, 1000]),
            "chunk": r.choice([256, 512, 800, 1000]), "top_k": r.choice([3, 5, 8, 10, 20]),
            "question": r.choice([50, 100, 300]), "answer": r.choice([256, 512, 1024])}


def rag_render(s):
    return [
        header(s, "rag_budget", "RAG context budget", "database", "blue"),
        number("window", "Context window", s["window"], "tokens"),
        number("system", "System prompt", s["system"], "tokens"),
        slider("chunk", "Chunk size", 64, 4000, 16, s["chunk"], "tokens"),
        slider("top_k", "Retrieved chunks", 1, 50, 1, s["top_k"]),
        number("question", "Question", s["question"], "tokens"),
        number("answer", "Reserved for the answer", s["answer"], "tokens"),
        let("used", "system + chunk * top_k + question + answer"),
        stat("left", "Tokens left", "window - used", None, "0"),
        stat("share", "Share used by chunks", "chunk * top_k / window * 100", "%", "0.0"),
        stat("max_k", "Most chunks that fit", "floor((window - system - question - answer) / chunk)", None, "0"),
        bar("split", "Context split, tokens", "[system, chunk * top_k, question, answer, max(0, window - used)]",
            strings("System", "Chunks", "Question", "Answer", "Free"), None, "0"),
        line("k_by_chunk", "Most chunks that fit by chunk size", 64, 4000, "floor((window - system - question - answer) / x)"),
        note("Negative tokens left means the prompt will not fit."),
    ]


RAG_Q = [
    lambda r, s: f"rag budget: {k(r, s['window'])} context, chunks of {s['chunk']} tokens, top_k={s['top_k']}, system prompt {s['system']}, reserve {s['answer']} for the answer",
    lambda r, s: f"how many {s['chunk']}-token chunks can i stuff into a {k(r, s['window'])} window? system {s['system']}, question ~{s['question']}, answer {s['answer']}, currently k={s['top_k']}",
    lambda r, s: f"chunk_size={s['chunk']}\ntop_k={s['top_k']}\nmax_context={s['window']}\nsystem_prompt_tokens={s['system']}\nmax_new_tokens={s['answer']}\ndoes it fit?",
    lambda r, s: f"is top k {s['top_k']} with {s['chunk']} token chunks too much for {k(r, s['window'])} context (system {s['system']}, answer {s['answer']})",
]

register(Family("rag_budget", "serving", rag_sample, rag_render, RAG_Q, [], 0.8, [("share", "chunk")]))


# --- embedding storage --------------------------------------------------------------------


def emb_sample(r):
    return {"vectors": r.choice([0.1, 1, 5, 10, 50, 100]), "dims": r.choice([384, 768, 1024, 1536, 3072]),
            "dtype": r.choice(["float32", "float32", "float16", "int8", "binary"])}


def emb_render(s):
    return [
        header(s, "embeddings", "Vector storage", "database", "purple"),
        slider("vectors", "Vectors", 0.01, 1000, 0.01, s["vectors"], "M"),
        select("dims", "Dimensions", [256, 384, 512, 768, 1024, 1536, 3072], s["dims"]),
        select("dtype", "Stored as", ["float32", "float16", "int8", "binary"], s["dtype"]),
        let("bytes", 'if(dtype == "float32", 4, if(dtype == "float16", 2, if(dtype == "int8", 1, 0.125)))'),
        stat("size", "Raw vectors", "vectors * 1e6 * dims * bytes / 1e9", "GB", "0.00"),
        stat("per_vector", "Per vector", "dims * bytes", "bytes", "0"),
        bar("by_type", "Size by storage type, GB", "vectors * 1e6 * dims * [4, 2, 1, 0.125] / 1e9",
            strings("float32", "float16", "int8", "binary"), None, "0.00"),
        note("Raw vectors only. Index structures such as HNSW graphs add more on top."),
    ]


EMB_Q = [
    lambda r, s: f"how much storage for {num(s['vectors'])}M embeddings of dimension {s['dims']} in {s['dtype']}",
    lambda r, s: f"vector db sizing: {num(s['vectors'])} million vectors, {s['dims']} dims, {s['dtype']}",
    lambda r, s: f"memory for {num(s['vectors'])}M x {s['dims']} {s['dtype']} embeddings",
    lambda r, s: f"should i quantize my embeddings? {num(s['vectors'])}M vectors, {s['dims']}-d, now {s['dtype']}",
]

register(Family("embeddings", "serving", emb_sample, emb_render, EMB_Q, [], 0.7, [("size", "vectors")]))

