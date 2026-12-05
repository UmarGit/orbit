import buildTemplate from "../../../shared/prompts/build.md?raw";
import patchTemplate from "../../../shared/prompts/patch.md?raw";
import { goldenPatches, goldenSpecs } from "../golden";
import { patchGrammar, specGrammar } from "./grammar";
import { normalizePaste } from "./paste";
import type { GenerateRequest } from "./types";

const buildExamples = ["weights", "softmax", "schedule"];
const patchExamples = ["weights", "kvcache", "schedule"];

const fill = (template: string, examples: string) =>
  template.replace("{{examples}}", examples.trim());

export const buildSystem = fill(
  buildTemplate,
  buildExamples.map((id) => goldenSpecs[id]?.trim()).join("\n\n"),
);

export const patchSystem = fill(
  patchTemplate,
  patchExamples
    .map((id) => `Spec:\n${goldenSpecs[id]?.trim()}\n\nPatch:\n${goldenPatches[id]?.trim()}`)
    .join("\n\n"),
);

export function buildRequest(prompt: string, temperature = 0): GenerateRequest {
  const input = normalizePaste(prompt);
  return {
    system: buildSystem,
    prompt: input,
    input,
    grammar: specGrammar,
    maxTokens: 1024,
    temperature,
  };
}

export function patchRequest(source: string, change: string): GenerateRequest {
  return {
    system: patchSystem,
    prompt: `Spec:\n${source.trim()}\n\nChange: ${change}`,
    input: `${source.trim()}\n---\n${change}`,
    grammar: patchGrammar,
    maxTokens: 256,
  };
}

export function specOfPatchPrompt(prompt: string): string {
  return prompt.match(/^Spec:\n([\s\S]*?)\n\nChange: /)?.[1] ?? "";
}
