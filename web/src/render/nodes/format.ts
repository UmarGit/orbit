export function formatNumber(value: number, digits?: number): string {
  if (!Number.isFinite(value)) return "–";
  const places = digits ?? (Number.isInteger(value) ? 0 : 2);
  return value.toLocaleString("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
}

export function digitsForStep(step: number): number {
  if (step >= 1) return 0;
  return Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
}

export function axisNumber(value: number): string {
  if (!Number.isFinite(value)) return "–";
  const size = Math.abs(value);
  if (size >= 1e4)
    return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const places = size >= 100 || Number.isInteger(value) ? 0 : size >= 1 ? 1 : size >= 0.01 ? 2 : 4;
  return formatNumber(value, places);
}
