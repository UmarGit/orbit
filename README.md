# Orbit

Generative UI for ML practitioners. A small model running in the browser writes a compact tool spec, and a fixed renderer turns it into a live, animated tool.

## Results

The model is Qwen3.5-0.8B with a LoRA adapter (r=32, 2 epochs, best checkpoint by validation loss), exported to GGUF q8_0 and run in the browser with wllama. A build turns a question into a tool spec; a patch changes an existing tool.

Scores come from `web/scripts/check-pairs.ts`, which runs each prediction through the app's own parser, validator and evaluator and compares it with the reference tool. Predictions were made in Colab with greedy decoding and without the decoding grammar the app uses.

| | v2 | v3 |
| --- | --- | --- |
| Training rows (checked) | 9,143 | 9,859 |
| Test predictions scored | 120 | 200 |
| Pass the checker | 104/120 (87%) | 194/200 (97%) |
| Builds, exact match | 34/76 (45%) | 100/137 (73%) |
| Builds, valid | 58/76 (76%) | 128/137 (93%) |
| Builds, right tool | 60/76 (79%) | 113/137 (82%) |
| Builds with silent errors | 4 of 58 valid | 3 of 128 valid |
| Builds with wrong defaults only | 8 | 5 |
| Patches, exact match | 44/44 | 63/63 |

The two test sets differ, and the v3 one is harder: a third of its builds use concept names or question frames held out of training. Read the columns as two separate measurements, not one benchmark.

- **Silent error:** the tool parses, renders and runs, but at random inputs it computes a different value than the reference. Of the 3 in v3, one dropped an option (linear vs square-root learning-rate scaling), one left out fp8 from a precision list, and one is a mistake in the reference data (a GPT-style config scored against the Llama-style formula).
- **Wrong defaults only:** formulas match the reference, starting values do not.

v3 routing by kind of question:

| Question | Right tool |
| --- | --- |
| Question frame held out of training | 22/22 |
| Concept name seen in training | 20/21 |
| Question with numbers | 49/58 |
| Concept name held out of training | 22/36 |

Unseen concept names are the weak spot. 9 of the 24 misrouted builds invented a tool name; the app now decodes builds with a grammar that allows only the 48 real tool names (`shared/grammar/tools.txt`), which rules those out. Its effect on the scores above has not been measured.

Models: [`orbit-tools-v3-gguf`](https://huggingface.co/umarsheikh303/orbit-tools-v3-gguf) (used by the app), [`orbit-tools-v2-gguf`](https://huggingface.co/umarsheikh303/orbit-tools-v2-gguf). To reproduce: run `research/train/orbit_finetune_v3.ipynb` on a Colab T4, then `node web/scripts/check-pairs.ts orbit_v3_preds.jsonl`.

## Run the web app

Requires Node 24+ and pnpm 12+.

```sh
cd web
pnpm install
pnpm dev          # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `pnpm build` | Typecheck and build to `web/dist` |
| `pnpm preview` | Serve the build on http://localhost:4173 |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm e2e` | End-to-end tests (Playwright, Chromium) |
| `pnpm check` | Lint and format check (Biome) |

Dev and preview both send COOP/COEP headers, so `crossOriginIsolated` is true and WASM threads work.

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`: lint, unit tests, then a build published to GitHub Pages under `/<repo>/`. Turn it on once in the repository settings (Pages, source: GitHub Actions). Pages cannot send COOP/COEP headers, so `web/public/coi-sw.js` adds them from a service worker; the page reloads once on the first visit.

The app loads the model from Hugging Face in the visitor's browser. Add `?model=mock` to the URL to try the interface without the download.

## Repository

- `docs/`: spec, design, motion, metrics and research notes
- `shared/golden/`: golden tools, test vectors and prompts shared by web and research
- `web/`: the app and the one spec evaluator
- `research/`: model training and experiments (Python, uv)
