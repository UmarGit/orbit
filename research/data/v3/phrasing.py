"""v3 phrasing: concept names per family and question frames without numbers.

A query like "what is label smoothing" carries no values, so it is answered with the
family's canonical state. The last alias of each family and the last frames are held
out for the test split, so the score measures unseen wording.
"""

from __future__ import annotations

import collections
import random

ALIASES: dict[str, list[str]] = {
    "batch": ["effective batch size", "gradient accumulation", "global batch size", "steps per epoch",
              "micro batch vs global batch", "batch size with accumulation"],
    "train_time": ["training time", "how long fine-tuning takes", "training ETA", "epochs to hours",
                   "time to train a model"],
    "schedule": ["learning rate schedule", "warmup and cosine decay", "lr warmup", "cosine annealing",
                 "learning rate decay"],
    "lr_scale": ["learning rate scaling with batch size", "the linear scaling rule", "sqrt lr scaling",
                 "changing lr when batch size grows"],
    "clip": ["gradient clipping", "clip_grad_norm", "max grad norm", "exploding gradients and clipping"],
    "adam": ["adam bias correction", "adam betas", "why adam needs bias correction", "adam moment estimates"],
    "ema": ["EMA of weights", "exponential moving average", "ema decay", "model averaging with ema"],
    "decay": ["weight decay", "adamw weight decay", "decoupled weight decay", "l2 regularization in adamw"],
    "dropout": ["dropout", "dropout rate", "inverted dropout scaling", "dropping units during training"],
    "smoothing": ["label smoothing", "soft targets", "label_smoothing in cross entropy", "smoothed labels"],
    "init_loss": ["loss at initialization", "expected starting loss", "ln of vocab size", "random guess loss",
                  "what loss a model starts at"],
    "perplexity": ["perplexity", "loss to perplexity", "bits per token", "perplexity vs cross entropy"],
    "weights": ["model weight memory", "VRAM for model weights", "quantization memory savings",
                "model size in GB", "fp16 vs int4 memory", "how big a model is in memory"],
    "finetune_mem": ["full fine-tuning memory", "optimizer state memory", "memory for training vs inference",
                     "bytes per parameter in training", "adam optimizer memory"],
    "zero": ["ZeRO sharding", "deepspeed zero stages", "FSDP memory per GPU", "zero-3", "sharded training memory"],
    "activations": ["activation memory", "activation checkpointing", "gradient checkpointing memory",
                    "why long sequences OOM in training", "recomputation"],
    "kvcache": ["KV cache", "kv cache memory", "grouped query attention memory", "context length memory cost",
                "key value cache size", "long context memory"],
    "lora": ["LoRA", "lora rank", "low rank adapters", "lora trainable parameters", "adapter size", "LoRA alpha"],
    "qlora": ["QLoRA", "4-bit fine-tuning", "qlora memory", "finetuning a quantized model"],
    "concurrency": ["serving concurrency", "how many users a GPU can serve", "max concurrent requests",
                    "vllm capacity planning"],
    "latency": ["response latency", "time to first token", "tokens per second and wait time",
                "generation latency", "end to end latency"],
    "decode": ["decode speed", "memory bandwidth bound decoding", "tokens per second limit",
               "why decoding is memory bound", "bandwidth and inference speed"],
    "token_cost": ["API cost", "LLM API pricing", "token pricing", "cost per request", "monthly LLM bill"],
    "speculative": ["speculative decoding", "draft model decoding", "draft tokens and acceptance rate",
                    "assisted generation"],
    "quant_error": ["quantization error", "rounding error in quantization", "int4 precision loss",
                    "quantization step size"],
    "rag_budget": ["RAG context budget", "chunk size and top k", "context window budget for retrieval",
                   "how many chunks fit in context"],
    "embeddings": ["vector storage size", "embedding storage", "vector database size", "embedding dimensions and storage",
                   "binary quantized embeddings"],
    "metrics": ["precision and recall", "confusion matrix", "F1 score", "classifier metrics",
                "true positives and false positives", "precision recall tradeoff"],
    "accuracy_ci": ["accuracy confidence interval", "error bars on accuracy", "margin of error for an eval",
                    "how noisy a benchmark score is"],
    "sample_size": ["eval set size", "how many test examples i need", "sample size for an eval",
                    "benchmark size and margin"],
    "ab_test": ["comparing two models", "is model B really better", "statistical significance of an eval",
                "two proportion z test", "a/b test for models"],
    "base_rate": ["the base rate fallacy", "precision with rare positives", "false alarms with rare events",
                  "prevalence and precision"],
    "fbeta": ["F-beta score", "f2 vs f0.5", "fbeta", "weighting recall over precision"],
    "pass_at_k": ["pass@k", "pass at k", "sampling k solutions", "best of k sampling for code"],
    "token_count": ["dataset token count", "tokens per word", "how many tokens is my dataset", "words to tokens"],
    "split": ["train validation test split", "data splits", "holdout set size", "train/val/test"],
    "imbalance": ["class imbalance", "imbalanced datasets", "class weights", "the accuracy paradox"],
    "dedup": ["duplicate data", "deduplication", "near duplicates in training data", "data repetition"],
    "token_budget": ["epochs from a token budget", "repeating data", "multi-epoch pretraining",
                     "data constrained scaling"],
    "chinchilla": ["chinchilla scaling", "compute optimal training", "tokens per parameter",
                   "the chinchilla ratio", "how much data a model needs"],
    "train_compute": ["pretraining compute", "6ND flops", "GPU hours for pretraining", "MFU and training time",
                      "how long pretraining takes"],
    "gpt_params": ["transformer parameter count", "where parameters live in a transformer",
                   "embedding vs attention parameters", "counting GPT parameters", "d_model and parameter count"],
    "scaling_law": ["scaling laws", "loss vs model size", "power law scaling", "irreducible loss"],
    "softmax": ["softmax temperature", "sampling temperature", "temperature in llms", "softmax",
                "logits to probabilities"],
    "activation": ["activation functions", "relu vs gelu", "silu", "nonlinearities", "gelu"],
    "descent": ["gradient descent", "learning rate too high", "divergence in gradient descent",
                "why training loss explodes"],
    "cosine": ["cosine similarity", "dot product vs cosine", "vector similarity", "embedding similarity"],
    "attn_scale": ["attention scaling", "why attention divides by sqrt d", "d_k scaling in attention",
                   "scaled dot product attention", "softmax saturation in attention"],
}

FRAMES = [
    "what is {a}", "explain {a}", "{a}", "how does {a} work", "{a} calculator", "help me understand {a}",
    "{a} explained simply", "show me {a}", "i don't get {a}", "{a} playground", "visualize {a}",
    "intuition for {a}", "teach me {a}", "what's {a} and why does it matter", "eli5 {a}", "make me a tool for {a}",
    "play with {a}", "{a} in plain words",
    # held out
    "walk me through {a}", "what should i know about {a}", "{a}, the basics", "make {a} click for me",
]
HELD_FRAMES = 4


def train_phrases(family: str) -> tuple[list[str], list[str]]:
    return ALIASES[family][:-1], FRAMES[:-HELD_FRAMES]


def test_phrase(rng: random.Random, family: str) -> str:
    aliases = ALIASES[family]
    if rng.random() < 0.5:
        return rng.choice(FRAMES).format(a=aliases[-1])
    return rng.choice(FRAMES[-HELD_FRAMES:]).format(a=rng.choice(aliases))


def train_phrase(rng: random.Random, family: str) -> str:
    aliases, frames = train_phrases(family)
    return rng.choice(frames).format(a=rng.choice(aliases))


def canonical(fam, tries: int = 300) -> dict:
    """The family's most common plain tool: the commonest header, then the fewest lines."""
    states = [fam.sample(random.Random(seed)) for seed in range(tries)]
    rendered = [[l for l in fam.render(s) if l] for s in states]
    heads = collections.Counter(lines[0] for lines in rendered)
    top = heads.most_common(1)[0][0]
    best = min((i for i, lines in enumerate(rendered) if lines[0] == top), key=lambda i: (len(rendered[i]), i))
    return states[best]
