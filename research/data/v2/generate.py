"""Orbit v2 training data: English, practitioner tools, every tool with a chart.

    python research/data/v2/generate.py [out_dir]

Then validate every row with the web app's parser, validator, evaluator and grammar:
    node web/scripts/check-pairs.ts research/data/orbit_v2
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import core  # noqa: E402
from core import FAMILIES, GENERIC, Family, diff, finish, finish_change, generic_change  # noqa: E402

for module in ("training", "memory", "serving", "evaluation", "data", "scaling", "concepts"):
    try:
        __import__(module)
    except ModuleNotFoundError as error:
        if error.name != module:
            raise

SEED = 11
BUILDS_PER_WEIGHT = 170
PATCH_SHARE = 0.32
VAL_SHARE = 0.03
TEST_PER_FAMILY = 12
PLAIN_SHARE = 0.04


def stats_cover_inputs(lines: list[str]) -> bool:
    nodes = core.parse(lines)
    stats = [n for n in nodes.values() if n["kind"] == "stat"]
    inputs = [n["id"] for n in nodes.values() if n["kind"] in ("slider", "number", "select", "toggle", "list")]
    return bool(stats) and all(any(core.depends_on(n["expr"], i, nodes) for n in stats) for i in inputs)


def patch_prompt(spec: str, change: str) -> str:
    return f"{spec.rstrip()}\n---\n{change}"


def build_row(rng: random.Random, fam: Family, held_out: bool) -> dict | None:
    s = fam.sample(rng)
    plain = rng.random() < PLAIN_SHARE
    lines = [l for l in fam.render(s) if l]
    ids = [core.node_id(l) for l in lines if core.node_id(l)]
    assert len(ids) == len(set(ids)), (fam.name, ids)
    if plain:
        lines = [l for l in lines if not l.startswith(("bar ", "line "))]
        if not stats_cover_inputs(lines):
            return None
    templates = fam.queries[-1:] if held_out else fam.queries[:-1]
    query = finish(rng, rng.choice(templates)(rng, s))
    if plain:
        query = query.rstrip("?. ") + rng.choice([", just the numbers", ", no chart", " (numbers only)"])
    row = {"task": "build", "family": fam.name, "input": query, "output": "\n".join(lines) + "\n"}
    if plain:
        row["chart"] = False
    return row


def patch_row(rng: random.Random, fam: Family) -> dict | None:
    s = fam.sample(rng)
    before = [l for l in fam.render(s) if l]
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
        spec = "\n".join(before) + "\n"
        return {"task": "patch", "family": fam.name, "input": patch_prompt(spec, finish_change(rng, text)),
                "output": "\n".join(ops) + "\n"}
    return None


def _specific(rng, fam, s, change):
    result = change(rng, s)
    if not result:
        return None
    text, t = result
    return text, [l for l in fam.render(t) if l]


def generate(seed: int = SEED) -> dict[str, list[dict]]:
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
            add("test", build_row(rng, fam, True) if i % 3 else patch_row(rng, fam))
    rng.shuffle(splits["train"])
    cut = int(len(splits["train"]) * VAL_SHARE)
    splits["val"], splits["train"] = splits["train"][:cut], splits["train"][cut:]
    return splits


def main(out_dir: str = "research/data/orbit_v2") -> None:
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
