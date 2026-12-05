const specs = import.meta.glob<string>("../../../shared/golden/tools/*.spec", {
  query: "?raw",
  import: "default",
  eager: true,
});
const patches = import.meta.glob<string>("../../../shared/golden/patches/*.patch", {
  query: "?raw",
  import: "default",
  eager: true,
});

const nameOf = (path: string) =>
  path
    .split("/")
    .pop()
    ?.replace(/\.\w+$/, "") ?? path;

function byName(files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).map(([path, text]) => [nameOf(path), text]));
}

export const goldenSpecs: Readonly<Record<string, string>> = byName(specs);
export const goldenPatches: Readonly<Record<string, string>> = byName(patches);
export const goldenIds = Object.keys(goldenSpecs).sort();

const routes: [RegExp, string][] = [
  [/softmax|temperature|logit|температур/i, "softmax"],
  [/\bkv|cache|кэш/i, "kvcache"],
  [
    /\blr\b|learning rate|schedul|cosine|warmup|anneal|расписан|разогрев|косинус|скорост\S* обучения/i,
    "schedule",
  ],
  [/training|\btrain\b|epoch|steps|обучени|эпох|шаг/i, "training"],
  [/lora|rank|ранг|адаптер/i, "lora"],
  [/weight|vram|memory|gigabyte|\bgb\b|памят|вес|гб/i, "weights"],
  [/\bf1\b|precision|recall|confusion|classif|полнот|матриц|классиф/i, "metrics"],
  [/cost|price|spend|bill|token|стоимост|цен|стои/i, "cost"],
];

export function pickGolden(prompt: string): string {
  return routes.find(([pattern]) => pattern.test(prompt))?.[1] ?? "weights";
}
