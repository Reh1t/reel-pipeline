/** The diagram blocks' pure parts (param checks, layout, reveal timing), free of Remotion so `node --test` runs them. */

/** The strings of a list param, at most `max` (each block's own cap, e.g. 5 steps), or the fallback when it has none. */
export function strings(
  v: unknown,
  fallback: readonly string[],
  max: number,
): string[] {
  const ok = Array.isArray(v)
    ? v.filter((s): s is string => typeof s === "string" && s.trim() !== "")
    : [];
  return (ok.length ? ok : fallback).slice(0, max);
}

/** A number as a plan may write it: 75 or "75". Anything else is no finite number. */
export const numberOf = (v: unknown) =>
  typeof v === "number" || (typeof v === "string" && v.trim())
    ? Number(v)
    : NaN;

/**
 * A chart's rows: each finite number of `values` with the label at the same index (a string or a number), at most
 * `max`. Bad entries drop their own row only, so labels stay on their bars and no number is made up.
 */
export function chartRows(values: unknown, labels: unknown, max: number) {
  const ls = Array.isArray(labels) ? labels : [];
  return (Array.isArray(values) ? values : [])
    .map((v, i) => ({
      value: numberOf(v),
      label:
        typeof ls[i] === "string" || Number.isFinite(ls[i])
          ? String(ls[i])
          : "",
    }))
    .filter((r) => Number.isFinite(r.value))
    .slice(0, max);
}

/** A value as the chart shows it: its own decimals, at most 2 (0.25 → "0.25", 4.6 → "4.6", 1200 → "1200"). */
export function decimalsOf(v: number) {
  const d = (String(v).split(".")[1] ?? "").length;
  return v !== 0 && Math.abs(v) < 0.01 ? Math.min(4, d || 4) : Math.min(2, d); // 0.001 stays 0.001
}

export const clampTo = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/**
 * Where a diagram may draw: inside the Reels/Shorts safe zone and above the karaoke caption (centred at 70% height),
 * with `label`, the smallest text size: 4% of frame height in 9:16 (the plan's readability rule).
 */
export function diagramArea(width: number, height: number) {
  const portrait = height > width;
  return {
    left: width * 0.1,
    right: width * 0.9,
    top: height * (portrait ? 0.15 : 0.12),
    bottom: height * 0.6, // the caption is centred at 70% in every aspect
    label: Math.max(height * 0.04, width * 0.03),
    portrait,
  };
}

/** The frame each of `n` parts starts to appear: evenly over the first 60% of the shot, at most 0.7 s apart. */
export function staggerStarts(
  n: number,
  durationInFrames: number,
  fps: number,
  lead = Math.round(fps * 0.2),
): number[] {
  const gap = Math.min(
    fps * 0.7,
    (durationInFrames * 0.6 - lead) / Math.max(1, n),
  );
  return Array.from({ length: n }, (_, i) =>
    Math.round(lead + Math.max(0, gap) * i),
  );
}

/**
 * Where the callout's leader line ends, the centre of its label of `lines` lines: on the side of the point with more
 * room, above it unless the label only fits, or fits better, below. The label's height counts, so all of it stays in the
 * area: near an edge, the line gets shorter.
 */
export function calloutLabel(
  x: number,
  y: number,
  area: ReturnType<typeof diagramArea>,
  width: number,
  height: number,
  lines: number,
) {
  const px = x * width;
  const py = y * height;
  const dx = width * 0.22 * (px > width / 2 ? -1 : 1);
  const rise = height * 0.11;
  const text = area.label * (0.3 + 1.1 * lines); // the gap after the line, then Label's line height
  const above =
    py - rise - text >= area.top || py - area.top > area.bottom - py;
  return {
    x: clampTo(px + dx, area.left + width * 0.22, area.right - width * 0.22), // half the label's 44% width
    y: above
      ? clampTo(py - rise, area.top + text, area.bottom)
      : clampTo(py + rise, area.top, area.bottom - text),
  };
}

/** A one-line label's font size: `size` when the text fits, else shrunk to fit, never below `min` of it (CSS then ellipsizes). */
export const fitSize = (
  textWidth: number,
  maxWidth: number,
  size: number,
  min = 0.75,
) =>
  textWidth <= maxWidth
    ? size
    : Math.max(size * min, (size * maxWidth) / textWidth);

/** Gap between `n` boxes along `span`: room for boxes of `box` each, kept between `lo` and `hi`. */
export const boxGap = (
  span: number,
  n: number,
  box: number,
  lo: number,
  hi: number,
) => clampTo((span - n * box) / Math.max(1, n - 1), lo, hi);
