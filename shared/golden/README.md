# Golden tools

The contract between `web/` and `research/`.

| Path | What it is |
| --- | --- |
| `tools/<id>.spec` | The golden spec for each of the 8 tools. The file name equals the app id. |
| `patches/<id>.patch` | One sample refinement per tool, in the patch format. |
| `reference/index.ts` | Independent reference implementations in plain TypeScript. They never use the spec evaluator. |
| `vectors/<id>.json` | Test vectors: complete inputs and the expected outputs. Line outputs are keyed `lr@<step>`. |
| `prompts.json` | 10 English and 10 Russian prompts per tool. |
| `pairs.jsonl` | One row per prompt: `id`, `tool`, `lang`, `prompt`, `spec`. Generated. |

After editing inputs, prompts or a reference, regenerate the expected outputs and pairs:

```sh
pnpm --dir web golden
```

`pnpm --dir web test` checks that every spec validates, that the spec evaluator matches the reference on every vector, that every patch applies cleanly, and that `pairs.jsonl` is complete.

Approximate tools say so in their `note`. Default prices in `cost` are placeholders, not real rates.
