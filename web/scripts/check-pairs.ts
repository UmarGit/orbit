import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { runnerImport } from "vite";

type Module = typeof import("../eval/pairs.ts");

const args = process.argv.slice(2);
const keepAt = args.indexOf("--keep");
const keep = keepAt === -1 ? null : resolve(args.splice(keepAt, 2)[1] ?? "");
const target = resolve(
  args[0] ?? join(import.meta.dirname, "../../research/data/orbit_v3_checked"),
);
const files = target.endsWith(".jsonl")
  ? [target]
  : readdirSync(target)
      .filter((name) => name.endsWith(".jsonl"))
      .map((name) => join(target, name));

const { module } = await runnerImport<Module>(join(import.meta.dirname, "../eval/pairs.ts"), {
  configFile: false,
  logLevel: "error",
});

type Score = ReturnType<Module["scorePrediction"]>;

function report(scores: { task: string; family: string; score: Score }[]): void {
  for (const task of ["build", "patch"]) {
    const rows = scores.filter((row) => row.task === task);
    if (rows.length === 0) continue;
    const count = (test: (score: Score) => boolean) => rows.filter((row) => test(row.score)).length;
    const valid = count((score) => score.valid);
    const inexact = count((score) => score.valid && !score.exact);
    console.log(
      `${task}: ${rows.length} predictions, exact ${count((score) => score.exact)}, valid ${valid}`,
    );
    if (task === "build") {
      const wrong = rows.filter((row) => row.score.routed === false);
      console.log(`  routing: ${rows.length - wrong.length}/${rows.length} pick the right tool`);
      const byFamily = new Map<string, number>();
      for (const row of wrong) byFamily.set(row.family, (byFamily.get(row.family) ?? 0) + 1);
      if (byFamily.size > 0)
        console.log(`  wrong tool: ${[...byFamily].map(([name, n]) => `${name} ${n}`).join(", ")}`);
    }
    const silent = count((score) => score.valid && score.formula === true);
    const unshared = count((score) => score.valid && !score.exact && score.formula === null);
    console.log(
      `  silent errors: ${silent}/${valid} valid rows on the right tool compute a different value than the reference at random inputs` +
        ` (${inexact} valid but inexact, ${unshared} not compared)`,
    );
    console.log(
      `  wrong defaults only: ${count((score) => score.valid && score.formula === false && score.values === true)}`,
    );
  }
}

let failed = 0;
const scores: { task: string; family: string; score: Score }[] = [];
for (const file of files) {
  const rows = readFileSync(file, "utf8").trim().split("\n");
  const byFamily = new Map<string, number>();
  let bad = 0;
  const passing: string[] = [];
  rows.forEach((raw, i) => {
    const pair = JSON.parse(raw);
    byFamily.set(pair.family, (byFamily.get(pair.family) ?? 0) + 1);
    if (typeof pair.want === "string")
      scores.push({ task: pair.task, family: pair.family, score: module.scorePrediction(pair) });
    const check = module.checkPair(pair);
    if (check.ok) {
      passing.push(raw);
      return;
    }
    bad += 1;
    if (bad <= 5)
      console.log(`${file}:${i + 1} ${pair.task} ${pair.family}\n  ${check.problems.join("\n  ")}`);
  });
  failed += bad;
  if (keep) {
    mkdirSync(keep, { recursive: true });
    writeFileSync(join(keep, basename(file)), `${passing.join("\n")}\n`);
  }
  console.log(`${file}: ${rows.length} rows, ${bad} failed, ${byFamily.size} families`);
}
if (scores.length > 0) report(scores);
if (keep) console.log(`Passing rows written to ${keep}`);
process.exit(failed > 0 && !keep ? 1 : 0);
