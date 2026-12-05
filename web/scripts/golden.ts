import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Inputs, reference } from "../../shared/golden/reference/index.ts";

const golden = join(import.meta.dirname, "../../shared/golden");

type Case = { name: string; inputs: Inputs; expected?: unknown };

function fillVectors(): void {
  for (const file of readdirSync(join(golden, "vectors"))) {
    const tool = file.replace(/\.json$/, "");
    const compute = reference[tool];
    if (!compute) throw new Error(`No reference implementation for ${tool}`);
    const path = join(golden, "vectors", file);
    const cases = JSON.parse(readFileSync(path, "utf8")) as Case[];
    const filled = cases.map(({ name, inputs }) => ({ name, inputs, expected: compute(inputs) }));
    writeFileSync(path, `${JSON.stringify(filled, null, 2)}\n`);
  }
}

function buildPairs(): void {
  const prompts = JSON.parse(readFileSync(join(golden, "prompts.json"), "utf8")) as Record<
    string,
    Record<"en" | "ru", string[]>
  >;
  const lines: string[] = [];
  for (const [tool, byLanguage] of Object.entries(prompts)) {
    const spec = readFileSync(join(golden, "tools", `${tool}.spec`), "utf8");
    for (const lang of ["en", "ru"] as const) {
      byLanguage[lang].forEach((prompt, i) => {
        const id = `${tool}-${lang}-${String(i + 1).padStart(2, "0")}`;
        lines.push(JSON.stringify({ id, tool, lang, prompt, spec }));
      });
    }
  }
  writeFileSync(join(golden, "pairs.jsonl"), `${lines.join("\n")}\n`);
}

fillVectors();
buildPairs();
console.log("Golden vectors and pairs.jsonl written.");
