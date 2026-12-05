# Plan

Updated 2026-12-03, after M4. Replaces the milestone order in the original brief from M5 on. The current task list is `task.md`.

## Direction

Orbit makes ML terms and concepts easy to think about. Whatever the user types, the answer is something to interact with: inputs, charts, live numbers. People come in three ways:

| They bring | Orbit gives back |
| --- | --- |
| A hard concept ("what is overfitting?") | A tiny playground: one or two inputs, one chart, one plain sentence |
| A number question ("does 8B fit in 24 GB?") | A calculator already set to their values |
| Their own unstructured config or log | The same thing, structured, explained in plain words |

The model stays small. It writes a short spec from a fixed set of building blocks and fills in the values. Everything that helps people think lives in the renderer, which is deterministic.

## Done

M0 foundation, M1 animation engine and shell, M2 spec engine and 8 golden tools, M3 streaming and metrics, M4 refinement and undo.

## Next (web)

- **M5, canvas.** No card body. The tool lives on the page at a fixed width: large title, inputs and outputs directly on the canvas, the answer as a hero number, the tool's tint as soft ambient light, an edge glow while the model works. Layout still reserved from the header line.
- **M6, thinking tools (renderer only).** Pin and compare (deltas against a pinned state), sweep any input (inline curve of a stat against one input), show the math (the formula with current values substituted).
- **M7, plain language (grammar v0.2, needs approval).** `say` (a sentence with live numbers, "out of 100 answers, 90 are right"), `dots` (a 10 by 10 grid), `suggest` (up to 3 next steps as quiet chips). A GBNF version of the grammar for constrained decoding. New golden tools: one concept playground, one pasted-config explainer, one evaluation explainer.
- **M8, eval CLI.** Validity, exact match, functional correctness on test vectors, silent-error rate. The same checks filter training data.
- **M9, real models.** llama-server and wllama providers with GBNF-constrained decoding, settings sheet, throttling. After a fine-tuned model exists.
- **M10, persistence and polish.**

## Next (research, only when Umar says so)

- **R0, scaffold.** uv project, run folders.
- **R1, data.** Query to spec pairs covering concepts, number questions, pasted configs and vague queries. Prompt-specific defaults (a "7B in int4" prompt gets 7 and int4). Every pair is kept only if it parses, validates and matches its reference where one exists. Open question: generate candidates with a large model and filter locally?
- **R2, LoRA training.** Teaches the model our structure.
- **R3, export.** GGUF for wllama.
- **R4, evaluation** through the eval CLI.
