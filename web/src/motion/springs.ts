export type Spring = {
  readonly type: "spring";
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
};

export const springs = {
  snappy: { type: "spring", stiffness: 520, damping: 42, mass: 1 },
  smooth: { type: "spring", stiffness: 260, damping: 32, mass: 1 },
} as const satisfies Record<string, Spring>;

export type SpringName = keyof typeof springs;

export const easeOut = [0.22, 1, 0.36, 1] as const;

export const fade = { duration: 0.42, ease: easeOut } as const;
export const quickFade = { duration: 0.18, ease: easeOut } as const;

export function dampingRatio({ stiffness, damping, mass }: Spring): number {
  return damping / (2 * Math.sqrt(stiffness * mass));
}
