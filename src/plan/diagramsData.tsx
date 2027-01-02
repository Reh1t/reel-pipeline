import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { EASE, prog } from "../kit/motion";
import {
  calloutLabel,
  chartRows,
  decimalsOf,
  clampTo,
  diagramArea,
  numberOf,
  staggerStarts,
  strings,
} from "./diagramMath";
import {
  type DiagramProps,
  DRAW,
  FADE,
  Label,
  Stage,
  Stroke,
  textWidth,
} from "./diagrams";

const text = (v: unknown) => (typeof v === "string" ? v : ""); // as written, never blocks.json's example text

/** Two columns side by side (before/after, A vs B), split by a line; the winner's title is underlined in ink. */
export const Compare: React.FC<DiagramProps> = ({
  p,
  raw,
  draws,
  durationInFrames,
}) => {
  const { width, height, fps } = useVideoConfig();
  const A = diagramArea(width, height);
  const cols = [
    {
      title: text(raw.leftTitle),
      items: strings(raw.leftItems, [], draws.leftItems),
      side: "left",
    },
    {
      title: text(raw.rightTitle),
      items: strings(raw.rightItems, [], draws.rightItems),
      side: "right",
    },
  ];
  const side = text(raw.winner).trim().toLowerCase();
  const winner = side === "left" || side === "right" ? side : "";
  const rows = 1 + Math.max(...cols.map((c) => c.items.length));
  const starts = staggerStarts(rows, durationInFrames, fps);
  const mid = (A.left + A.right) / 2;
  const colW = (A.right - A.left) / 2 - A.label * 0.5;
  const rowH = Math.min(A.label * 2.4, (A.bottom - A.top) / rows);
  const top = A.top + (A.bottom - A.top - rowH * rows) / 2;
  const stroke = A.label * 0.07;
  return (
    <Stage
      svg={
        <>
          <Stroke
            d={`M${mid},${top} V${top + rowH * rows}`}
            at={starts[0]}
            color={p.accent}
            w={stroke}
          />
          {cols.map((c, k) =>
            c.side === winner ? (
              <Stroke
                key={k}
                d={`M${(k ? mid : A.left) + (A.right - A.left) / 4 - colW / 2 + A.label * 0.5},${top + rowH * 0.85} h${colW - A.label}`}
                at={starts[0] + DRAW}
                color={p.ink}
                w={stroke * 1.6}
              />
            ) : null,
          )}
        </>
      }
    >
      {cols.flatMap((c, k) => {
        const x = (k ? mid : A.left) + (A.right - A.left) / 4;
        const loser = winner !== "" && c.side !== winner;
        return [c.title, ...c.items].map((t, r) => (
          <Label
            key={`${k}-${r}`}
            x={x}
            y={top + rowH * (r + 0.5)}
            at={starts[r] + k * 4}
            size={A.label * (r ? 0.9 : 1.1)}
            weight={r ? 600 : 800}
            color={loser ? p.accent : p.ink}
            maxWidth={colW}
            maxLines={r ? 2 : undefined}
            oneLine={!r} // the winner's underline sits under one line
          >
            {t}
          </Label>
        ));
      })}
    </Stage>
  );
};

/** A half-dial that fills to `value` (0-100) while the number counts up, the label under it. */
export const Gauge: React.FC<DiagramProps> = ({ p, raw, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const A = diagramArea(width, height);
  const real = numberOf(raw.value); // missing or "lots" draws nothing, never a default number
  const value = clampTo(real, 0, 100); // the arc; the number prints as given
  const r = Math.min((A.right - A.left) / 2, (A.bottom - A.top) * 0.55) * 0.85;
  const cx = (A.left + A.right) / 2;
  const cy = (A.top + A.bottom) / 2 + r * 0.25;
  const fillAt = Math.round(fps * 0.4);
  const t = prog(
    frame,
    fillAt,
    Math.min(fps * 1.4, durationInFrames * 0.5),
    EASE.inOut,
  );
  const pt = (f: number) => [
    cx - r * Math.cos(Math.PI * f),
    cy - r * Math.sin(Math.PI * f),
  ];
  const [x0, y0] = pt(0);
  const [x1, y1] = pt(1);
  const [xv, yv] = pt((value / 100) * t);
  const w = A.label * 0.35;
  if (!Number.isFinite(real)) return null;
  return (
    <Stage
      svg={
        <>
          <Stroke
            d={`M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`}
            at={0}
            color={p.accent}
            w={w}
          />
          {value * t > 0 ? (
            <path
              d={`M${x0},${y0} A${r},${r} 0 0 1 ${xv},${yv}`}
              stroke={p.ink}
              strokeWidth={w}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
        </>
      }
    >
      <Label
        x={cx}
        y={cy - r * 0.3}
        at={fillAt}
        size={A.label * 2.4}
        weight={800}
        color={p.ink}
        maxWidth={r * 1.6}
        oneLine
      >
        {`${(real * t).toFixed(decimalsOf(real))}${text(raw.unit)}`}
      </Label>
      <Label
        x={cx}
        y={cy + A.label * 0.9}
        at={fillAt + 6}
        size={A.label}
        weight={600}
        color={p.accent}
        maxWidth={r * 2.2}
        oneLine
      >
        {text(raw.label)}
      </Label>
    </Stage>
  );
};

/** A label joined by a leader line to a point (x, y as shares of the frame): dot, then line, then label. */
export const Callout: React.FC<DiagramProps> = ({ p, raw }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const A = diagramArea(width, height);
  const x = clampTo(Number(p.x), 0, 1);
  const y = clampTo(Number(p.y), 0, 1);
  const label = text(raw.label);
  const maxWidth = width * 0.44;
  // shortcut: a label that wraps counts as all 3 lines; count its real lines if 2-line labels look too far off
  const lines = textWidth(label, A.label, 700) <= maxWidth ? 1 : 3;
  const L = calloutLabel(x, y, A, width, height, lines);
  const px = x * width;
  const py = y * height;
  const above = L.y < py;
  const dot = prog(frame, 0, FADE, EASE.snap);
  return (
    <Stage
      svg={
        <>
          <circle cx={px} cy={py} r={A.label * 0.22 * dot} fill={p.ink} />
          <circle
            cx={px}
            cy={py}
            r={A.label * 0.45 * dot}
            fill="none"
            stroke={p.ink}
            strokeWidth={A.label * 0.05}
            opacity={0.5}
          />
          <Stroke
            d={`M${px},${py} L${L.x},${L.y}`}
            at={FADE}
            color={p.ink}
            w={A.label * 0.06}
          />
        </>
      }
    >
      <Label
        x={L.x}
        y={L.y + A.label * (above ? -0.3 : 0.3)} // the line ends just short of the text
        anchor={above ? -100 : 0}
        at={FADE + DRAW}
        size={A.label}
        color={p.ink}
        maxWidth={maxWidth}
        maxLines={3}
      >
        {label}
      </Label>
    </Stage>
  );
};

/** Up to 6 horizontal bars growing in turn, one row each: label, bar, value at its end; the largest bar in ink. */
export const Chart: React.FC<DiagramProps> = ({
  p,
  raw,
  draws,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const A = diagramArea(width, height);
  const rows = chartRows(raw.values, raw.labels, draws.labels);
  const values = rows.map((r) => Math.max(0, r.value));
  const n = values.length;
  const starts = staggerStarts(n, durationInFrames, fps);
  const max = Math.max(...values, 0);
  const rowH = Math.min(A.label * 2, (A.bottom - A.top) / n);
  const top = A.top + (A.bottom - A.top - rowH * n) / 2;
  const barH = A.label * 0.55;
  const widestLabel = Math.max(
    0,
    ...rows.map((r) => textWidth(r.label, A.label, 600)),
  );
  const labelW = widestLabel
    ? Math.min((A.right - A.left) * 0.4, widestLabel + A.label * 0.4)
    : 0;
  const x0 = A.left + labelW;
  const shown = (i: number, t: number) =>
    `${(rows[i].value * t).toFixed(decimalsOf(rows[i].value))}${text(raw.unit)}`;
  const widest = Math.max(
    0,
    ...values.map((_, i) => textWidth(shown(i, 1), A.label, 800)),
  );
  const full = Math.max(
    (A.right - x0) * 0.5,
    Math.min((A.right - x0) * 0.75, A.right - x0 - widest - A.label * 0.4),
  );
  const grown = (i: number) => prog(frame, starts[i] + 4, fps * 0.6, EASE.out);
  const barW = (i: number) =>
    Math.max(barH, full * (max ? values[i] / max : 0) * grown(i));
  return (
    <Stage
      svg={values.map((v, i) => (
        <rect
          key={i}
          x={x0}
          y={top + rowH * (i + 0.5) - barH / 2}
          width={barW(i)}
          height={barH}
          rx={barH / 2}
          fill={v === max ? p.ink : p.accent}
          opacity={grown(i) > 0 ? 1 : 0}
        />
      ))}
    >
      {values.map((v, i) => (
        <React.Fragment key={i}>
          <Label
            x={A.left}
            y={top + rowH * (i + 0.5)}
            at={starts[i]}
            size={A.label}
            weight={600}
            color={p.ink}
            maxWidth={labelW - A.label * 0.3}
            oneLine
            align="left"
          >
            {rows[i].label}
          </Label>
          <Label
            x={x0 + barW(i) + A.label * 0.3}
            y={top + rowH * (i + 0.5)}
            at={starts[i] + 4}
            size={A.label}
            weight={800}
            color={p.ink}
            maxWidth={A.right - x0 - barW(i) - A.label * 0.3}
            align="left"
            oneLine
          >
            {shown(i, grown(i))}
          </Label>
        </React.Fragment>
      ))}
    </Stage>
  );
};
