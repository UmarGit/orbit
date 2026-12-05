"""Core of the v3 data generator: spec builders, phrasing, generic changes and diffs.

A family is a small parametric tool. `sample` draws a state (values from a
realistic question), `render` turns it into spec lines, `queries` phrase the
question, `changes` describe edits as a new state. Generic edits (set a value,
add a chart, remove a result, rename, recolor) work on any rendered spec.
"""

from __future__ import annotations

import copy
import math
import random
import re
from dataclasses import dataclass, field
from typing import Callable

Rng = random.Random
State = dict
Query = Callable[[Rng, State], str]
Change = Callable[[Rng, State], "tuple[str, State] | None"]

TINTS = ["graphite", "green", "orange", "purple", "pink", "blue", "yellow"]


@dataclass
class Family:
    name: str
    area: str
    sample: Callable[[Rng], State]
    render: Callable[[State], list[str]]
    queries: list[Query]
    changes: list[Change] = field(default_factory=list)
    weight: float = 1.0
    sweeps: list[tuple[str, str]] = field(default_factory=list)
    aliases: list[str] = field(default_factory=list)
    straight_ok: bool = False


FAMILIES: list[Family] = []


def register(family: Family) -> Family:
    assert family.name not in {f.name for f in FAMILIES}, family.name
    FAMILIES.append(family)
    return family


# ---------------------------------------------------------------- numbers


def num(x: float) -> str:
    if isinstance(x, bool):
        raise TypeError("bool is not a number")
    if float(x).is_integer() and abs(x) < 1e15:
        return str(int(x))
    text = f"{x:.6g}"
    if "e" in text:
        mantissa, exponent = text.split("e")
        return f"{mantissa}e{int(exponent)}"
    return text


def nice_ceil(x: float) -> float:
    if x <= 0:
        return 1
    magnitude = 10 ** math.floor(math.log10(x))
    for m in (1, 2, 2.5, 5, 10):
        if x <= m * magnitude:
            return m * magnitude
    return 10 * magnitude


def k(rng: Rng, n: int) -> str:
    """A count the way people type it: 50k, 50,000, 50000, 1.2M."""
    if n >= 1_000_000 and n % 100_000 == 0 and rng.random() < 0.6:
        return f"{num(n / 1_000_000)}M"
    if n >= 1000 and n % 1000 == 0 and rng.random() < 0.6:
        return f"{n // 1000}k"
    if n >= 10000 and rng.random() < 0.35:
        return f"{n:,}"
    return str(n)


def billions(rng: Rng, b: float) -> str:
    if b < 1:
        return f"{num(b * 1000)}M"
    return rng.choice([f"{num(b)}B", f"{num(b)}b", f"{num(b)} billion"])


def sci(rng: Rng, value: float) -> str:
    mantissa, exponent = f"{value:.2e}".split("e")
    mantissa = mantissa.rstrip("0").rstrip(".")
    forms = [f"{mantissa}e{int(exponent)}", f"{mantissa}e-{abs(int(exponent))}" if int(exponent) < 0 else mantissa]
    plain = f"{value:.8f}".rstrip("0").rstrip(".")
    if len(plain) <= 9:
        forms.append(plain)
    return rng.choice(forms)


def pct(rng: Rng, value: float) -> str:
    return rng.choice([f"{num(value)}%", f"{num(value)} %", f"{num(value)} percent"])


def pick(rng: Rng, *options):
    return rng.choice(options)


# ---------------------------------------------------------------- spec lines


def header(s: State, app_id: str, title: str, icon: str, tint: str, size: str = "m") -> str:
    return f'app {app_id} "{s.get("title", title)}" icon={icon} tint={s.get("tint", tint)} size={size}'


def unit_attr(unit: str | None) -> str:
    if not unit:
        return ""
    return f" unit={unit}" if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", unit) else f' unit="{unit}"'


def slider(id: str, label: str, lo: float, hi: float, step: float, value: float, unit: str | None = None) -> str:
    lo = min(lo, value)
    if value > hi:
        hi = nice_ceil(value * 1.25)
    return f'slider {id} "{label}" {num(lo)}..{num(hi)} step={num(step)} = {num(value)}{unit_attr(unit)}'


def number(id: str, label: str, value: float, unit: str | None = None) -> str:
    return f'number {id} "{label}" = {num(value)}{unit_attr(unit)}'


def select(id: str, label: str, options: list, value) -> str:
    shown = "|".join(str(o) for o in options)
    return f'select {id} "{label}" {shown} = {value}'


def toggle(id: str, label: str, on: bool) -> str:
    return f'toggle {id} "{label}" = {"on" if on else "off"}'


def listed(id: str, label: str, values: list[float]) -> str:
    return f'list {id} "{label}" = [{", ".join(num(v) for v in values)}]'


def let(id: str, expr: str) -> str:
    return f"let {id} = {expr}"


def stat(id: str, label: str, expr: str, unit: str | None = None, fmt: str | None = "0.00") -> str:
    tail = unit_attr(unit) + (f" format={fmt}" if fmt else "")
    return f'stat {id} "{label}" = {expr}{tail}'


def bar(id: str, label: str, expr: str, labels: str | None = None, unit: str | None = None, fmt: str | None = "0.00") -> str:
    tail = (f" labels={labels}" if labels else "") + unit_attr(unit) + (f" format={fmt}" if fmt else "")
    return f'bar {id} "{label}" = {expr}{tail}'


def strings(*items: str) -> str:
    return "[" + ", ".join(f'"{i}"' for i in items) + "]"


def line(id: str, label: str, lo: str | float, hi: str | float, y: str) -> str:
    lo = num(lo) if isinstance(lo, (int, float)) else lo
    hi = num(hi) if isinstance(hi, (int, float)) else hi
    return f'line {id} "{label}" x={lo}..{hi} y={y}'


def note(text: str) -> str:
    assert '"' not in text and len(text) <= 160, text
    return f'note "{text}"'


def suggest(text: str) -> str:
    assert '"' not in text and "{" not in text and len(text) <= 60, text
    return f'suggest "{text}"'


def option(value) -> str:
    text = str(value)
    return text if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*|-?[\d.]+", text) else f'"{text}"'


def preset(id: str, label: str, values: dict) -> str:
    pairs = " ".join(f"{k}={num(v) if isinstance(v, (int, float)) else option(v)}" for k, v in values.items())
    return f'preset {id} "{label}" {pairs}'


def flow(id: str, label: str, items: list[str]) -> str:
    return f'flow {id} "{label}" = {", ".join(items)}'


def check(id: str, label: str, condition: str, unit: str | None = None, fmt: str | None = "0.0") -> str:
    return f'check {id} "{label}" = {condition}' + unit_attr(unit) + (f" format={fmt}" if fmt else "")


def solve(id: str, label: str, goal: str, input_id: str, condition: str, unit: str | None = None,
          fmt: str | None = "0.0") -> str:
    tail = unit_attr(unit) + (f" format={fmt}" if fmt else "")
    return f'solve {id} "{label}" = {goal} {input_id} for {condition}{tail}'


def grid(id: str, label: str, rows: list[str], cols: list[str], values: list[float]) -> str:
    quoted = lambda items: "|".join(f'"{i}"' for i in items)
    return f'grid {id} "{label}" rows={quoted(rows)} cols={quoted(cols)} = [{", ".join(num(v) for v in values)}]'


def heat(id: str, label: str, expr: str, cols: int, fmt: str | None = "0.00") -> str:
    return f'heat {id} "{label}" = {expr} cols={cols}' + (f" format={fmt}" if fmt else "")


def say(id: str, sentence: str, fmt: str | None = None) -> str:
    assert '"' not in sentence and sentence.count("{") == sentence.count("}"), sentence
    return f'say {id} "{sentence}"' + (f" format={fmt}" if fmt else "")


def dots(id: str, label: str, expr: str) -> str:
    return f'dots {id} "{label}" = {expr}'


# ---------------------------------------------------------------- reading our own lines


LINE = re.compile(r'^(\w+) (\w+)(?: "([^"]*)")?(.*)$')


UNNAMED = ("note ", "suggest ")


def node_id(source: str) -> str | None:
    if source.startswith(UNNAMED):
        return None
    return source.split()[1]


def parse(lines: list[str]) -> dict[str, dict]:
    nodes = {}
    for source in lines:
        if source.startswith((*UNNAMED, "app ")):
            continue
        m = LINE.match(source)
        kind, id, label, rest = m.group(1), m.group(2), m.group(3), m.group(4)
        node = {"kind": kind, "id": id, "label": label, "line": source}
        if kind == "let":
            node["expr"] = source.split(" = ", 1)[1]
        elif kind in ("stat", "bar", "dots", "heat"):
            body = rest.split(" = ", 1)[1]
            node["expr"] = re.split(r" (?:labels|unit|format|cols)=", body)[0]
            node["unit"] = (re.search(r' unit=("[^"]*"|\S+)', body) or [None, None])[1]
        elif kind == "slider":
            lo, hi = re.match(r" (-?[\d.e+-]+)\.\.(-?[\d.e+-]+)", rest).groups()
            node.update(lo=float(lo), hi=float(hi), step=float(re.search(r"step=(\S+)", rest)[1]),
                        value=float(re.search(r" = (-?[\d.e+-]+)", rest)[1]),
                        unit=(re.search(r' unit=("[^"]*"|\S+)', rest) or [None, None])[1])
        elif kind == "number":
            node.update(value=float(re.search(r" = (-?[\d.e+-]+)", rest)[1]),
                        unit=(re.search(r' unit=("[^"]*"|\S+)', rest) or [None, None])[1])
        nodes[id] = node
    return nodes


def words(expr: str) -> set[str]:
    return set(re.findall(r"(?<![\w\"])[A-Za-z_]\w*", expr))


def expand(expr: str, nodes: dict[str, dict], depth: int = 0) -> str:
    """Inline lets and stats so an expression depends on inputs only."""
    if depth > 6:
        raise ValueError("too deep")

    def swap(m: re.Match) -> str:
        n = nodes.get(m.group(0))
        if n and n["kind"] in ("let", "stat"):
            return f"({expand(n['expr'], nodes, depth + 1)})"
        return m.group(0)

    return re.sub(r"(?<![\w\"])[A-Za-z_]\w*", swap, expr)


def depends_on(expr: str, input_id: str, nodes: dict[str, dict]) -> bool:
    return input_id in words(expand(expr, nodes))


def sweep(lines: list[str], stat_id: str, input_id: str, label: str | None = None, line_id: str | None = None) -> str | None:
    """A line chart of a result against one input, the rest held at their values."""
    nodes = parse(lines)
    s, i = nodes.get(stat_id), nodes.get(input_id)
    if not s or not i or i["kind"] != "slider" or "x" in nodes:
        return None
    expr = expand(s["expr"], nodes)
    if input_id not in words(expr) or len(expr) > 400:
        return None
    y = re.sub(rf"(?<![\w\"]){input_id}(?!\w)", "x", expr)
    label = label or f"{s['label']} by {i['label'].lower()}"
    return line(line_id or f"{stat_id}_by_{input_id}"[:32], label, i["lo"], i["hi"], y)


# ---------------------------------------------------------------- phrasing


OPENERS = ["", "", "", "", "", "hey, ", "quick question: ", "ok so ", "hmm, ", "can you show ", "help me understand ",
           "i want to see ", "visualize ", "explain "]
VERB_OPENERS = {"can you show ", "i want to see ", "visualize ", "explain ", "help me understand "}
QUESTION_WORDS = {"how", "what", "what's", "whats", "why", "which", "is", "are", "can", "should", "do", "does", "compare",
                  "plot", "show", "visualize", "explain", "estimate", "convert", "my", "i", "i'm", "increasing", "sanity",
                  "help", "calculate", "lora", "qlora", "when", "will", "where"}
ENDINGS = ["", "", "", "", "?", " please", " thanks", ", interactive", " with sliders"]


def typo(rng: Rng, word: str) -> str:
    if len(word) > 6 and word.isalpha() and rng.random() < 0.025:
        i = rng.randrange(1, len(word) - 1)
        return word[:i] + word[i + 1 :] if rng.random() < 0.5 else word[:i] + word[i + 1] + word[i] + word[i + 2 :]
    return word


CHANGE_OPENERS = ["", "", "", "", "", "now ", "ok ", "also ", "and ", "can you ", "please "]
CHANGE_ENDINGS = ["", "", "", "", " please", " thanks", "?"]


def finish_change(rng: Rng, text: str) -> str:
    if '"' in text:
        return text.strip()
    text = (rng.choice(CHANGE_OPENERS) + text).strip() + rng.choice(CHANGE_ENDINGS)
    if rng.random() < 0.4:
        text = text.lower()
    return " ".join(typo(rng, w) for w in text.split(" "))


def finish(rng: Rng, text: str, raw: bool = False) -> str:
    """Noise like real typing. Quoted titles and pasted blocks are left alone."""
    if raw or "\n" in text or '"' in text:
        return text.strip()
    opener = rng.choice(OPENERS)
    first = text.split(" ", 1)[0].lower().strip(",:?")
    if opener in VERB_OPENERS and (first in QUESTION_WORDS or rng.random() < 0.5):
        opener = ""
    text = (opener + text).strip() + rng.choice(ENDINGS)
    if rng.random() < 0.4:
        text = text.lower()
    elif text[:1].islower() and rng.random() < 0.3:
        text = text[:1].upper() + text[1:]
    if rng.random() < 0.3:
        text = text.rstrip("?.!")
    return " ".join(typo(rng, w) for w in text.split(" "))


# ---------------------------------------------------------------- generic changes


TITLES = ["Quick check", "Sanity check", "What if", "Budget", "Playground", "Planner", "Explorer", "Estimator"]


def rename(rng: Rng, lines: list[str]) -> tuple[str, list[str]] | None:
    head = lines[0]
    current = head.split('"')[1]
    title = rng.choice([t for t in TITLES if t != current])
    if rng.random() < 0.5:
        title = f"{current.split(',')[0]}, {title.lower()}"[:60]
    out = list(lines)
    out[0] = re.sub(r'"[^"]*"', f'"{title}"', head, count=1)
    return pick(rng, f'rename it to "{title}"', f'call it "{title}"', f'title: "{title}"'), out


def recolor(rng: Rng, lines: list[str]) -> tuple[str, list[str]] | None:
    current = re.search(r"tint=(\w+)", lines[0])[1]
    tint = rng.choice([t for t in TINTS if t != current])
    out = list(lines)
    out[0] = lines[0].replace(f"tint={current}", f"tint={tint}")
    return pick(rng, f"make it {tint}", f"{tint} color please", f"change the color to {tint}", f"use {tint}"), out


def round_values(lo: float, hi: float) -> list[float]:
    """Numbers people type: 1, 2, 2.5, 3, 4, 5, 6, 8 times a power of ten."""
    out = []
    for e in range(-4, 7):
        for m in (1, 2, 2.5, 3, 4, 5, 6, 8):
            v = float(f"{m * 10 ** e:.6g}")
            if lo <= v <= hi:
                out.append(v)
    return out


def set_value(rng: Rng, lines: list[str]) -> tuple[str, list[str]] | None:
    nodes = parse(lines)
    inputs = [n for n in nodes.values() if n["kind"] in ("slider", "number")]
    if not inputs:
        return None
    n = rng.choice(inputs)
    if n["kind"] == "slider":
        candidates = [v for v in round_values(n["lo"], n["hi"])
                      if abs(v / n["step"] - round(v / n["step"])) < 1e-6 and v != n["value"]]
        if not candidates:
            return None
        value = rng.choice(candidates)
    else:
        value = n["value"] * rng.choice([0.5, 2, 3, 10, 0.1])
        value = float(f"{value:.3g}")
    if value == n["value"] or value == 0 and n["kind"] == "number":
        return None
    out = [l if node_id(l) != n["id"] else re.sub(r" = (-?[\d.e+-]+)", f" = {num(value)}", l, count=1) for l in lines]
    label = n["label"].lower()
    unit = (n.get("unit") or "").strip('"')
    shown = num(value) + (unit if unit in ("B", "%", "GB", "x", "k") else "")
    text = pick(rng, f"set {label} to {shown}", f"what if {label} is {shown}", f"try {label} = {shown}",
                f"change {label} to {shown}", f"{label} {shown}")
    return text, out


def add_sweep(rng: Rng, lines: list[str], pairs: list[tuple[str, str]] | None = None) -> tuple[str, list[str]] | None:
    nodes = parse(lines)
    if pairs:
        candidates = [(nodes[a], nodes[b]) for a, b in pairs if a in nodes and b in nodes]
    else:
        stats = [n for n in nodes.values() if n["kind"] == "stat" and len(expand(n["expr"], nodes)) < 120]
        sliders = [n for n in nodes.values() if n["kind"] == "slider"]
        candidates = [(a, b) for a in stats for b in sliders]
    rng.shuffle(candidates)
    charted = {re.match(r"line \S+", l)[0] for l in lines if l.startswith("line ")}
    for s, i in candidates:
        chart = sweep(lines, s["id"], i["id"])
        if not chart or chart.split('"')[0].strip() in charted or not depends_on(s["expr"], i["id"], nodes):
            continue
        at = _before_notes(lines)
        out = lines[:at] + [chart] + lines[at:]
        a, b = s["label"].split(",")[0].lower(), i["label"].split(",")[0].lower()
        text = pick(rng, f"plot {a} against {b}", f"add a chart of {a} vs {b}",
                    f"how does {a} change with {b}? graph it", f"show {a} as a curve over {b}")
        return text, out
    return None


def remove_output(rng: Rng, lines: list[str]) -> tuple[str, list[str]] | None:
    nodes = parse(lines)
    outputs = [n for n in nodes.values() if n["kind"] in ("stat", "bar", "line")]
    if len(outputs) < 3:
        return None
    used = set().union(*(words(n.get("expr", "")) | words(n["line"]) for n in nodes.values() if n["kind"] != "slider"))
    free = [n for n in outputs if not any(n["id"] in words(m.get("expr") or m["line"].split(" = ", 1)[-1])
                                          for m in nodes.values() if m is not n)]
    if not free:
        return None
    n = rng.choice(free)
    out = [l for l in lines if node_id(l) != n["id"]]
    what = n["label"].lower()
    kind = {"bar": "chart", "line": "chart", "stat": "number"}[n["kind"]]
    text = pick(rng, f"remove the {what}", f"drop {what}", f"i don't need the {what} {kind}", f"hide {what}",
                f"get rid of the {what}")
    del used
    return text, out


def _before_notes(lines: list[str]) -> int:
    for i, l in enumerate(lines):
        if l.startswith(UNNAMED):
            return i
    return len(lines)


GENERIC: list[tuple[float, Callable]] = [(3, set_value), (2, add_sweep), (1.5, remove_output), (0.6, rename), (0.6, recolor)]


def generic_change(change: Callable, rng: Rng, lines: list[str], family: Family):
    if change is add_sweep:
        return add_sweep(rng, lines, family.sweeps or None)
    return change(rng, lines)


# ---------------------------------------------------------------- diff


def diff(before: list[str], after: list[str]) -> list[str]:
    if [l for l in before if l.startswith(UNNAMED)] != [l for l in after if l.startswith(UNNAMED)]:
        raise ValueError("notes and suggestions cannot be patched")
    old = {node_id(l): l for l in before if node_id(l)}
    new = {node_id(l): l for l in after if node_id(l)}
    app = node_id(before[0])
    ops = []
    for i, l in new.items():
        if i in old and old[i] != l:
            if i == app and old[i].split('"')[1] == l.split('"')[1]:
                changed = [w for w in l.split() if w not in old[i].split()]
                ops.append(f"~ {i} {' '.join(changed)}")
            else:
                ops.append(f"= {l}")
    ops += [f"- {i}" for i in old if i not in new]
    ops += [f"+ {l}" for i, l in new.items() if i not in old]
    return ops


def apply_ops(lines: list[str], ops: list[str]) -> list[str]:
    """The web app's applyPatch, so we can check order effects: adds go to the end."""
    out = list(lines)
    for op in ops:
        kind, rest = op[0], op[2:]
        if kind == "+":
            out.append(rest)
        elif kind == "-":
            out = [l for l in out if node_id(l) != rest]
        elif kind == "=":
            out = [rest if node_id(l) == node_id(rest) else l for l in out]
        elif kind == "~":
            id, *pairs = rest.split(" ")
            for p in pairs:
                key, value = p.split("=", 1)
                out = [re.sub(rf"{key}=\S+", f"{key}={value}", l) if node_id(l) == id else l for l in out]
    return out


def toggle_change(key: str, on: list[str], off: list[str], when: Callable[[State], bool] = lambda s: True,
                  value=True) -> Change:
    """A change that turns a structural part of a family on or off."""

    def change(r: Rng, s: State):
        if not when(s):
            return None
        t = copy_state(s)
        if s.get(key):
            if not off:
                return None
            t[key] = None if value is not True else False
            return r.choice(off), t
        t[key] = value(r, s) if callable(value) else value
        return r.choice(on), t

    change.__name__ = f"toggle_{key}"
    return change


def same_spec(a: list[str], b: list[str]) -> bool:
    return sorted(a) == sorted(b)


def copy_state(s: State) -> State:
    return copy.deepcopy(s)
