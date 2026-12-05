# Orbit

Generative UI for ML practitioners. A small model running in the browser writes a compact tool spec, and a fixed renderer turns it into a live, animated tool.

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
