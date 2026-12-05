const easeInOut = (t: number) => 0.5 - Math.cos(Math.PI * t) / 2;

// Runs on its own requestAnimationFrame clock: store updates fired from inside Motion's frame loop re-enter it and finish the sweep in a few frames.
export function playSweep(
  onUpdate: (t: number) => void,
  onDone: () => void,
  duration = 4,
): () => void {
  let start: number | null = null;
  let id = requestAnimationFrame(function step(now) {
    start ??= now;
    const t = Math.min(1, (now - start) / (duration * 1000));
    onUpdate(easeInOut(t));
    if (t < 1) id = requestAnimationFrame(step);
    else onDone();
  });
  return () => cancelAnimationFrame(id);
}
