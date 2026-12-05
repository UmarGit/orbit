import type { SVGProps } from "react";

const paths = {
  plus: "M12 5v14M5 12h14",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4",
  chevronLeft: "M15.5 5l-7 7 7 7",
  refresh: "M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4",
  undo: "M9 14.5L4.5 10 9 5.5M4.5 10h10a5 5 0 0 1 0 10H12",
  flame:
    "M12 3.5c.5 3 5 5.5 5 11.5a5 5 0 0 1-10 0c0-2.4 1-4 2.2-5.1.2 1.9 1 3 2 3.3-.2-3.2.2-6.6.8-9.7Z",
  memory: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  chart: "M5 18.5h14M8 15.5v-5M12 15.5v-10M16 15.5v-3",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  layers: "M12 4l8 4-8 4-8-4 8-4ZM4 12l8 4 8-4M4 16l8 4 8-4",
  database:
    "M5 6c0-1.1 3.1-2 7-2s7 .9 7 2-3.1 2-7 2-7-.9-7-2ZM5 6v12c0 1.1 3.1 2 7 2s7-.9 7-2V6M5 12c0 1.1 3.1 2 7 2s7-.9 7-2",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM12 8v4l2.5 2.5",
  wave: "M3 17c1.5 0 2-10 4-10s3 0 6.5 5 5 5 7.5 5",
  target: "M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM12 12h.01",
  coin: "M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM14.5 9.5c-.5-.9-1.4-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.6-2.5-1.5M12 6.5V8M12 16v1.5",
} as const;

export type GlyphName = keyof typeof paths;

export function glyphFor(name: string): GlyphName {
  return Object.hasOwn(paths, name) ? (name as GlyphName) : "chart";
}

type Props = SVGProps<SVGSVGElement> & { name: GlyphName; size?: number };

export function Glyph({ name, size = 18, className, ...rest }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`block shrink-0 ${className ?? ""}`}
      {...rest}
    >
      <path d={paths[name]} />
    </svg>
  );
}
