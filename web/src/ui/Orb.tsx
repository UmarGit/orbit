import type { HTMLAttributes } from "react";
import { Glyph, glyphFor } from "./Glyph";
import { tintColor } from "./tint";

type Props = HTMLAttributes<HTMLSpanElement> & {
  tint: string;
  glyph: string;
  size?: number;
  flat?: boolean;
};

export function Orb({ tint, glyph, size = 40, flat = false, style, className, ...rest }: Props) {
  const color = tintColor(tint);
  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-pill ${flat ? "" : "shadow-orb"} ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        color,
        background: `radial-gradient(120% 120% at 30% 20%, color-mix(in oklch, ${color} 16%, white), color-mix(in oklch, ${color} 8%, white) 70%)`,
        border: `1px solid color-mix(in oklch, ${color} 18%, transparent)`,
        ...style,
      }}
      {...rest}
    >
      <Glyph name={glyphFor(glyph)} size={size * 0.45} />
    </span>
  );
}
