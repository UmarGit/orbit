# Tasks

Created 2026-12-05. The working task list for the next round: UI tasks that work with the v2 model today, a grammar v0.2 proposal, and the v3 data and training run. `plan.md` keeps the overall direction.

Status: `todo`, `doing`, `done`, `needs approval`.

## Done

- **Chart fixes** (2026-12-04). A dot follows the slider a chart sweeps, with its value in the title row. Y labels and a zero line, negative values stay inside the chart, correct x labels, log x axis for ranges over 100x.
- **v2 model** live in the browser. Patches 66/66 exact on held-out rows; builds 66/134 exact, 177/200 rows pass the checker.

## Track A: UI, renderer only (works with v2, no approval needed)

### A1. Show the math `done`
Tap a stat and its formula unfolds below it, first as written, then with today's values filled in. Numbers roll as inputs change. Tap again to fold.
```
Training tokens   140 B
  = params × ratio
  = 7 × 20
```
- `let` names expand one level, so you can follow the chain.
- Expressions print in plain math: `×`, `÷`, superscripts for `^`, `√` for `sqrt`.
- Done when every stat in the golden tools unfolds correctly, the layout does not jump (space reserved before the unfold), and reduced motion shows it without animation.

### A2. Play a chart `done`
Charts with a dot (a swept slider) get a small play control. Play sweeps the slider from its minimum to its maximum over about 4 seconds; the dot rides the curve and every number updates with it. Dragging the slider or pressing again stops it.
- Values go through the normal store, so stats, bars and other charts follow.
- Restores the slider's previous value at the end.
- Reduced motion: no sweep, the control is hidden.
- Done when 60 fps holds on M1 Chrome during play (the dev HUD frame stats).

### A3. Paste a config `done`
A deterministic pre-parser runs before the model when the input looks like JSON, YAML or training log lines. It pulls out known fields and appends them to the prompt in one normal form, so the model only routes and fills.
- Hugging Face `config.json`: `hidden_size`, `num_hidden_layers`, `num_attention_heads`, `num_key_value_heads`, `vocab_size`, `max_position_embeddings`, `torch_dtype`, `intermediate_size`.
- Trainer and DeepSpeed configs: `per_device_train_batch_size`, `gradient_accumulation_steps`, `learning_rate`, `num_train_epochs`, `warmup_steps`, `zero_optimization.stage`.
- Log lines: `loss`, `lr`, `step`, `epoch`, `grad_norm`.
- The normal form is shared with the v3 data (D4), so the model sees the same shape in training and in the app.
- Done when unit tests cover each format plus junk input (no false matches).
- Normal form (`web/src/model/paste.ts`): the user's own words on the first line (or a default question for the kind of paste), then one `key: value` line per known field in a fixed order. Repeated log values keep the last; loss also keeps the first, as `loss: 10.79 (first 10.82)`. DeepSpeed's `zero_optimization.stage` becomes `zero_stage`.
- With v2: trainer configs route well; model configs and logs do not (v2 never saw this form). C6 fixes it.
- Fixed 2026-12-05: on a command line, a word followed by a flag took the flag as its value (`train.py --learning_rate` lost the learning rate). A value separated by spaces must now be a number.

## Track B: grammar v0.2 `approved` (2026-12-05)

Approved by Umar on 2026-12-05, together with `say`, `dots` and `suggest` from M7. Each item still needs a `docs/spec.md` entry, a changelog line, the GBNF grammar, the validator, a renderer component and one golden tool. The earlier M7 items (`say`, `dots`, `suggest`) are decided in the same review.

### B1. Scenario cards (`preset`) `done`
```
preset t4 "T4" gpu=16 batch=4
preset a100 "A100 80GB" gpu=80 batch=32
```
- Up to 4 per tool, written by the model from the question ("T4 vs A100 vs H100").
- A row of cards under the inputs. Swipe or tap: every input rolls to the scenario's values, charts morph. Moving a slider afterwards leaves the card row with no card selected.
- Validator: keys must be inputs, values must be in range.

### B2. Shape diagram (`flow`) `done`
```
stat tokens "Tokens  B×T" = batch * seq unit=K
stat attn "Attention scores  B×h×T×T" = batch * heads * seq^2 * 2 / 1e9 unit=GB
stat mlp "MLP  B×T×4d" = batch * seq * 4 * d * 2 / 1e9 unit=GB
flow shapes "Where memory goes in one layer" = tokens, attn, mlp
```
- A flow lists stats it already has. Each becomes a block in a left to right chain, its width scaled by its value, its label and value inside. The model adds one short line.
- Drag sequence length and the attention block swells: the T² cost becomes visible.
- Open question: one shared scale across blocks with different units, or width only for blocks that share a unit.

### B3. Verdict (`check`) `done`
```
check fits "Fits on the GPU" = total <= vram
```
- Shows "Yes" or "No" with the margin from the two sides: "No, over by 3.2 GB". Quiet text, color only for a failing check (the error color).
- The only place a comparison is allowed outside `if`.

### B4. Goal seek (`solve`) `done`
```
solve max_batch "Largest batch that fits" = batch for total <= vram
```
- The renderer searches the input's slider range (by its step) for the largest value that satisfies the condition, and shows it with a "Use" action that sets the slider.
- Assumes the condition flips once across the range. Shows "None in range" when nothing satisfies it.

### B5. Grid (`grid`, `heat`) `done`
```
grid cm "Confusion matrix" rows="Actual yes"|"Actual no" cols="Predicted yes"|"Predicted no" = [50, 10, 5, 935]
stat precision "Precision" = at(cm, 0) / (at(cm, 0) + at(cm, 2)) unit=% format=0.0
heat attn "Attention weights" = softmax_rows(scores / sqrt(d)) size=4
```
- `grid` is an editable input matrix stored row-major as a list, so existing list functions work. New function `at(list, i)`.
- `heat` draws a list as a square heatmap in the tool's tint. Needs `softmax_rows` or a reshape rule; open question.
- Uses: confusion matrices, attention for a few tokens, learning rate × batch grids.

### B6. Plain language (`say`, `dots`, `suggest`) `done`
Approved with track B, from the earlier M7 plan: a sentence with live numbers (`{expr}` placeholders), a 10 by 10 dot grid filled to a count out of 100, and up to 3 next-step chips below the tool that send a change. Golden: `softmax` (say, dots, now size l); every golden tool has a `suggest` matching its sample patch.

Track B notes (2026-12-05): built as specified, with these choices. `solve` takes `max` or `min` and bisects on the slider's steps. `check` shows "to spare", "over by" or "short by". Presets tween numeric inputs over 0.45 s. Golden tools: `weights` (preset, check, solve), `kvcache` (flow), `metrics` (grid replaces the four numbers, plus heat). `weights` and `metrics` moved to size l, and the l reservation went from 500 to 560 px. See `spec.md` v0.2.

## Track C: v3 data and training

Generator: `research/data/v3/` (v2 is kept as it was). Data: `research/data/orbit_v3_checked`, 9859 train, 305 validation, 586 test rows; 4 of 10,754 generated rows failed the checker and were dropped.

### C1. Phrasing `done`
Each family has 4 to 6 concept names ("label smoothing", "draft model decoding", "d_k scaling in attention") in `phrasing.py`, used in 22 question frames without numbers ("what is {a}", "eli5 {a}", "{a} playground"). Those questions get the family's canonical tool: its most common header, fewest lines. About a quarter of builds are phrased this way. The test split holds out the last concept name of each family and 4 frames, on top of the held-out value template. Value templates themselves are still 4 to 6 per family; the concept names and frames are the new variety.

### C2. Charts worth looking at `done`
`straightLines` in `web/eval/pairs.ts` rejects a build whose line chart is straight (second differences within 1e-6 of its range). Linear charts were replaced: response time by decode speed, output share of the API bill, chunks that fit by chunk size, epochs by dataset size, compute by model size (quadratic), embedding share by layers, class weight by positive share, hours by batch size. Where the honest answer is a straight line (memory by parameters, LoRA by rank, tokens by words), the line became a bar or a flow. Families whose line is straight only in some states (linear LR scaling, full recomputation, linear decay) are marked `straight_ok`. Patches the user asked for ("plot memory against parameters") are not checked.

### C3. Formula accuracy in the checker `done`
For prediction rows (with `want`), `scorePrediction` sets every input of the reference tool to the same random values in both tools, 8 times, and compares results that share an id (stat, check, solve, dots). A difference is a silent error. Tools whose formulas match but whose defaults differ are counted apart ("wrong defaults only"). On the v2 predictions: 4 silent errors among 58 valid builds, 8 with wrong defaults only.

### C4. Routing accuracy `done`
`check-pairs.ts` prints the share of builds whose app id matches the reference, and the wrong-tool count per family. v2 predictions: 60 of 76 builds pick the right tool.

### C5. New structure in the data `done`
- `check` and `solve`: fit questions for `weights`, `finetune_mem`, `qlora` (largest model that fits), `zero` (fewest GPUs that fit, `min`), `kvcache` (longest context that fits, for named models).
- `preset`: GPU cards for `weights` ("T4 vs A100 80GB vs H100") and published memory bandwidth cards for `decode`.
- `flow`: weights, gradients and optimizer state for `finetune_mem`; weights and KV cache for `kvcache`.
- `grid` and `heat`: `metrics` now reads a confusion matrix, like the golden tool.
- `say` and `dots`: `metrics`, `base_rate`, `accuracy_ci`, `pass_at_k`, `imbalance`, `softmax`, and the training run view of `perplexity`.
- `suggest`: up to two chips per tool, each the exact text of a change the family can make. 25% of patches, when chips exist, are a tapped chip sent word for word.
- Patches that add and remove the fit check, presets and the kvcache fit view.
- `gpt_params` gained a Llama-style variant (grouped KV heads, gated MLP, untied embeddings): Llama 3 8B comes to 8030M.

### C6. Pasted configs `done`
`research/data/v3/paste.py` writes Hugging Face configs (GPT-2 and Llama style), Trainer YAML, JSON and command lines, and Trainer logs (dict lines and `step | loss` lines), and turns them into the normal form with a Python copy of `normalizePaste`. Each row keeps the snippet as `raw`; the checker fails a row unless `normalizePaste(raw)` equals its input. Routes: model config to `gpt_params` (or `kvcache` when the words ask about the cache), trainer config to `batch` or `schedule`, logs to `perplexity` (training run view) or `clip` (when the words ask about clipping). 575 train rows, 23 test rows.

### C7. Train and evaluate `done`
Notebook: `research/train/orbit_finetune_v3.ipynb` (from `make_notebook_v3.py`). Needs a Colab T4 run.
Notebook v3 with the same recipe as v2 (LoRA r=32, 2 epochs, best checkpoint by validation loss). Report on held-out phrasings: checker pass rate, routing accuracy, silent-error rate, exact match, patch exact match. Then switch the app's model URL.

Results on 200 test predictions (2026-12-05): 194/200 pass the checker; builds 100/137 exact, 128 valid, 113/137 on the right tool; patches 63/63 exact; 3 silent errors among 128 valid builds, 5 with wrong defaults only. Routing by query kind: held-out frames 22/22, seen concept names 20/21, value queries 49/58, held-out concept names 22/36. 9 builds invent an app id that is not a family. The app now loads `orbit-v3-q8_0.gguf`.

Follow-up (2026-12-05): `toolGrammar` (only the 48 app ids in `shared/grammar/tools.txt`) was tried and then taken out of the app at Umar's request: it hides invented tools instead of making them good, and it rules out tools for questions outside the 48 families. It stays in `grammar.ts` with its tests, unused. Builds decode with the open grammar again. Presets now render as a "Scenarios" list (name, values on the right, a tint dot on the active one) instead of scrolling cards.

## Track D: v4, teach the structure instead of the catalog `approved` (2026-12-05)

The goal of v4 is the structure: how a question maps onto the parts of a tool. The ML families stay only as a floor for quality.

v3 learned 48 tools by heart. Asked anything else ("speed of a car that travels 20 m in 2 hours", "my name is Umar"), it picks the nearest-sounding tool and fills in that tool's formulas, so the answer looks confident and is wrong. v4 should learn how a question maps onto the parts of a tool, so it can build a tool it has never seen, and say so plainly when there is nothing to build. No grammar change is needed: everything below uses v0.2 kinds.

### D1. A compositional generator
A new generator next to the 48 families. It samples a small problem and renders both the question and the tool from it, so every row has a reference and the checker still scores it:
- **Quantities** with a name, unit and plausible range, drawn from many everyday and science domains (distance and time, price and quantity, voltage and resistance, mass and volume, rate and principal).
- **A formula tree** over those quantities (products, ratios, powers, exp and log, sums), plus the quantity asked for.
- **Rendering rules** that are the lesson: every number in the question becomes a slider or number with that default; the asked quantity becomes the first `stat`; intermediate values become `let`; a quantity the question varies ("as the time grows") becomes a `line` over that input; "compare" or "which" becomes a `bar` or `preset`; a limit ("can it", "does it fit") becomes `check` and `solve`; a ratio out of 100 can add `dots` and `say`.
- **Questions** written several ways per problem, with typos and missing units, like v3.

Share: about 60% composed rows, 40% the existing ML families (kept so ML quality does not drop).

### D2. Concept questions without numbers
"how does neuromorphic computing work, like an RC circuit?" gets a small playground of the idea behind it (a leaky neuron charging like an RC circuit, `v = 1 - exp(-t / tau)`) with a `say` line and a `suggest` toward a related tool. Hand-written seeds per concept, expanded by the generator. Only concepts we can show with a formula we know is right.

### D3. Off-topic answers
App side `done`: a strict check before the model (`web/src/model/scope.ts`) refuses chit-chat and general-knowledge questions (who is, where is, my name is, weather, news, jokes, emails) unless they carry ML or science words, and questions with no number and no such words. Orbi shakes its head and says "I only build tools for ML and numbers. Try a KV cache calculator." Data side, for questions that slip through:
Questions with nothing to compute ("my name is Umar", "where is the bathroom") get a small tool in the existing grammar: `app hello`, a `say` line that Orbit builds small tools for numbers and ideas, and two or three `suggest` chips with real starting points. A few hundred rows. The model learns to answer plainly instead of forcing a tool.

### D4. Randomness on purpose `done`
A "Try another" button at the top right of a fresh tool rebuilds the same question at temperature 0.8 and replaces the tool. Hidden in the mock. Builds are greedy today, so the same question always gives the same tool. Add "Try another" after a build: the same question resampled at a modest temperature with the open grammar, so you can see alternative tools. Renderer and model settings only.

### D5. Scoring for tools nobody wrote
For composed rows the checker already compares results at random inputs (C3). Add two checks that need no reference: every number in the question appears as a default, and the asked quantity has a `stat`. Report held-out domains separately: a domain (say, chemistry) is left out of training entirely, so the score shows whether the structure transfers.

### D6. Train and evaluate
Same recipe as v3. Report on: the v3 test set (no regression), held-out domains, concept questions and off-topic questions.

## Order

1. A1, A2, A3 (done 2026-12-05).
2. B1 to B6 (done 2026-12-05).
3. C1 to C6 (done 2026-12-05), then C7 (done 2026-12-05).
4. D3 (app side) and D4 done 2026-12-05. Next: D1, D2, D3 (data), D5, D6.

## Ideas not scheduled

- **What matters most.** The renderer nudges each input and ranks them by their effect on a chosen result.
- **Reference marks.** Real anchors on charts: a line at 24 GB for an RTX 4090, at 20 tokens per parameter for Chinchilla.
- **Copy as Python.** Turn the tool into a short NumPy snippet with the same formulas and values.
- **Uncertain inputs.** Give an input a range instead of a point; results show a band.
- **Units check** (idea 9). Units on inputs, the validator checks formulas for unit mismatches, turning silent errors into visible ones.
- Dropped: pin and compare (from M6).
