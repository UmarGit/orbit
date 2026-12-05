import { goldenPatches, goldenSpecs, pickGolden } from "../golden";
import { applyPatch, PatchError, parsePatch, parseSpec } from "../spec";
import { patchSystem, specOfPatchPrompt } from "./prompts";
import type { GenerateRequest } from "./types";

function patchFor(source: string): string {
  const id = parseSpec(source).header?.id ?? "";
  const patch = goldenPatches[id] ?? "";
  try {
    let next = source;
    for (const op of parsePatch(patch)) next = applyPatch(next, op);
    return next === source ? "" : patch;
  } catch (error) {
    if (error instanceof PatchError) return "";
    throw error;
  }
}

export function goldenResponse(request: GenerateRequest): string {
  if (request.system === patchSystem) return patchFor(specOfPatchPrompt(request.prompt));
  return goldenSpecs[pickGolden(request.prompt)] ?? "";
}
