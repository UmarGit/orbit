"""Orbit v3 training data: v2 plus concept phrasing, grammar v0.2 structure, suggestions and pasted configs.

    python research/data/v3/generate.py [out_dir]

Then keep only rows that pass the web app's parser, validator, evaluator and grammar:
    node web/scripts/check-pairs.ts research/data/orbit_v3 --keep research/data/orbit_v3_checked
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import core  # noqa: E402
import paste  # noqa: E402
import phrasing  # noqa: E402
from core import FAMILIES, GENERIC, Family, add_sweep, diff, finish, finish_change, generic_change  # noqa: E402

for module in ("training", "memory", "serving", "evaluation", "data", "scaling", "concepts"):
    try:
        __import__(module)
    except ModuleNotFoundError as error:
        if error.name != module:
            raise

SEED = 13
BUILDS_PER_WEIGHT = 170
PATCH_SHARE = 0.32
VAL_SHARE = 0.03
TEST_PER_FAMILY = 12
PLAIN_SHARE = 0.04
PHRASE_SHARE = 0.3
CHIP_SHARE = 0.25
PASTE_ROWS = 700
PASTE_TEST = 36
MAX_SUGGEST = 2
STRAIGHT_OK = {"lr_scale", "activations", "schedule", "init_loss", "descent", "clip", "decay"}

BY_NAME = {f.name: f for f in FAMILIES}
for _fam in FAMILIES:
    _fam.aliases = phrasing.ALIASES[_fam.name]
    _fam.straight_ok = _fam.name in STRAIGHT_OK


def lines_of(fam: Family, s: dict) -> list[str]:
    lines = [l for l in fam.render(s) if l]
    return lines + [core.suggest(t) for t in s.get("suggest", [])]


def _attempt(fam: Family, s: dict, change, rng: random.Random):
    before = lines_of(fam, s)
    if change == "sweep":
        result = add_sweep(rng, before, fam.sweeps or None)
    else:
        result = _specific(rng, fam, s, change)
    if not result:
        return None
    text, after = result
    try:
        ops = diff(before, after)
    except ValueError:
        return None
    return (text, ops) if ops else None


def _chip_seed(fam: Family, change, s: dict | None = None) -> random.Random:
    """The fixed random state a chip's change is made with, so the chip text and its patch agree."""
    name = getattr(change, "__name__", change)
    if change == "sweep" and s is not None:
        for attempt in range(12):
            result = _attempt(fam, s, change, random.Random(f"{fam.name}/{name}/{attempt}"))
            if result and result[0].startswith("plot "):
                return random.Random(f"{fam.name}/{name}/{attempt}")
    return random.Random(f"{fam.name}/{name}")


def prepare(fam: Family, s: dict) -> dict:
    """Freeze up to two next-step suggestions into the state, each one a change the family can make."""
    s = core.copy_state(s)
    s.pop("suggest", None)
    texts = []
    for change in [*fam.changes, "sweep"]:
        result = _attempt(fam, s, change, _chip_seed(fam, change, s))
        if not result:
            continue
        text = result[0]
        if len(text) > 48 or '"' in text or text.lower().startswith(("remove", "drop", "no ")):
            continue
        texts.append(text)
        if len(texts) == MAX_SUGGEST:
            break
    s["suggest"] = texts
    return s


CANONICAL: dict[str, dict] = {}


def stats_cover_inputs(lines: list[str]) -> bool:
    nodes = core.parse(lines)
    stats = [n for n in nodes.values() if n["kind"] == "stat"]
    inputs = [n["id"] for n in nodes.values() if n["kind"] in ("slider", "number", "select", "toggle", "list")]
    return bool(stats) and all(any(core.depends_on(n["expr"], i, nodes) for n in stats) for i in inputs)


def patch_prompt(spec: str, change: str) -> str:
    return f"{spec.rstrip()}\n---\n{change}"


def build_row(rng: random.Random, fam: Family, held_out: bool, phrase: bool | None = None) -> dict | None:
    phrase = rng.random() < PHRASE_SHARE if phrase is None else phrase
    s = CANONICAL[fam.name] if phrase else prepare(fam, fam.sample(rng))
    plain = not phrase and rng.random() < PLAIN_SHARE
    lines = lines_of(fam, s)
    ids = [core.node_id(l) for l in lines if core.node_id(l)]
    assert len(ids) == len(set(ids)), (fam.name, ids)
    if plain:
        lines = [l for l in lines if not l.startswith(("bar ", "line ", "flow ", "heat ", "dots "))]
        if not stats_cover_inputs(lines):
            return None
    if phrase:
        text = phrasing.test_phrase(rng, fam.name) if held_out else phrasing.train_phrase(rng, fam.name)
    else:
        templates = fam.queries[-1:] if held_out else fam.queries[:-1]
        text = rng.choice(templates)(rng, s)
    query = finish(rng, text)
    if plain:
        query = query.rstrip("?. ") + rng.choice([", just the numbers", ", no chart", " (numbers only)"])
    row = {"task": "build", "family": fam.name, "input": query, "output": "\n".join(lines) + "\n"}
    if plain:
        row["chart"] = False
    if fam.straight_ok:
        row["straight"] = True
    return row


def paste_build(rng: random.Random) -> dict | None:
    made = paste.paste_row(rng)
    if not made:
        return None
    fam = BY_NAME[made["family"]]
    lines = lines_of(fam, prepare(fam, made["state"]))
    row = {"task": "build", "family": fam.name, "input": made["input"], "raw": made["raw"],
           "output": "\n".join(lines) + "\n"}
    if fam.straight_ok:
        row["straight"] = True
    return row


def patch_row(rng: random.Random, fam: Family) -> dict | None:
    s = prepare(fam, fam.sample(rng))
    before = lines_of(fam, s)
    spec = "\n".join(before) + "\n"
    chips = [c for c in [*fam.changes, "sweep"] if _attempt(fam, s, c, _chip_seed(fam, c, s))]
    if s["suggest"] and rng.random() < CHIP_SHARE:
        for change in chips:
            text, ops = _attempt(fam, s, change, _chip_seed(fam, change, s))
            if text in s["suggest"]:
                return {"task": "patch", "family": fam.name, "input": patch_prompt(spec, text),
                        "output": "\n".join(ops) + "\n", "chip": True}
    options = []
    for change in fam.changes:
        options.append((2.5, lambda c=change: _specific(rng, fam, s, c)))
    for weight, change in GENERIC:
        options.append((weight, lambda c=change: generic_change(c, rng, before, fam)))
    weights = [w for w, _ in options]
    for _ in range(6):
        _, make = rng.choices(options, weights)[0]
        result = make()
        if not result:
            continue
        text, after = result
        try:
            ops = diff(before, after)
        except ValueError:
            continue
        if not ops:
            continue
        return {"task": "patch", "family": fam.name, "input": patch_prompt(spec, finish_change(rng, text)),
                "output": "\n".join(ops) + "\n"}
    return None


def _specific(rng, fam, s, change):
    result = change(rng, s)
    if not result:
        return None
    text, t = result
    return text, lines_of(fam, t)


def generate(seed: int = SEED) -> dict[str, list[dict]]:
    CANONICAL.update({f.name: prepare(f, phrasing.canonical(f)) for f in FAMILIES})
    rng = random.Random(seed)
    seen: set[str] = set()
    splits: dict[str, list[dict]] = {"train": [], "val": [], "test": []}

    def add(split: str, row: dict | None) -> None:
        if row and row["input"] not in seen:
            seen.add(row["input"])
            splits[split].append(row)

    for fam in FAMILIES:
        builds = int(BUILDS_PER_WEIGHT * fam.weight)
        patches = int(builds * PATCH_SHARE / (1 - PATCH_SHARE))
        for _ in range(builds):
            add("train", build_row(rng, fam, False))
        for _ in range(patches):
            add("train", patch_row(rng, fam))
        for i in range(TEST_PER_FAMILY):
            add("test", [patch_row, lambda r, f: build_row(r, f, True, False), lambda r, f: build_row(r, f, True, True)][i % 3](rng, fam))
    for _ in range(PASTE_ROWS):
        add("train", paste_build(rng))
    for _ in range(PASTE_TEST):
        add("test", paste_build(rng))
    rng.shuffle(splits["train"])
    cut = int(len(splits["train"]) * VAL_SHARE)
    splits["val"], splits["train"] = splits["train"][:cut], splits["train"][cut:]
    return splits


def main(out_dir: str = "research/data/orbit_v3") -> None:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    splits = generate()
    for name, rows in splits.items():
        with open(out / f"{name}.jsonl", "w", encoding="utf8") as f:
            for row in rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(json.dumps({name: len(rows) for name, rows in splits.items()}), f"{len(FAMILIES)} families")


if __name__ == "__main__":
    main(*sys.argv[1:])
