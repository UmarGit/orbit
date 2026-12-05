"""Evaluation: metrics in plain words, uncertainty, comparisons, base rates."""

from core import (Family, bar, copy_state, dots, grid, header, heat, k, let, line, note, num, number, pick, register, say,
                  select, slider, stat, strings)


# --- confusion matrix metrics -------------------------------------------------------


def cm_sample(r):
    return {"tp": r.choice([40, 85, 120, 300, 900]), "fp": r.choice([3, 10, 25, 60, 150]), "fn": r.choice([5, 15, 30, 80]),
            "tn": r.choice([200, 800, 2000, 9000]), "spec": r.random() < 0.3}


def cm_render(s):
    lines = [
        header(s, "metrics", "Classifier metrics", "target", "pink", "l"),
        grid("cm", "Confusion matrix", ["Actual yes", "Actual no"], ["Predicted yes", "Predicted no"],
             [s["tp"], s["fn"], s["fp"], s["tn"]]),
        let("tp", "at(cm, 0)"),
        let("fn", "at(cm, 1)"),
        let("fp", "at(cm, 2)"),
        let("tn", "at(cm, 3)"),
        stat("precision", "Precision", "tp / (tp + fp)", None, "0.000"),
        stat("recall", "Recall", "tp / (tp + fn)", None, "0.000"),
        stat("f1", "F1", "2 * tp / (2 * tp + fp + fn)", None, "0.000"),
        stat("accuracy", "Accuracy", "(tp + tn) / (tp + fp + fn + tn)", None, "0.000"),
    ]
    if s["spec"]:
        lines.append(stat("specificity", "Specificity", "tn / (tn + fp)", None, "0.000"))
    lines += [
        heat("shares", "Share of all examples", "cm / sum(cm)", 2, "0.00"),
        say("plain", "Of every 100 flagged, about {round(precision * 100)} are real. Of every 100 real positives, it finds {round(recall * 100)}."),
    ]
    return lines


CM_Q = [
    lambda r, s: f"precision recall f1 for tp {s['tp']} fp {s['fp']} fn {s['fn']} tn {s['tn']}",
    lambda r, s: f"my classifier: {s['tp']} true positives, {s['fp']} false positives, {s['fn']} false negatives, {s['tn']} true negatives. how good is it in plain words",
    lambda r, s: f"confusion matrix [[{s['tn']}, {s['fp']}], [{s['fn']}, {s['tp']}]], explain the metrics",
    lambda r, s: f"              precision recall\nclass 1: tp={s['tp']} fp={s['fp']} fn={s['fn']} (tn={s['tn']})\nwhat do these numbers mean?",
    lambda r, s: f"compute metrics from tp={s['tp']}, fp={s['fp']}, fn={s['fn']}, tn={s['tn']}",
]


def cm_spec(r, s):
    if s["spec"]:
        return None
    t = copy_state(s)
    t["spec"] = True
    return pick(r, "add specificity", "also show the true negative rate"), t


register(Family("metrics", "evaluation", cm_sample, cm_render, CM_Q, [cm_spec], 1.1))


# --- accuracy with a confidence interval ---------------------------------------------


def ci_sample(r):
    return {"acc": r.choice([62, 75, 81, 88, 92, 97]), "n": r.choice([50, 100, 200, 500, 1000, 5000])}


def ci_render(s):
    return [
        header(s, "accuracy_ci", "Accuracy with error bars", "target", "pink"),
        slider("acc", "Measured accuracy", 0, 100, 0.1, s["acc"], "%"),
        slider("n", "Examples in the eval", 10, 10000, 10, s["n"]),
        let("p", "acc / 100"),
        let("margin", "1.96 * sqrt(p * (1 - p) / n) * 100"),
        dots("right", "Right answers, out of 100", "acc"),
        stat("plus_minus", "Margin, 95%", "margin", "points", "0.0"),
        stat("low", "Low end", "max(0, acc - margin)", "%", "0.0"),
        stat("high", "High end", "min(100, acc + margin)", "%", "0.0"),
        line("by_n", "Margin by eval size, points", 10, 10000, "1.96 * sqrt(p * (1 - p) / x) * 100"),
        note("Normal approximation. With fewer than about 30 errors or successes, prefer a Wilson interval."),
    ]


CI_Q = [
    lambda r, s: f"my model got {s['acc']}% on {s['n']} examples, how sure can i be",
    lambda r, s: f"confidence interval for accuracy {s['acc']}% with n={s['n']}",
    lambda r, s: f"eval: {round(s['acc'] * s['n'] / 100)}/{s['n']} correct. error bars?",
    lambda r, s: f"is {s['acc']}% accuracy on a {s['n']} example test set reliable",
    lambda r, s: f"accuracy {s['acc']} percent, {s['n']} samples, what's the margin of error",
]

register(Family("accuracy_ci", "evaluation", ci_sample, ci_render, CI_Q, [], 1.1, [("plus_minus", "acc")]))


# --- sample size -----------------------------------------------------------------------


def size_sample(r):
    return {"p": r.choice([50, 70, 80, 90, 95]), "margin": r.choice([1, 2, 3, 5]), "conf": r.choice([90, 95, 95, 99])}


def size_render(s):
    return [
        header(s, "sample_size", "Eval set size", "target", "orange"),
        slider("p", "Expected accuracy", 1, 99, 1, s["p"], "%"),
        slider("margin", "Margin you can accept", 0.5, 10, 0.5, s["margin"], "points"),
        select("conf", "Confidence", [90, 95, 99], s["conf"]),
        let("z", "if(conf == 90, 1.645, if(conf == 95, 1.96, 2.576))"),
        stat("n", "Examples needed", "ceil(z^2 * p * (100 - p) / margin^2)", None, "0"),
        line("by_margin", "Examples needed by margin", 0.5, 10, "z^2 * p * (100 - p) / x^2"),
        note("Halving the margin needs four times the examples."),
    ]


SIZE_Q = [
    lambda r, s: f"how many eval examples do i need to measure ~{s['p']}% accuracy within ±{s['margin']} points at {s['conf']}% confidence",
    lambda r, s: f"test set size for a margin of {s['margin']}%, accuracy around {s['p']}%, {s['conf']}% confidence",
    lambda r, s: f"how big should my benchmark be? want ±{s['margin']} pts, expect {s['p']}% acc",
    lambda r, s: f"sample size calculator: p={s['p']}%, margin {s['margin']}, confidence {s['conf']}",
]

register(Family("sample_size", "evaluation", size_sample, size_render, SIZE_Q, [], 0.8, [("n", "p")]))


# --- A/B comparison --------------------------------------------------------------------


def ab_sample(r):
    a = r.choice([70, 78, 82, 85, 90])
    return {"a": a, "b": a + r.choice([-2, 1, 1.5, 2, 3, 5]), "n": r.choice([100, 300, 500, 1000, 3000])}


def ab_render(s):
    return [
        header(s, "ab_test", "Is model B really better", "target", "green"),
        slider("a", "Model A accuracy", 0, 100, 0.1, s["a"], "%"),
        slider("b", "Model B accuracy", 0, 100, 0.1, s["b"], "%"),
        slider("n", "Examples per model", 10, 20000, 10, s["n"]),
        let("se", "sqrt((a / 100) * (1 - a / 100) / n + (b / 100) * (1 - b / 100) / n)"),
        stat("diff", "Difference", "b - a", "points", "0.0"),
        stat("z", "z score", "(b - a) / 100 / se", None, "0.00"),
        stat("needed", "Smallest difference that counts", "1.96 * se * 100", "points", "0.0"),
        bar("both", "Accuracy, %", "[a, b]", strings("Model A", "Model B"), None, "0.0"),
        line("z_by_n", "z score by eval size", 10, 20000,
             "(b - a) / 100 / sqrt((a / 100) * (1 - a / 100) / x + (b / 100) * (1 - b / 100) / x)"),
        note("Two-proportion z test on separate samples. Above 1.96 is significant at 95%, two-sided."),
    ]


AB_Q = [
    lambda r, s: f"model A gets {s['a']}%, model B {s['b']}%, on {s['n']} examples each. is B actually better?",
    lambda r, s: f"is a {num(round(s['b'] - s['a'], 1))} point improvement significant with n={s['n']}? ({s['a']}% vs {s['b']}%)",
    lambda r, s: f"baseline {s['a']}% accuracy, new checkpoint {s['b']}%, eval set {s['n']}. noise or real?",
    lambda r, s: f"compare two models: {s['a']} vs {s['b']} percent on {s['n']} samples",
]

register(Family("ab_test", "evaluation", ab_sample, ab_render, AB_Q, [], 0.9, [("diff", "b")]))


# --- base rates ------------------------------------------------------------------------


def base_sample(r):
    return {"recall": r.choice([80, 90, 95, 99]), "fpr": r.choice([0.5, 1, 2, 5, 10]), "prev": r.choice([0.1, 0.5, 1, 2, 5, 20])}


def base_render(s):
    return [
        header(s, "base_rate", "Precision and the base rate", "target", "orange"),
        slider("recall", "Recall", 1, 100, 0.5, s["recall"], "%"),
        slider("fpr", "False positive rate", 0.1, 50, 0.1, s["fpr"], "%"),
        slider("prev", "Positives in the data", 0.1, 50, 0.1, s["prev"], "%"),
        stat("precision", "Precision", "recall * prev / (recall * prev + fpr * (100 - prev)) * 100", "%", "0.0"),
        dots("real", "Real cases among 100 alerts", "precision"),
        say("plain", "Out of every 100 alerts, about {round(precision)} are real and {100 - round(precision)} are false alarms."),
        line("by_prev", "Precision by how common positives are, %", 0.1, 50,
             "recall * x / (recall * x + fpr * (100 - x)) * 100"),
        note("When positives are rare, even a small false positive rate floods the alerts."),
    ]


BASE_Q = [
    lambda r, s: f"my fraud model has {s['recall']}% recall and {s['fpr']}% false positive rate but only {s['prev']}% of transactions are fraud. why is precision so low",
    lambda r, s: f"precision when prevalence is {s['prev']}%, tpr {s['recall']}%, fpr {s['fpr']}%",
    lambda r, s: f"base rate fallacy demo: sensitivity {s['recall']}%, false alarm rate {s['fpr']}%, prevalence {s['prev']}%",
    lambda r, s: f"out of the alerts, how many are real? recall {s['recall']}, fpr {s['fpr']}, {s['prev']}% positives",
]

register(Family("base_rate", "evaluation", base_sample, base_render, BASE_Q, [], 0.9, [("precision", "fpr")]))


# --- F beta ---------------------------------------------------------------------------


def fbeta_sample(r):
    return {"p": r.choice([0.6, 0.7, 0.8, 0.9]), "rc": r.choice([0.5, 0.65, 0.75, 0.95]), "beta": r.choice([0.5, 1, 2])}


def fbeta_render(s):
    return [
        header(s, "fbeta", "F-beta score", "target", "purple"),
        slider("p", "Precision", 0.01, 1, 0.01, s["p"]),
        slider("rc", "Recall", 0.01, 1, 0.01, s["rc"]),
        slider("beta", "Beta", 0.1, 5, 0.1, s["beta"]),
        stat("f", "F-beta", "(1 + beta^2) * p * rc / (beta^2 * p + rc)", None, "0.000"),
        stat("f1", "F1 for reference", "2 * p * rc / (p + rc)", None, "0.000"),
        line("by_beta", "F-beta by beta", 0.1, 5, "(1 + x^2) * p * rc / (x^2 * p + rc)"),
        note("Beta above 1 weighs recall more, below 1 weighs precision more."),
    ]


FBETA_Q = [
    lambda r, s: f"f{num(s['beta'])} score for precision {num(s['p'])} and recall {num(s['rc'])}",
    lambda r, s: f"should i use f2 or f0.5? precision {num(s['p'])}, recall {num(s['rc'])}",
    lambda r, s: f"fbeta with beta={num(s['beta'])}, p={num(s['p'])}, r={num(s['rc'])}",
    lambda r, s: f"how does beta change the f score? precision {num(s['p'])}, recall {num(s['rc'])}, beta {num(s['beta'])}",
]

register(Family("fbeta", "evaluation", fbeta_sample, fbeta_render, FBETA_Q, [], 0.6))


# --- pass@k ----------------------------------------------------------------------------


def passk_sample(r):
    p = r.choice([2, 5, 10, 20, 35])
    return {"p": p, "k": r.choice([1, 5, 10, 20] + ([100] if p <= 5 else []))}


def passk_render(s):
    return [
        header(s, "pass_at_k", "pass@k", "target", "green"),
        slider("p", "Chance one sample passes", 0.1, 60, 0.1, s["p"], "%"),
        slider("k", "Samples", 1, 200, 1, s["k"]),
        stat("pass_k", "pass@k", "(1 - (1 - p / 100)^k) * 100", "%", "0.0"),
        stat("pass_1", "pass@1", "p", "%", "0.0"),
        say("plain", "With {k} tries, about {round(pass_k)} of every 100 problems get at least one passing sample."),
        line("by_k", "pass@k by samples, %", 1, 200, "(1 - (1 - p / 100)^x) * 100"),
        note("Treats samples as independent. Real samples are correlated, so this is optimistic."),
    ]


PASSK_Q = [
    lambda r, s: f"if pass@1 is {s['p']}%, what's pass@{s['k']}",
    lambda r, s: f"code model solves {s['p']}% of problems in one try. with {s['k']} samples?",
    lambda r, s: f"how does pass@k grow with k? per-sample success {s['p']}%, k={s['k']}",
    lambda r, s: f"pass at {s['k']} for a {s['p']} percent single-shot success rate",
]

register(Family("pass_at_k", "evaluation", passk_sample, passk_render, PASSK_Q, [], 0.6))

