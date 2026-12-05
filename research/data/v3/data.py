"""Datasets: tokens, splits, imbalance, duplicates, epochs from a token budget."""

from core import Family, bar, dots, header, k, let, line, note, num, number, register, say, slider, stat, strings


# --- token count -------------------------------------------------------------------


def tokens_sample(r):
    return {"docs": r.choice([1000, 10000, 50000, 200000, 1000000]), "words": r.choice([200, 500, 800, 1500, 3000]),
            "epochs": r.choice([1, 1, 2, 3])}


def tokens_render(s):
    return [
        header(s, "token_count", "Dataset tokens", "database", "graphite"),
        number("docs", "Documents", s["docs"]),
        slider("words", "Words per document", 10, 10000, 10, s["words"]),
        slider("ratio", "Tokens per word", 1, 2, 0.01, 1.33),
        slider("epochs", "Epochs", 1, 10, 1, s["epochs"]),
        let("tokens", "docs * words * ratio"),
        stat("total", "Dataset tokens", "tokens / 1e6", "M", "0.0"),
        stat("seen", "Tokens seen in training", "tokens * epochs / 1e6", "M", "0.0"),
        bar("parts", "Tokens, M", "[tokens, tokens * epochs] / 1e6", strings("In the dataset", "Seen in training"), None, "0.0"),
        note("About 1.33 tokens per English word is a rule of thumb. Count with your own tokenizer."),
    ]


TOKENS_Q = [
    lambda r, s: f"how many tokens is {k(r, s['docs'])} documents of about {s['words']} words, trained for {s['epochs']} epochs",
    lambda r, s: f"token count for my dataset: {k(r, s['docs'])} docs, avg {s['words']} words each{', ' + str(s['epochs']) + ' epochs' if s['epochs'] > 1 else ''}",
    lambda r, s: f"words to tokens: {k(r, s['docs'])} articles x {s['words']} words",
    lambda r, s: f"estimate tokens for {k(r, s['docs'])} examples averaging {s['words']} words, {s['epochs']} epoch(s)",
]

register(Family("token_count", "data", tokens_sample, tokens_render, TOKENS_Q, [], 0.8, [("seen", "words")]))


# --- train / val / test split ---------------------------------------------------------


def split_sample(r):
    train = r.choice([70, 80, 80, 90, 95])
    return {"total": r.choice([1000, 5000, 20000, 100000]), "train": train, "val": r.choice([5, 10]) if train < 95 else 3}


def split_render(s):
    return [
        header(s, "split", "Train, validation and test", "database", "blue"),
        number("total", "Examples", s["total"]),
        slider("train", "Train share", 50, 98, 1, s["train"], "%"),
        slider("val", "Validation share", 1, 25, 1, s["val"], "%"),
        stat("n_train", "Train", "floor(total * train / 100)", None, "0"),
        stat("n_val", "Validation", "floor(total * val / 100)", None, "0"),
        stat("n_test", "Test", "total - floor(total * train / 100) - floor(total * val / 100)", None, "0"),
        bar("parts", "Examples per split", "[floor(total * train / 100), floor(total * val / 100), total - floor(total * train / 100) - floor(total * val / 100)]",
            strings("Train", "Validation", "Test"), None, "0"),
        note("Split before any deduplication or augmentation to avoid leakage between sets."),
    ]


SPLIT_Q = [
    lambda r, s: f"split {k(r, s['total'])} examples {s['train']}/{s['val']}/{100 - s['train'] - s['val']}",
    lambda r, s: f"how many examples in each split? {s['total']} total, train {s['train']}%, val {s['val']}%",
    lambda r, s: f"train_test_split with {k(r, s['total'])} rows, {s['train']}% train and {s['val']}% validation, rest test",
    lambda r, s: f"is a {s['train']}/{s['val']}/{100 - s['train'] - s['val']} split ok for {k(r, s['total'])} samples",
]

register(Family("split", "data", split_sample, split_render, SPLIT_Q, [], 0.6))


# --- class imbalance -------------------------------------------------------------------


def imb_sample(r):
    return {"total": r.choice([1000, 10000, 50000, 200000]), "pos": r.choice([0.5, 1, 2, 5, 10, 30])}


def imb_render(s):
    return [
        header(s, "imbalance", "Class imbalance", "target", "orange"),
        number("total", "Examples", s["total"]),
        slider("pos", "Positive share", 0.1, 50, 0.1, s["pos"], "%"),
        stat("positives", "Positives", "round(total * pos / 100)", None, "0"),
        stat("baseline", "Accuracy of always saying no", "100 - pos", "%", "0.0"),
        stat("weight", "Positive class weight", "(100 - pos) / pos", "x", "0.0"),
        bar("counts", "Examples per class", "[round(total * pos / 100), total - round(total * pos / 100)]",
            strings("Positive", "Negative"), None, "0"),
        line("weight_curve", "Positive class weight by positive share", 0.1, 50, "(100 - x) / x"),
        dots("pos_dots", "Positives, out of 100 examples", "pos"),
        say("plain", "A model that always says no is right {100 - pos}% of the time and finds none of the positives.", "0.0"),
        note("With rare positives, accuracy looks great for a useless model. Track precision and recall."),
    ]


IMB_Q = [
    lambda r, s: f"only {s['pos']}% of my {k(r, s['total'])} examples are positive, what does that do to accuracy",
    lambda r, s: f"class weights for {s['pos']}% positives in {s['total']} samples",
    lambda r, s: f"my model is {num(100 - s['pos'])}% accurate but useless? positives are {s['pos']}% of {k(r, s['total'])}",
    lambda r, s: f"imbalanced dataset: {k(r, s['total'])} rows, {s['pos']} percent positive class",
]

register(Family("imbalance", "data", imb_sample, imb_render, IMB_Q, [], 0.7, [("weight", "pos")]))


# --- duplicates ----------------------------------------------------------------------------


def dup_sample(r):
    return {"total": r.choice([10000, 100000, 1000000, 5000000]), "dup": r.choice([2, 5, 10, 20, 35]), "epochs": r.choice([1, 2, 3])}


def dup_render(s):
    return [
        header(s, "dedup", "Duplicates in the data", "database", "pink"),
        number("total", "Examples", s["total"]),
        slider("dup", "Duplicates", 0, 90, 0.5, s["dup"], "%"),
        slider("epochs", "Epochs", 1, 10, 1, s["epochs"]),
        stat("unique", "Unique examples", "round(total * (1 - dup / 100))", None, "0"),
        stat("wasted", "Steps spent on repeats", "dup", "%", "0.0"),
        stat("effective", "Effective epochs on unique data", "epochs / (1 - dup / 100)", None, "0.00"),
        bar("parts", "Examples", "[round(total * (1 - dup / 100)), round(total * dup / 100)]", strings("Unique", "Duplicate"), None, "0"),
        line("by_dup", "Effective epochs by duplicate share", 0, 90, "epochs / (1 - x / 100)"),
        note("Repeated examples are seen several times per epoch and push the model toward memorizing them."),
    ]


DUP_Q = [
    lambda r, s: f"{s['dup']}% of my {k(r, s['total'])} examples are duplicates, how bad is it for {s['epochs']} epochs",
    lambda r, s: f"dedup impact: {k(r, s['total'])} rows with {s['dup']}% duplicates, {s['epochs']} epochs",
    lambda r, s: f"near-duplicate rate {s['dup']} percent in {k(r, s['total'])} samples, effective epochs?",
    lambda r, s: f"should i deduplicate? {s['dup']}% dupes, dataset {k(r, s['total'])}, training {s['epochs']} epochs",
]

register(Family("dedup", "data", dup_sample, dup_render, DUP_Q, [], 0.6))


# --- epochs from a token budget ------------------------------------------------------------


def budget_sample(r):
    return {"data": r.choice([0.1, 0.5, 1, 5, 20, 100]), "budget": r.choice([1, 2, 10, 50, 300])}


def budget_render(s):
    return [
        header(s, "token_budget", "Epochs from a token budget", "database", "green"),
        slider("data", "Dataset size", 0.01, 500, 0.01, s["data"], "B tokens"),
        slider("budget", "Training budget", 0.1, 2000, 0.1, s["budget"], "B tokens"),
        stat("epochs", "Epochs", "budget / data", None, "0.00"),
        stat("repeat", "Times each token is seen", "ceil(budget / data)", None, "0"),
        line("by_data", "Epochs by dataset size", 0.01, 500, "budget / x"),
        note("Muennighoff et al. 2023: up to about four epochs, repeated tokens are nearly as useful as fresh ones."),
    ]


BUDGET_Q = [
    lambda r, s: f"i have {num(s['data'])}B tokens of data and a budget of {num(s['budget'])}B tokens, how many epochs",
    lambda r, s: f"train on {num(s['budget'])} billion tokens with a {num(s['data'])}B token dataset: repeats?",
    lambda r, s: f"how many times will the model see each token? dataset {num(s['data'])}B, budget {num(s['budget'])}B",
    lambda r, s: f"epochs for token budget {num(s['budget'])}B over {num(s['data'])}B unique tokens",
]

register(Family("token_budget", "data", budget_sample, budget_render, BUDGET_Q, [], 0.5))
