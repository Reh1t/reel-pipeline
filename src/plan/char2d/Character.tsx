import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  blinking,
  charParams,
  hash01,
  armOffset,
  isDark,
  poseAt,
  thinkPose,
  yawnOpen,
  yawnPose,
  type PoseFix,
  robeHem,
  skeleton,
  type CharParams,
  type CharStyle,
  LOOK,
  type Expression,
  type Pt,
} from "./rig";

export type { CharStyle } from "./rig";

/** Each look's think and yawn poses, fitted to its own head and arms. */
const fixFor = (look: CharStyle): PoseFix => ({
  think: thinkPose(LOOK[look].headR, LOOK[look].body),
  yawn: yawnPose(LOOK[look].headR, LOOK[look].body),
});
const FIX: Record<CharStyle, PoseFix> = {
  stickman: fixFor("stickman"),
  doodle: fixFor("doodle"),
  silhouette: fixFor("silhouette"),
  bold: fixFor("bold"),
};

const f = (n: number) => n.toFixed(1);

/** A line through the points; the doodle look bows each segment a little and re-draws it every 4 frames (boil). */
const strokePath = (pts: Pt[], wobble: number, seed: number): string => {
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (!wobble) {
      d += ` L${f(b.x)},${f(b.y)}`;
      continue;
    }
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const bow = (hash01(seed + i * 7.3) - 0.5) * len * 0.12 * wobble;
    const cx = (a.x + b.x) / 2 + (-(b.y - a.y) / len) * bow;
    const cy = (a.y + b.y) / 2 + ((b.x - a.x) / len) * bow;
    d += ` Q${f(cx)},${f(cy)} ${f(b.x)},${f(b.y)}`;
  }
  return d;
};

/** A slightly uneven circle (doodle head): 8 points, smoothed through their midpoints. */
const wobblyCircle = (r: number, seed: number): string => {
  const pts = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    const rr = r * (1 + (hash01(seed + i) - 0.5) * 0.07);
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr };
  });
  const mid = (i: number) => {
    const a = pts[i % 8];
    const b = pts[(i + 1) % 8];
    return `${f((a.x + b.x) / 2)},${f((a.y + b.y) / 2)}`;
  };
  let d = `M${mid(0)}`;
  for (let i = 1; i <= 8; i++)
    d += ` Q${f(pts[i % 8].x)},${f(pts[i % 8].y)} ${mid(i)}`;
  return `${d} Z`;
};

/** Brow tilt (inner end up is positive) and lift, per expression. */
const BROW: Record<Expression, [number, number]> = {
  neutral: [0, 0],
  happy: [0, 0.06],
  sad: [0.16, 0],
  surprised: [0, 0.14],
  angry: [-0.18, -0.04],
  yawn: [0.12, 0.1],
};

const Face: React.FC<{
  r: number;
  ink: string;
  expression: Expression;
  open: number; // 0..1 while talking or yawning, else -1
  blink: boolean;
  brows: boolean;
}> = ({ r, ink, expression, open, blink, brows }) => {
  const yawn = expression === "yawn";
  const fx = r * 0.2; // features turn toward the facing side
  const eyeR = r * (expression === "surprised" ? 0.12 : 0.095);
  const w = r * 0.22;
  const my = r * 0.4;
  const [tilt, lift] = BROW[expression];
  const showBrows = brows || expression === "angry" || expression === "sad";
  const mouth =
    open >= 0
      ? null
      : expression === "happy"
        ? `M${-w},${my - 2} Q0,${my + w * 1.2} ${w},${my - 2}`
        : expression === "sad"
          ? `M${-w},${my + 4} Q0,${my - w * 0.9} ${w},${my + 4}`
          : expression === "angry"
            ? `M${-w * 0.8},${my + 2} Q0,${my - w * 0.4} ${w * 0.8},${my + 2}`
            : expression === "surprised"
              ? null
              : `M${-w * 0.8},${my} L${w * 0.8},${my}`;
  return (
    <g transform={`translate(${f(fx)},0)`} stroke={ink} fill={ink}>
      {yawn &&
        [-1, 1].map((side) => (
          // eyes squeezed shut: a thick downward arc each
          <path
            key={side}
            d={`M${side * r * 0.34 - r * 0.15},${-r * 0.1} Q${side * r * 0.34},${r * 0.04} ${side * r * 0.34 + r * 0.15},${-r * 0.1}`}
            fill="none"
            strokeWidth={r * 0.09}
            strokeLinecap="round"
          />
        ))}
      {!yawn &&
        [-1, 1].map((side) => (
          <ellipse
            key={side}
            cx={side * r * 0.34}
            cy={-r * 0.08}
            rx={eyeR}
            ry={blink ? eyeR * 0.15 : eyeR}
            stroke="none"
          />
        ))}
      {showBrows &&
        [-1, 1].map((side) => {
          const y = -r * (0.42 + lift);
          const x0 = side * r * 0.16; // inner end
          const x1 = side * r * 0.5;
          return (
            <line
              key={side}
              x1={x0}
              y1={y - tilt * r}
              x2={x1}
              y2={y + tilt * r * 0.3}
              strokeWidth={r * 0.1}
              strokeLinecap="round"
            />
          );
        })}
      {mouth && (
        <path
          d={mouth}
          fill="none"
          strokeWidth={r * 0.1}
          strokeLinecap="round"
        />
      )}
      {open >= 0 && !yawn && (
        <ellipse cx={0} cy={my} rx={r * 0.17} ry={r * (0.04 + 0.15 * open)} />
      )}
      {open >= 0 && yawn && (
        // a tall, filled oval that grows downward as the jaw drops
        <ellipse
          cx={0}
          cy={my + r * 0.1 * open}
          rx={r * (0.12 + 0.08 * open)}
          ry={r * (0.05 + 0.3 * open)}
        />
      )}
      {open < 0 && expression === "surprised" && (
        <ellipse
          cx={0}
          cy={my}
          rx={r * 0.12}
          ry={r * 0.16}
          fill="none"
          strokeWidth={r * 0.1}
        />
      )}
    </g>
  );
};

/** The unit vector across the body (toward the facing side), perpendicular to the spine. */
const across = (s: ReturnType<typeof skeleton>): Pt => {
  const ux = s.neck.x - s.hip.x;
  const uy = s.neck.y - s.hip.y;
  const len = Math.hypot(ux, uy) || 1;
  return { x: -uy / len, y: ux / len };
};

/** A silhouette torso: a short neck, round shoulders, a narrower waist, then the hips, along the spine. */
const torsoShape = (s: ReturnType<typeof skeleton>): string => {
  const n = across(s);
  const p = (k: number, w: number) => {
    const x = s.hip.x + (s.neck.x - s.hip.x) * k + n.x * w;
    const y = s.hip.y + (s.neck.y - s.hip.y) * k + n.y * w;
    return `${f(x)},${f(y)}`;
  };
  const half = (side: number) =>
    side > 0
      ? `L${p(0.93, 7)} Q${p(0.93, 21)} ${p(0.8, 21)} L${p(0.45, 14)} L${p(0, 15)}`
      : `L${p(0, -15)} L${p(0.45, -14)} L${p(0.8, -21)} Q${p(0.93, -21)} ${p(0.93, -7)}`;
  return `M${p(1.02, 6)} ${half(1)} ${half(-1)} L${p(1.02, -6)} Z`;
};

/** The doodle's body: a filled oval along the spine, from the hip to just under the head. */
const Bean: React.FC<{
  s: ReturnType<typeof skeleton>;
  ink: string;
  fill: string;
  line: number;
}> = ({ s, ink, fill, line }) => {
  const dx = s.neck.x - s.hip.x;
  const dy = s.neck.y - s.hip.y;
  const len = Math.hypot(dx, dy);
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  return (
    <ellipse
      cx={s.hip.x + dx * 0.5}
      cy={s.hip.y + dy * 0.5}
      rx={len * 0.3}
      ry={len * 0.58}
      transform={`rotate(${f(deg)},${f(s.hip.x + dx * 0.5)},${f(s.hip.y + dy * 0.5)})`}
      fill={fill}
      stroke={ink}
      strokeWidth={line}
    />
  );
};

/** Robe, scarf or cap over a silhouette: plain shapes in the figure's own colour, no faces, no features. */
const Garments: React.FC<{
  s: ReturnType<typeof skeleton>;
  r: number;
  c: CharParams;
}> = ({ s, r, c }) => {
  const hem = robeHem(s);
  const n = across(s);
  // down the spine, so the drape follows a lean
  const dl = Math.hypot(s.hip.x - s.neck.x, s.hip.y - s.neck.y) || 1;
  const dn = { x: (s.hip.x - s.neck.x) / dl, y: (s.hip.y - s.neck.y) / dl };
  const sh = (w: number, d = 0) =>
    `${f(s.shoulder.x + n.x * w + dn.x * d)},${f(s.shoulder.y + n.y * w + dn.y * d)}`;
  const midY = (s.shoulder.y + hem.y) / 2;
  const { x: hx, y: hy } = s.head;
  const hemL = `${f(hem.x - hem.w - 13)},${f(hem.y)}`;
  const hemR = `${f(hem.x + hem.w + 13)},${f(hem.y)}`;
  return (
    <g fill={c.color} stroke="none">
      {c.outfit === "robe" && (
        // an abaya: rounded shoulders, then the cloth falls and flares a little to a hem that bows up off the ground
        <path
          d={`M${sh(-7, -10)} L${sh(-10, -6)} Q${sh(-19, -4)} ${sh(-23, 13)} C${sh(-24, 50)} ${f(hem.x - hem.w - 4)},${f(midY + 24)} ${hemL} Q${f(hem.x)},${f(hem.y - 4)} ${hemR} C${f(hem.x + hem.w + 4)},${f(midY + 24)} ${sh(24, 50)} ${sh(23, 13)} Q${sh(19, -4)} ${sh(10, -6)} L${sh(7, -10)} Z`}
        />
      )}
      {c.headwear === "scarf" && (
        // a hijab: round over the head, down the cheeks, then a short cape over the shoulders with a soft lower edge
        <path
          d={`M${f(hx - r * 1.18)},${f(hy)} A${r * 1.18},${r * 1.22} 0 0 1 ${f(hx + r * 1.18)},${f(hy)} Q${f(hx + r * 1.15)},${f(hy + r)} ${f(hx + r * 0.85)},${f(hy + r * 1.25)} Q${sh(19, -6)} ${sh(24, 14)} Q${sh(0, 34)} ${sh(-24, 14)} Q${sh(-19, -6)} ${f(hx - r * 0.85)},${f(hy + r * 1.25)} Q${f(hx - r * 1.15)},${f(hy + r)} ${f(hx - r * 1.18)},${f(hy)} Z`}
        />
      )}
      {c.headwear === "cap" && (
        // a kufi: a soft dome a little wider than the head, so its rim shows as a small step at the temples
        <path
          d={`M${f(hx - r * 1.02)},${f(hy - r * 0.32)} C${f(hx - r * 0.98)},${f(hy - r * 1.5)} ${f(hx + r * 0.98)},${f(hy - r * 1.5)} ${f(hx + r * 1.02)},${f(hy - r * 0.32)} Q${f(hx)},${f(hy - r * 0.48)} ${f(hx - r * 1.02)},${f(hy - r * 0.32)} Z`}
        />
      )}
    </g>
  );
};

/** A silhouette limb: one filled shape that narrows from root to tip, round at every joint (no knobs). */
const taper = (pts: Pt[], ws: number[]): string => {
  let d = "";
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / l;
    const ny = (b.x - a.x) / l;
    const [ha, hb] = [ws[i - 1] / 2, ws[i] / 2];
    d += `M${f(a.x + nx * ha)},${f(a.y + ny * ha)} L${f(b.x + nx * hb)},${f(b.y + ny * hb)} L${f(b.x - nx * hb)},${f(b.y - ny * hb)} L${f(a.x - nx * ha)},${f(a.y - ny * ha)} Z `;
  }
  // a circle per joint, as wide as the limb there, so the segments meet smoothly
  return pts.reduce(
    (acc, p, i) =>
      `${acc}M${f(p.x - ws[i] / 2)},${f(p.y)} a${f(ws[i] / 2)},${f(ws[i] / 2)} 0 1 0 ${f(ws[i])},0 a${f(ws[i] / 2)},${f(ws[i] / 2)} 0 1 0 ${f(-ws[i])},0 Z `,
    d,
  );
};

/** One figure in its own units (feet at 0,0, facing right); `seed` varies the doodle wobble and the blink. */
export const Figure: React.FC<{
  look: CharStyle;
  c: CharParams;
  t: number; // seconds into the shot
  shotT?: number; // the shot's own clock when t is shifted (a crowd's cycles); the yawn opens on it
  frame: number;
  seed?: number;
}> = ({ look, c, t, shotT = t, frame, seed = 0 }) => {
  const L = LOOK[look];
  const silhouette = look === "silhouette";
  const bold = look === "bold";
  const { angles, pose } = poseAt(c.pose, c.poses, t, FIX[look]);
  const s = skeleton(angles, L.headR, Math.sin(t * 1.8 + seed), L.body);
  const boil = L.wobble ? Math.floor(frame / 4) * 31 + seed * 101 : 0;
  const line = (pts: Pt[], k: number, w = L.line) => {
    const d = strokePath(pts, L.wobble, boil + k * 13);
    const path = (stroke: string, sw: number) => (
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
    // bold: the limb in the fill colour over a wider stroke of the ink, so it reads as an outlined shape
    return bold ? (
      <>
        {path(c.color, w + 7)}
        {path(c.fill, w)}
      </>
    ) : (
      path(c.color, w)
    );
  };
  // silhouettes taper (upper limb wider than lower); line looks keep one stroke so the joints stay clean
  const n = across(s);
  // arms start at the edge of the body (the doodle's bean, the silhouette's shoulder), legs at the hip joints
  // a folded arm (the think pose) comes in from the body's edge to the spine, smoothly as it folds
  const armF = armOffset(L.arm, angles[3]);
  const armB = armOffset(L.arm, angles[5]);
  const legOff = silhouette ? 6 : 0;
  const robed = silhouette && c.outfit === "robe"; // the robe hides the legs, its hem sways instead
  const side = (p: Pt, off: number): Pt => ({
    x: p.x + n.x * off,
    y: p.y + n.y * off,
  });
  const limb = (a: Pt, b: Pt, e: Pt, k: number, w: number, off: number) => {
    const [a2, b2, e2] = [a, b, e].map((p) => side(p, off));
    if (!silhouette) return line([a2, b2, e2], k);
    const w0 = L.line * w;
    return (
      <path
        d={taper([a2, b2, e2], [w0, w0 * 0.72, w0 * 0.5])}
        fill={c.color}
        fillRule="nonzero"
      />
    );
  };
  // the doodle's hands: a dot at the end of each arm, drawn with its arm so the body covers the back one
  const hand = (h: Pt, off: number) =>
    look === "doodle" && (
      <circle
        cx={side(h, off).x}
        cy={side(h, off).y}
        r={L.line * 0.75}
        fill={c.color}
      />
    );
  const talking = c.talking || pose === "talk";
  // a mouth that opens and closes in an uneven rhythm, not a metronome
  const yawning = c.expression === "yawn" ? yawnOpen(c, shotT) : -1;
  const open =
    yawning >= 0
      ? yawning
      : talking
        ? Math.max(0, Math.sin(t * 15) * 0.6 + Math.sin(t * 6.3 + seed) * 0.4)
        : -1;
  const blink = blinking(frame, seed);
  return (
    <g>
      {limb(s.shoulder, s.elbowB, s.handB, 1, 0.8, -armB)}
      {hand(s.handB, -armB)}
      {!robed && limb(s.hip, s.kneeB, s.footB, 2, 1.15, -legOff)}
      {!robed && limb(s.hip, s.kneeF, s.footF, 3, 1.15, legOff)}
      {silhouette ? (
        <>
          {!robed && (
            <path
              d={torsoShape(s)}
              fill={c.color}
              stroke={c.color}
              strokeWidth={8}
              strokeLinejoin="round"
            />
          )}
          <Garments s={s} r={L.headR} c={c} />
        </>
      ) : look === "doodle" ? (
        <Bean s={s} ink={c.color} fill={c.fill} line={L.line} />
      ) : (
        line([s.hip, s.neck], 4, L.torso)
      )}
      {limb(s.shoulder, s.elbowF, s.handF, 5, 0.8, armF)}
      {hand(s.handF, armF)}
      <g transform={`translate(${f(s.head.x)},${f(s.head.y)})`}>
        {L.wobble ? (
          <path
            d={wobblyCircle(L.headR, boil)}
            fill={c.fill}
            stroke={c.color}
            strokeWidth={L.line}
          />
        ) : (
          <ellipse
            rx={L.headR * (silhouette ? 0.92 : 1)}
            ry={L.headR * (silhouette ? 1.08 : 1)}
            fill={silhouette ? c.color : c.fill}
            stroke={c.color}
            strokeWidth={silhouette ? 0 : bold ? 3.5 : L.line}
          />
        )}
        {!silhouette && (
          <g transform={`rotate(${f(s.headTilt * 0.5)})`}>
            <Face
              r={L.headR}
              ink={bold && isDark(c.fill) ? "#FFFFFF" : c.color}
              // before a keyed yawn starts, the face waits as neutral
              expression={
                c.expression === "yawn" && yawning < 0
                  ? "neutral"
                  : c.expression
              }
              open={open}
              blink={blink}
              brows={look === "doodle"}
            />
          </g>
        )}
      </g>
    </g>
  );
};

/** Unit height of a standing figure; `scale: 1` makes it 40% of the canvas height. */
export const UNIT = 200;

/** A character layer: params from the plan, placed by x/y (fractions of the canvas, y = where the feet stand). */
export const CharacterLayer: React.FC<{
  look: CharStyle;
  params: Record<string, unknown>;
  width: number;
  height: number;
}> = ({ look, params, width, height }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = charParams(params);
  const style = look === "stickman" && c.look === "bold" ? "bold" : look;
  const k = (c.scale * 0.4 * height) / UNIT;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g
        transform={`translate(${f(c.x * width)},${f(c.y * height)}) scale(${c.facing === "left" ? -k : k},${k})`}
      >
        <Figure
          look={style}
          c={c}
          t={frame / fps}
          frame={frame}
          seed={Math.round(c.x * 997)}
        />
      </g>
    </svg>
  );
};
