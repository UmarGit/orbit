# Metrics

Research instrumentation for the web app. Everything stays in the browser; nothing is sent anywhere.

## Dev HUD

Press `` ` `` (outside a text field) to toggle it. It shows:

- **Frames:** a live rAF frame-time graph with the 60 and 120 Hz budgets, fps, p50, p95, and frames over each budget.
- **Last run:** the numbers below for the most recent build or patch.
- **Mock speed:** tokens per second for the mock provider (15, 60 or 200).
- **Export JSON:** downloads every run of the session as `orbit-runs-<time>.json`.

## Runs

A run starts when a build or refinement is submitted and ends when its last node or patch operation has been revealed. All times are milliseconds from the start of the run.

| Field | Meaning |
| --- | --- |
| `ttftMs` | Time to first token from the provider. |
| `ttfnMs` | Time to first rendered node: the first body node revealed after the header (builds). |
| `ttiMs` | Time until every input received so far is shown and a stat, bar or line is shown with a value (builds). |
| `durationMs` | Whole run, including the reveal queue draining. |
| `tokens`, `tokensPerSecond` | Tokens streamed, and throughput between the first and last token. |
| `patch` | For refinements: operations applied, time to the first one, and **patch latency** (time to the last one). |
| `reservationShift` | Layout shift while the card takes its final size from the header line. By design this happens once. |
| `layoutShift` | Layout shift after that, while nodes stream in. Must be 0 for builds. |
| `longFrames` | Count, total and blocking time of long animation frames. |
| `frames` | rAF frame-time summary and histogram (up to 8.3, 16.7, 33.3 ms, and longer). |
| `spec` | Parse errors and validation errors in the final spec. For patches, rejected operations count as parse errors. |

A run that is cancelled before its first token is not recorded. A run cancelled later is recorded with `status: "cancelled"`.

## Browser support

| API | Used for | Support |
| --- | --- | --- |
| `PerformanceObserver` `layout-shift` | `reservationShift`, `layoutShift` | Chromium only |
| `PerformanceObserver` `long-animation-frame` | `longFrames` | Chromium only (Chrome 123+) |
| `requestAnimationFrame` | frame times | All browsers |

Where an API is missing, its field is `null` and the HUD shows "n/a".

## Acceptance (M3)

`web/e2e/streaming.spec.ts` builds every golden tool through the mock provider and checks that `layoutShift` is 0, the card box does not move after the header settles, and the final spec has no errors. Frame-rate targets (60 fps on M1, 120 fps on ProMotion) still need checking on real hardware with the HUD; headless numbers are not meaningful for that.
