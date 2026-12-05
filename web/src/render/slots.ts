import type { Kind } from "../spec";

export const slotHeights: Record<Exclude<Kind, "app" | "let">, number> = {
  slider: 56,
  number: 44,
  select: 60,
  toggle: 40,
  list: 44,
  stat: 60,
  bar: 176,
  line: 176,
  note: 36,
  preset: 58,
  flow: 96,
  check: 48,
  solve: 60,
  grid: 136,
  heat: 176,
  say: 44,
  dots: 158,
  suggest: 0,
};

export function gridHeight(rows: number): number {
  return 26 + (rows + 1) * 38;
}

export function presetHeight(count: number): number {
  return 26 + count * 32;
}

export const slotGap = 16;

export const canvasChrome = { header: 48, gap: 24 } as const;

export function columnHeight(heights: readonly number[]): number {
  if (heights.length === 0) return 0;
  return heights.reduce((sum, height) => sum + height, 0) + slotGap * (heights.length - 1);
}
