# Orbit

Research prototype plus research. A small model (under 1B params, LoRA) runs in the browser and generates small interactive tools for ML practitioners. The research question is how generated UI *feels* (fluidity, streaming, morphing) and how output format controls **silent errors** (outputs that parse and render but compute the wrong value).

The full brief is in `orbit-claude-code-prompt.md`. This file is the working summary.

## Priorities

1. **Animation engine first.** It is the heart of the product. Spec engine, models and training come after the motion feels right.
2. **Apple product mindset, strictly.** Light theme, monochrome, compact, quiet. No sidebar, no cards on Home, chat field fixed at the bottom. Motion is nearly invisible: nothing flies across the screen (see docs/motion.md). Color only carries meaning (a tool's identity tint, one accent for the primary action). No decorative color, no gradients for show, no badges or chrome that does not earn its place. See `docs/design.md`.

## Product flow

Home (greeting, saved tools as orbs, pill composer) -> Ask -> Build (card crossfades in, tool streams in, layout fixed early, never jumps) -> Ready (tool is live) -> Refine (the bottom chat field asks for a change, a *patch* streams, tool morphs in place, Undo or Cmd+Z reverts it) -> Back (crossfade to Home). The chat field stays fixed at the bottom; the brief's corner bubble and flights were dropped at the user's request.

## Layout

```
docs/            spec.md (grammar source of truth), design.md, motion.md, metrics.md, research.md
shared/prompts/  system prompts (build, patch)
shared/golden/   golden specs, test vectors, prompts (EN + RU), pairs.jsonl. Contract between web and research.
web/             pnpm, Vite, React, TypeScript strict
  src/motion/    animation engine. Other code uses only its public API.
  src/ui/        design system components and tokens (src/ui/tokens.css)
  src/app/       shell and screens (Home, ToolView)
  src/spec/      grammar, incremental parser, patch parser, validator
  src/expr/      Pratt parser and evaluator. Never eval or new Function.
  src/render/    SpecRenderer, node components, skeletons
  src/model/     ModelProvider interface: mock, llama-server, wllama
  src/metrics/   collectors, dev HUD (toggle with `), JSON export
  src/store/     zustand stores, idb-keyval persistence
  eval/          Node CLI scoring specs. The ONLY evaluator; research calls `pnpm --dir web eval`.
research/        Python (uv): data/, train/, export/, experiments/ (one folder per run, never overwritten), reports/
```

## Stack

Vite 8, React 19, TypeScript 7 (strict), Motion (`motion/react`), Tailwind CSS v4 (tokens via `@theme static`), Zustand 5, idb-keyval, Vitest, Playwright, Biome. wllama (in-browser llama.cpp, WebGPU). Hand-written SVG charts, no chart library. COOP/COEP headers in dev and preview (`web/isolation-headers.ts`).

Commands (from `web/`): `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm e2e`, `pnpm check`, `pnpm format`, `pnpm typecheck`.

## Animation engine (src/motion)

Calm by design (see docs/motion.md): springs `snappy` and `smooth`, a reveal scheduler (56 ms spacing, faster under load), faint blur-in, morph by node id for patches, number rolling and per-point chart springs, layout reservation from the header size, Orbi (pixel buddy in the chat field) for model state, reduced-motion variants. Nothing flies across the screen.

Budget: animate only transform, opacity, filter. 60 fps on M1 Chrome, target 120 fps on ProMotion.

## Spec rules

Line-based tool spec drawn by a fixed renderer; the model never writes React. Every prefix is renderable; header line first declares size and tint; stable ids on every node; plain words. Patches: `+` add, `-` remove, `~` change attrs, `=` replace. Validator reports unknown kinds, duplicate ids, undefined refs, out-of-range defaults, `let` cycles. `docs/spec.md` is the single source of truth; grammar changes need Umar's approval and a changelog entry. v0.1 clarifications (strings in expressions, `cos`, `pi`, numeric select options) were approved on 2026-12-05 and are implemented. v0.2 kinds (`preset`, `flow`, `check`, `solve`, `grid`, `heat`, `say`, `dots`, `suggest`, function `at`) were approved on 2026-12-05 and are implemented.

System prompts live in `shared/prompts/` (build, patch), filled with golden examples by `web/src/model/prompts.ts`. The mock provider replays golden specs and patches with configurable tokens per second, jitter and bursts.

Golden tools live in `shared/golden/` (specs, patches, reference implementations, vectors, EN and RU prompts). Run `pnpm --dir web golden` after changing them.

## Milestones

The current plan is `docs/plan.md` (updated after M4). Done: M0 to M4. Next: M5 canvas (no card body), M6 thinking tools, M7 plain language (grammar v0.2, needs approval), M8 eval CLI, M9 real models (after a fine-tuned model exists), M10 persistence and polish. Research R0 to R4 only when Umar says so. After each milestone: stop, summarize, show how to run, wait.

Direction: make ML concepts easy to think about. Every query answers with something interactive. The model only fills our structure; thinking features live in the renderer.

## Rules

- Never invent numbers, benchmarks or results. Mark illustrative content as illustrative.
- Everything local. No analytics, no external calls except model downloads the user triggers.
- **Never commit**, push, or rewrite history.
- No code comments unless important (non-obvious reason, workaround, browser quirk).
- Small readable modules. Each milestone ends with passing tests.
- No em dashes in UI text or docs.
- Ask before adding dependencies beyond the stack above.
- Unclear design detail: build the simplest version matching docs/design.md and list the open question in the milestone summary.
