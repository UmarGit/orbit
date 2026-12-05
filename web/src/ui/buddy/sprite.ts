export type Mood =
  | "idle"
  | "listening"
  | "thinking"
  | "talking"
  | "happy"
  | "confused"
  | "sleeping";

type Paint = "O" | "B" | "h" | "s" | "A" | "C" | "F";
export type Cell = readonly [x: number, y: number, paint: Paint];

const body = [
  "................",
  "................",
  "......OOOO......",
  "....OOBBBBOO....",
  "...OBhhBBBBBO...",
  "..OBhBBBBBBBBO..",
  "..OBBBBBBBBBBO..",
  "..OBBBBBBBBBBO..",
  "..OBBBBBBBBBBO..",
  "AAOBBBBBBBBBBOAA",
  ".AAAAAAAAAAAAAA.",
  "...OssssssssO...",
  "....OOssssOO....",
  "......OOOO......",
  "................",
  "................",
];

const eyes = [
  [5, 6],
  [10, 6],
] as const;
const cheeks = [
  [4, 8],
  [11, 8],
] as const;
const mouth = [7, 8] as const;

const glyphs = {
  z: ["OOO", "..O", ".O.", "OOO"],
  question: [".OO.", "O..O", "..O.", "....", "..O."],
  spark: [".O.", "OOO", ".O."],
} as const;

export const frameMs = 125;
const blinkEvery = 28;
const orbitFrames = 14;
const fidgetEvery = 80;

function lookOf(mood: Mood, t: number): number {
  if (mood === "listening") return 1;
  if (mood === "thinking") return [-1, -1, 0, 1, 1, 0][Math.floor(t / 4) % 6] ?? 0;
  if (mood === "idle") {
    const k = t % fidgetEvery;
    if (k >= 30 && k < 38) return -1;
    if (k >= 38 && k < 46) return 1;
  }
  return 0;
}

function offsetOf(mood: Mood, t: number): [dx: number, dy: number] {
  switch (mood) {
    case "happy":
      return [0, [0, -1, -2, -1, 0, 0, 0, 0][t % 8] ?? 0];
    case "idle":
      return [0, [0, -1, -1, 0][(t % fidgetEvery) - 60] ?? 0];
    case "listening":
      return [0, [0, 0, 0, 1, 1, 0][Math.floor(t / 2) % 6] ?? 0];
    case "thinking":
      return [0, Math.sin((t / orbitFrames) * Math.PI * 2) > 0.5 ? 1 : 0];
    case "talking":
      return [0, Math.floor(t / 2) % 2 === 0 ? -1 : 0];
    case "confused":
      return [[0, -1, 1, -1, 1, 0][t % 32] ?? 0, 0];
    default:
      return [0, 0];
  }
}

export function orbiCells(mood: Mood, t: number, still = false): Cell[] {
  const grid = body.map((row) => [...row]);
  const put = (x: number, y: number, paint: Paint) => {
    const row = grid[y];
    if (row && x >= 0 && x < row.length) row[x] = paint;
  };
  const frame = still ? 0 : t;
  const closed = mood === "sleeping" || (!still && frame % blinkEvery >= blinkEvery - 2);
  const look = lookOf(mood, frame);

  eyes.forEach(([x, y], i) => {
    const outward = i === 0 ? -1 : 1;
    if (closed) {
      put(x, y + 1, "O");
      put(x + outward, y + 1, "O");
    } else if (mood === "happy") {
      put(x - 1, y + 1, "O");
      put(x, y, "O");
      put(x + 1, y + 1, "O");
    } else if (mood === "confused" && i === 0) {
      for (const dx of [-1, 0, 1]) put(x + dx, y + 1, "O");
    } else {
      const tall = mood === "confused" ? 3 : 2;
      for (let k = 0; k < tall; k++) put(x + look, y - (tall - 2) + k, "O");
    }
  });

  if (mood !== "sleeping") for (const [x, y] of cheeks) put(x, y, "C");

  const [mx, my] = mouth;
  const open = mood === "talking" && Math.floor(frame / 2) % 2 === 0;
  if (mood === "happy") {
    for (const [x, y] of [
      [mx - 1, my],
      [mx, my],
      [mx + 1, my],
      [mx + 2, my],
      [mx, my + 1],
      [mx + 1, my + 1],
    ] as const)
      put(x, y, "O");
  } else if (open) {
    for (const [x, y] of [
      [mx, my],
      [mx + 1, my],
      [mx, my + 1],
      [mx + 1, my + 1],
    ] as const)
      put(x, y, "O");
  } else if (mood === "confused") {
    put(mx, my + 1, "O");
    put(mx + 1, my, "O");
  } else if (mood === "sleeping") {
    put(mx, my, "O");
  } else {
    put(mx - 1, my, "O");
    put(mx, my + 1, "O");
    put(mx + 1, my + 1, "O");
    put(mx + 2, my, "O");
  }

  const [dx, dy] = still ? [0, 0] : offsetOf(mood, frame);
  const cells: Cell[] = [];
  grid.forEach((row, y) => {
    row.forEach((paint, x) => {
      if (paint !== ".") cells.push([x + dx, y + dy, paint as Paint]);
    });
  });

  if (mood === "thinking") {
    const angle = (frame / orbitFrames) * Math.PI * 2;
    const x0 = Math.round(7 + Math.cos(angle) * 9);
    const y0 = Math.round(8.5 + Math.sin(angle) * 3.2);
    const moon: Cell[] = [
      [x0, y0, "A"],
      [x0 + 1, y0, "A"],
      [x0, y0 + 1, "A"],
      [x0 + 1, y0 + 1, "A"],
    ];
    if (Math.sin(angle) > 0) cells.push(...moon);
    else {
      const taken = new Set(cells.map(([x, y]) => `${x},${y}`));
      cells.unshift(...moon.filter(([x, y]) => !taken.has(`${x},${y}`)));
    }
  }

  const glyph = (name: keyof typeof glyphs, gx: number, gy: number, paint: Paint) => {
    glyphs[name].forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch === "O") cells.push([gx + x, gy + y, paint]);
      });
    });
  };
  if (mood === "sleeping") {
    const k = frame % 24;
    glyph("z", 13 + Math.floor(k / 8), 1 - Math.floor(k / 4), "F");
  }
  if (mood === "confused") glyph("question", 13, -1 + (Math.floor(frame / 6) % 2), "F");
  if (mood === "happy" && frame % 8 < 5) {
    glyph("spark", -1, 2, "A");
    glyph("spark", 14, 4, "A");
  }
  return cells;
}
