# Motion

Engine: `web/src/motion/`. App code imports only from `web/src/motion/index.ts`.

## Direction

Motion should be nearly invisible. It confirms what happened and carries information. It never performs.

- Nothing flies across the screen. The chat field stays fixed at the bottom.
- Screens change with a short crossfade (`quickFade`, 180 ms).
- Streamed nodes appear with a faint blur-in (6px blur, 4px rise, 320 ms), paced by the reveal scheduler.
- Refinements morph in place: added nodes blur in, removed nodes fade out, siblings slide, a replaced select keeps its selection pill and slides its options to their new places, and new options fade in. Undo plays the same morph backwards.
- Values move when they change: numbers roll, bars and lines spring to new values. This is where motion earns its place.
- Springs for anything physical, never linear easing. Every animation can be interrupted without snapping.
- Reduced motion: opacity only, numbers jump, the scheduler reveals without spacing.

## Primitives

| Export | What it does |
| --- | --- |
| `springs` | `snappy` and `smooth`, both close to critically damped. Tune here only. |
| `fade`, `quickFade`, `easeOut` | Non-spring timings for opacity and blur |
| `useRevealScheduler` | Queue that reveals items on animation frames, 56 ms apart, faster when the queue is long |
| `BlurIn` | Faint blur-in for a revealed node |
| `MorphPresence`, `MorphItem` | Patch morphs keyed by node id: added nodes blur in, removed fade out, siblings slide |
| `AnimatedNumber` | Spring-driven number with tabular digits, updates the DOM without re-rendering |
| `useSpringSeries` | Per-point spring for chart series. Keeps velocity when retargeted, resamples when length changes |
| `canvasWidth`, `canvasHeights` | Canvas reserved from the header (`s`, `m`, `l`), one fixed width. Every golden spec fits (tested) |

The lens, shared-surface morphs and orb flights from the brief were removed in M2 after review.

## Orbi

Pixel sprite redrawn at 8 frames per second (one small SVG, paused when the tab is hidden). Model state is shown only through Orbi's mood. See `design.md`.

## Performance

Animate only transform, opacity and filter. Bars use `scaleY`. Line charts rewrite one SVG path per frame while settling, which is a small repaint. The dev HUD (toggle with `` ` ``) shows the frame-time graph, p50, p95 and frames over the 60 and 120 Hz budgets.
