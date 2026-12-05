# Design

Source of truth for visual tokens. Implementation: `web/src/ui/tokens.css` (Tailwind v4 `@theme static`, so every token is also a CSS variable).

## Principles

1. **Quiet.** Light theme. Light gray page (`#f5f5f7`), white surfaces, black text at a few opacities.
2. **Almost empty.** Home is a centered greeting, the saved tools as a row of orbs with small captions, and the chat field. No cards, no sidebar, no suggestions.
3. **Color means something.** Only a tool's low-chroma identity tint (orb, slider fill, charts) and real errors. The primary action is black.
4. **Compact.** Tight type scale, 4pt grid, nothing that does not earn its place.
5. **Calm motion.** See `motion.md`. Nothing flies.

## Layout

- **Chat field:** fixed at the bottom center, 680px wide, white pill with a soft float shadow, over a fade to the page color. It builds tools on Home and refines the open tool. It is disabled while building or updating.
- **Home:** greeting (40px semibold) and lede, centered. Saved tools below as 52px orbs with two-line captions.
- **Refine:** the same chat field asks for a change. While a patch streams, the field is disabled ("Updating…") and the header orb breathes in the tool's tint. If nothing changed, the field's placeholder says "No change made".
- **Top row:** "Tools" at the left; round 32px icon buttons at the right, on the same row. Try another (circular arrow) shows on a fresh tool with a real model and rebuilds the same question with some randomness. Undo (curved arrow) replaces it once there is a change to undo. Cmd+Z (Ctrl+Z) does the same. Each refinement is one undo step, up to 20. Going back during a refinement discards it.
- **Tool (canvas, M5):** no card. The tool lives on the page at a fixed 840px width, with the same type scale as everywhere else: a 40px flat orb, the 22px title and, under it, the question that built the tool in small grey text, then inputs on the left and outputs on the right. Spacing is 16px between nodes, 24px under the header. Escape goes back.
- **Orbi, the buddy:** a 16 by 16 pixel planet (32px) at the left of the chat field. It is the only place that shows what the model is doing, so there is no other thinking indicator, pulsing text or glow. Its ring and moon take the open tool's tint (graphite on Home). Moods: idle (blinks, glances left and right, a small hop every 10 seconds), listening (looks at your text and nods while you type), thinking (a small moon orbits and the body bobs with it while building or refining), talking (short lines in a bubble above the field, such as "Here you go." or "Done.", with a small bounce), happy (hops after a build or change, or when clicked), confused (shakes its head with a question mark when a change did nothing or a question is off-topic), sleeping (after 45 seconds without input). Every move is at most 2 pixels of the sprite. Reduced motion holds one frame per mood. Code: `web/src/ui/buddy/`, mood logic in `web/src/app/useBuddy.ts`.

## Surface

| Token | Value | Use |
| --- | --- | --- |
| `canvas-top`, `canvas-bottom` | `#f5f5f7` | Page |
| `surface` | `#ffffff` | Chat field, cards |
| `glass` | white 72% | Cards, composer, sheets |
| `glass-raised` | white 88% | Hovered or lifted glass |
| `glass-pressed` | black 4% | Pressed rows |
| `hairline` | black 7% | 1px borders on glass |
| `separator` | black 6% | Dividers inside cards |
| `fill` / `fill-track` | black 10% / 6% | Slider thumb track, bar backgrounds |

Glass is the `glass` utility: fill, hairline border, `backdrop-filter: blur(24px) saturate(160%)`.

## Text

| Token | Value |
| --- | --- |
| `label` | black 88% |
| `label-secondary` | black 50% |
| `label-tertiary` | black 30% (placeholders, units) |
| `label-quaternary` | black 12% (disabled, skeletons) |

Font stack: `-apple-system, BlinkMacSystemFont, "SF Pro Text"/"SF Pro Display", Inter, system-ui`. All values use the `tabular` utility (tabular figures) so numbers never change width.

| Style | Size / line | Weight | Tracking | Use |
| --- | --- | --- | --- | --- |
| `display` | 40 / 46 | 600 | -0.03em | Greeting |
| `lede` | 19 / 26 | 400 | -0.015em | Line under the greeting |
| `title` | 22 / 28 | 600 | -0.017em | Tool title |
| `value` | 28 / 32 | 500 | -0.02em | Stat values |
| `headline` | 15 / 20 | 600 | -0.012em | Row titles, labels |
| `body` | 15 / 20 | 400 | -0.012em | Default |
| `footnote` | 13 / 18 | 400 | -0.006em | Subtitles, secondary |
| `caption` | 11 / 13 | 400 | 0.006em | Axis ticks, units |

## Color with meaning

| Token | Value | Use |
| --- | --- | --- |
| `accent` | `oklch(0.86 0.12 88)` warm yellow | The one primary action per screen. Text on it is `on-accent` (`#1d1d1f`). |
| `critical` | `oklch(0.58 0.15 25)` | Validation errors only |
| `tint-*` | oklch, lightness about 0.5 to 0.66, chroma 0.08 to 0.1 (dark enough for glyph contrast on white) | Tool identity: `graphite`, `green`, `orange`, `purple`, `pink`, `blue`, `yellow` |

Tints are deliberately low chroma. On an orb the tint is mixed 8 to 16% into white, the border at 18%, and the glyph at full strength. `graphite` is the default tint.

## Shape and space

| Token | Value |
| --- | --- |
| `radius-card` | 28px |
| `radius-inner` | 16px (rows, inner panels) |
| `radius-control` | 10px (segmented controls, fields) |
| `radius-pill` | fully rounded (composer, buttons, orbs) |
| spacing | 4px grid |
| `composer` | 680px chat field width |
| `orb` | 40px |
| `bubble` | 52px (collapsed composer) |
| `icon-button` | 44px (hit target) |
| `composer` | 52px tall |

Shadows: `shadow-card` (a 1px contact shadow plus one very soft drop shadow), `shadow-orb` (inner top highlight plus a faint drop).

## Components

- **Chat field:** Orbi, the input, and a black send button that appears once there is text.
- **Orb:** tinted sphere with a centered glyph. 52 on Home, 40 in the card header.
- **Canvas:** height reserved from the header size `s | m | l` (320, 400, 560), fixed width, so streaming never moves anything.
- **Controls:** native range slider with a white thumb, segmented control built on radio inputs, switch.

## Open questions

- The brief's refine flow collapses the composer into a corner bubble that expands next to the tool. Not built: it conflicts with the fixed bottom chat field and the no-flying rule. Revisit only if wanted.

- COEP is `require-corp`. Loading GGUF models cross-origin (Hugging Face) may need `credentialless` instead, which Safari does not support. Revisit in M5.

## Never

Layout jumps while streaming. Spinners where a skeleton fits. Linear easing. Modals that block the tool. Decorative color. Em dashes in UI text.
