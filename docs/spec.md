# Tool spec

Single source of truth for the grammar. Changes need approval and a changelog entry.

Status: **v0.2 implemented** in `web/src/spec` and `web/src/expr`. v0.2 (the new kinds below) was approved on 2026-12-05. The v0.1 additions below were approved on 2026-12-05 too.

## Design rules

1. **Every prefix is renderable.** Each complete line is one node. A partial last line renders only a skeleton of its kind, once the kind keyword is complete.
2. **Layout first.** The header line declares size and tint, so the card reserves its final size before content arrives.
3. **Stable ids** on every node, so patches and morphing know what moved.
4. **Plain words** for labels and options where possible.

## Grammar v0

```
app <id> "<title>" icon=<glyph> tint=<color> size=s|m|l
slider <id> "<label>" <min>..<max> step=<n> = <default> [unit=<u>]
number <id> "<label>" = <default> [unit=<u>]
select <id> "<label>" <a>|<b>|<c> = <a>
toggle <id> "<label>" = on|off
list   <id> "<label>" = [2, 1, 0.5, 0, -1]
let    <id> = <expr>
stat   <id> "<label>" = <expr> [unit=<u>] [format=0.00]
bar    <id> "<label>" = <expr returning list> [labels=<expr>]
line   <id> "<label>" x=<min>..<max> y=<expr in x>
note   "<text>"
```

Example (illustrative):

```
app softmax "Softmax temperature" icon=flame tint=orange size=m
slider T "Temperature" 0.1..5 step=0.1 = 1
list logits "Logits" = [2, 1, 0.5, 0, -1]
bar probs "Probabilities" = softmax(logits / T)
stat top "Top probability" = max(softmax(logits / T)) format=0.00
```

## Patches

One operation per line, applied as it streams.

```
+ <full node line>          add a node
- <id>                      remove a node
~ <id> key=value ...        change attributes
= <full node line>          replace a node with the same id
```

## Expressions

Numbers, lists, `+ - * / ^`, comparisons, `if(c, a, b)`, element-wise list math, and `exp log sqrt min max sum mean ceil floor round abs softmax range(a, b, n)`. Unknown identifiers or functions are validation errors. Parsed by a Pratt parser; never `eval` or `new Function`.

## Validation

Errors: unknown kinds, duplicate ids, undefined references, out-of-range defaults, cycles in `let`.

A spec that validates and renders but computes the wrong value is a **silent error**, the main quantity this project measures.

## Lexical rules (v0.1, approved 2026-12-05)

These pin down details v0 left open. None of them changes a v0 line that was already valid.

- **Tokens:** numbers (`2`, `0.5`, `.5`, `1e6`, `1e-4`), strings in double quotes with `\"` escapes, identifiers (`[A-Za-z_][A-Za-z0-9_]*`), and the operators `+ - * / ^ ( ) [ ] , < <= > >= == != = .. |`.
- **Attribute values** are one token: a number, an identifier or a quoted string. Use quotes for anything else, for example `unit="%"` or `unit="e-4"`. `labels=` and `y=` take an expression; `x=` takes a range.
- **Order:** after the kind, id and label, attributes and the single `= value` may come in any order, for example `slider T "T" 0.1..5 step=0.1 = 1 unit=x`.
- **Defaults:** `step` defaults to (max - min) / 100. `icon` defaults to `chart`, `tint` to `graphite`, `size` to `m`. Unknown icons render as `chart`.
- **`format=0.00`** sets the number of decimals shown. Without it, integers show none and other values show two.
- **`select` options** that look like numbers are numbers (`64|128|256`), others are text.
- **`line` ranges** may use an id as a bound: `x=0..total`.
- **`note` ids:** notes have no written id. They get implicit ids `note-1`, `note-2` in order, so patches cannot target them yet.
- **The app line** must come first and only once.

## Expression additions (v0.1, approved 2026-12-05)

- **String literals and text comparison:** `if(precision == "int4", 4, 16)`. Only `==` and `!=` work on text. Needed so a `select` can drive a formula.
- **`cos(x)` and the constant `pi`:** needed for the cosine LR schedule (golden tool 6). `cos` works element-wise like the other unary functions.
- **Booleans:** `toggle` values are 1 (on) and 0 (off) in expressions. Comparisons return 1 or 0. `if` treats any non-zero number as true and evaluates only the branch it takes.
- **`min` and `max`** take either one list or several numbers.
- **Errors:** chained comparisons (`a < b < c`) are parse errors. Dividing by zero is not an error; it produces Infinity or NaN, and the renderer shows a dash.

## Grammar v0.2 (approved 2026-12-05)

Nine new kinds. None of them changes a v0.1 line.

```
preset <id> "<label>" <input>=<value> [<input>=<value> ...]
flow   <id> "<label>" = <id>, <id>[, <id> ...]
check  <id> "<label>" = <expr> <comparison> <expr> [unit=<u>] [format=0.0]
solve  <id> "<label>" = max|min <slider id> for <expr> <comparison> <expr> [unit=<u>] [format=0.0]
grid   <id> "<label>" rows=<a>|<b> cols=<c>|<d> = [<numbers, row by row>]
heat   <id> "<label>" = <expr returning a list> cols=<n> [format=0.00]
say    <id> "<sentence with {expr} numbers>" [format=0]
dots   <id> "<label>" = <expr, a count out of 100>
suggest "<a change the user might ask for next>"
```

Example (illustrative):

```
app weights "Model weight memory" icon=memory tint=blue size=l
slider params "Parameters" 0.1..70 step=0.1 = 7 unit=B
select precision "Precision" fp32|bf16|fp16|int8|int4 = bf16
slider vram "GPU memory" 4..80 step=4 = 24 unit=GB
preset llama70 "Llama 3 70B in int4" params=70 precision=int4
let bits = if(precision == "fp32", 32, if(precision == "int8", 8, if(precision == "int4", 4, 16)))
stat memory "Weight memory" = params * bits / 8 unit=GB format=0.0
check fits "Fits on the GPU" = memory <= vram unit=GB format=0.0
solve largest "Largest model that fits" = max params for memory <= vram unit=B format=0.0
```

- **`preset`** is a named scenario. Each `input=value` sets an input: a number, an option, `on` or `off`, or a quoted string. All presets of a tool show as one row of cards under the inputs; choosing one moves every input it names to its value. Presets come after the inputs they set.
- **`flow`** shows existing numbers (`slider`, `number`, `let` or `stat` ids) as a row of blocks, left to right in the order written. Each block's fill is its value relative to the largest block, so blocks should share a unit.
- **`check`** is a yes or no answer to a comparison, with the margin between the two sides: "Yes, 10.0 GB to spare" or "No, over by 11.0 GB" (`<`, `<=`) and "No, short by" (`>`, `>=`). `==` and `!=` show no margin. Its value is 1 or 0.
- **`solve`** finds the largest (`max`) or smallest (`min`) value of a slider, on the slider's own steps, for which the condition holds, and offers to set the slider to it. It assumes the condition flips once across the range (it bisects). When nothing in range satisfies it, it shows "None in range" and its value is NaN.
- **`grid`** is an editable table of numbers. Its value is the list of cells row by row, so list functions and `at` work on it.
- **`heat`** draws a list as a grid of cells `cols` wide, shaded by value.
- **`say`** is a plain sentence with live numbers. Each `{expr}` is evaluated and shown in place, rolling as inputs change: `say odds "The top token wins about {round(top * 100)} of every 100 samples."`. `format=` applies to every number in it; without it, numbers are shown compactly. Braces must pair; quotes cannot appear inside, so text comparisons do not work in a placeholder.
- **`dots`** draws a 10 by 10 grid and fills as many dots as its value, rounded and kept between 0 and 100. Write the value as a count out of 100: `dots right "Right answers, out of 100" = accuracy * 100`.
- **`suggest`** is a next step the user might ask for. Up to 3 show as chips below the tool after it is built; tapping one sends it as a change, and a chip that was already applied is hidden until it is undone. Like notes, suggestions have no written id: they get `suggest-1`, `suggest-2` in order.
- **`at(list, i)`** returns the item at index `i`, counting from 0. A new function, needed to read grid cells.
- **References:** `grid`, `heat` and `dots` can be used in expressions. `check`, `solve`, `flow`, `preset`, `say` and `suggest` cannot.
- **Comparisons** at the top level of an expression are allowed only in `check` and `solve`; elsewhere they stay inside `if`.

## Validation (implemented)

| Code | Meaning |
| --- | --- |
| `parse_error` | A line does not follow the grammar (includes unknown kinds and attributes) |
| `missing_header` | No `app` line first |
| `duplicate_id` | Two nodes share an id |
| `undefined_reference` | An expression uses an id that does not exist or cannot be referenced (`line`, `note`) |
| `unknown_function` / `wrong_arity` | A call to a function that is not built in, or with the wrong number of arguments |
| `bad_range` | Slider min not below max, or step not positive |
| `default_out_of_range` | Slider default outside its range, or a select default that is not an option |
| `cycle` | Ids that depend on each other (any of `let`, `stat`, `bar`) |

v0.2 adds: a `preset` key that is not an input (`undefined_reference`) or a value the input cannot take (`default_out_of_range`); a `flow` item that is not a slider, number, let or stat (`undefined_reference`); a `solve` target that is not a slider (`undefined_reference`); a `grid` whose default does not have one value per cell (`default_out_of_range`). A `check` or `solve` without a top-level comparison is a `parse_error`.

`x` is defined only inside a `line`'s `y=`.

## Open questions

- `flow` with blocks in different units: today the fill uses one shared scale. Should it refuse mixed units?
- `heat` has no row and column labels yet. Reuse `rows=` and `cols=` option lists like `grid`?
- A `softmax` per row (for attention heatmaps) is not in the language yet.

- Should `note` get an optional id so patches can target it (`note <id> "<text>"`)?
- Select options with spaces, such as "fp8 e4m3", work today only when quoted. Keep quoting as the rule?

## Changelog

- v0.2 (approved 2026-12-05): `preset`, `flow`, `check`, `solve`, `grid`, `heat`, `say`, `dots`, `suggest`, and the function `at`. Golden tools `weights` (preset, check, solve), `kvcache` (flow), `metrics` (grid, heat) and `softmax` (say, dots) use them, and every golden tool has one `suggest` that matches its sample patch. The decoding grammar (`shared/grammar/orbit.gbnf`) accepts them.

- v0.1 (approved 2026-12-05): lexical rules, string literals and text comparison, `cos` and `pi`, numeric select options, id bounds in `line` ranges, implicit note ids. See the sections above.
- v0: initial draft from the project brief.
