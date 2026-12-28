/**
 * fx.bubble geometry, kept free of React so `node --test` runs it (scripts/plan/char2d.test.mjs).
 * Units: pixels, origin at the bubble's centre, y down.
 */
export type P = [number, number];

/**
 * The speech tail toward (tx, ty): its two root corners (inside the box), its tip, and a fill-only patch that covers
 * the box's outline across the tail opening, so box and tail read as one shape. null when the tip is inside the
 * bubble (no tail to draw) or the sizes are not usable.
 */
export function bubbleTail(
  w: number,
  h: number,
  tx: number,
  ty: number,
  stroke: number,
): { root: [P, P]; tip: P; patch: P[] } | null {
  const len = Math.hypot(tx, ty);
  if (!(w > 0 && h > 0 && len > 0)) return null;
  const [ux, uy] = [tx / len, ty / len];
  const ellipse = 1 / Math.hypot(ux / (w / 2), uy / (h / 2)); // centre to the ellipse inside the box
  if (!(len > ellipse)) return null;
  const box = Math.min(w / 2 / Math.abs(ux), h / 2 / Math.abs(uy)); // centre to the box's border
  const d0 = ellipse * 0.85;
  const hw = Math.min(w, h) * 0.2; // the tail's half-width at its root
  const half = (d: number) => (hw * (len - d)) / (len - d0);
  const pt = (d: number, side: number, s: number): P => [
    ux * d - uy * side * s,
    uy * d + ux * side * s,
  ];
  const d1 = Math.max(d0, Math.min(box + stroke, len - stroke));
  const inset = (d: number) => Math.max(0, half(d) - stroke * 0.6); // stay inside the tail's own outline
  return {
    root: [pt(d0, -1, hw), pt(d0, 1, hw)],
    tip: [tx, ty],
    patch: [
      pt(d0, -1, inset(d0)),
      pt(d1, -1, inset(d1)),
      pt(d1, 1, inset(d1)),
      pt(d0, 1, inset(d0)),
    ],
  };
}

/**
 * A font size (px) at most `size` at which `text` fits inside a w × h box with a margin: by area for the whole text
 * and by width for its longest word. shortcut: an estimate (bold glyph about 0.6 em, ragged lines), not a measured
 * layout; measure the text if bubbles start to clip.
 */
export function fitFont(
  text: string,
  size: number,
  w: number,
  h: number,
): number {
  const n = text.length;
  if (!n) return size;
  const longest = Math.max(...text.split(/\s+/).map((s) => s.length));
  const byArea = Math.sqrt((0.45 * w * h) / (n * 0.6 * 1.15));
  const byWord = (0.8 * w) / (longest * 0.6);
  return Math.max(1, Math.min(size, byArea, byWord));
}
