export const tints = ["graphite", "green", "orange", "purple", "pink", "blue", "yellow"] as const;
export type Tint = (typeof tints)[number];

export function tintColor(tint: string): string {
  const known = (tints as readonly string[]).includes(tint) ? tint : "graphite";
  return `var(--color-tint-${known})`;
}
