import { measureText } from "@remotion/layout-utils";
import { LUCIDE, resolveIcon } from "./icons";
import React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { SPRING } from "../../kit/motion/tokens";
import { useTheme } from "../../kit/motion/theme";
import { bubbleTail, fitFont, type P } from "./bubble";
import { Figure } from "./Character";
import {
  charParams,
  crowdFill,
  crowdInk,
  crowdSlots,
  hash01,
  LOOK_SCALE,
  POSES,
  type CharStyle,
} from "./rig";
import { SKIES, skyGlow } from "./sky";

/**
 * Our own drawn icons in a 100×100 box, drawn as round-capped lines; prop.icon tries them first, then Lucide's open
 * set (ISC, see ./icons). SOLID ones are always filled;
 * FILLABLE ones are one closed shape, so `solid: true` may fill them (sun rays or clock hands would vanish).
 */
export const ICONS: Record<string, string> = {
  phone:
    "M38,10 H62 Q70,10 70,18 V82 Q70,90 62,90 H38 Q30,90 30,82 V18 Q30,10 38,10 Z M45,80 H55",
  book: "M50,26 C40,18 22,18 12,22 V80 C22,76 40,76 50,84 C60,76 78,76 88,80 V22 C78,18 60,18 50,26 Z M50,26 V84",
  house: "M14,50 L50,18 L86,50 M24,42 V86 H76 V42 M42,86 V64 H58 V86",
  heart:
    "M50,84 C20,62 10,46 14,32 C18,18 38,14 50,30 C62,14 82,18 86,32 C90,46 80,62 50,84 Z",
  clock: "M50,14 A36,36 0 1 1 49.9,14 Z M50,30 V50 L64,60",
  lightbulb:
    "M38,64 C28,56 22,46 24,36 C27,22 38,14 50,14 C62,14 73,22 76,36 C78,46 72,56 62,64 V72 H38 Z M41,81 H59 M44,89 H56",
  money:
    "M16,28 H84 Q90,28 90,34 V66 Q90,72 84,72 H16 Q10,72 10,66 V34 Q10,28 16,28 Z M50,40 A10,10 0 1 1 49.9,40 Z M23,50 H25 M75,50 H77",
  mosque:
    "M24,90 V60 H76 V90 Z M30,60 C30,44 42,38 50,26 C58,38 70,44 70,60 Z M48.5,26 V14 H51.5 V26 Z M9,90 V34 L14,20 L19,34 V90 Z M81,90 V34 L86,20 L91,34 V90 Z",
  tree: "M50,90 V58 M50,70 L40,62 M50,40 m-26,0 a26,24 0 1 0 52,0 a26,24 0 1 0 -52,0",
  sun: "M50,34 A16,16 0 1 1 49.9,34 Z M50,10 V20 M50,80 V90 M10,50 H20 M80,50 H90 M22,22 L29,29 M71,71 L78,78 M78,22 L71,29 M29,71 L22,78",
  moon: "M60,14 A36,36 0 1 0 86,66 A28,28 0 1 1 60,14 Z",
};
const SOLID = new Set(["mosque", "moon"]);
const FILLABLE = new Set(["heart"]);

const num = (v: unknown, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : d;
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
const low = (v: unknown) => str(v, "").trim().toLowerCase();
/** A named entry, case-insensitive; never an inherited key such as "constructor". */
const pick = <T,>(table: Record<string, T>, name: unknown, d: string): T => {
  const k = low(name);
  return Object.hasOwn(table, k) ? table[k] : table[d];
};

/** prop.icon: an icon that pops in at `at` seconds; size is a fraction of the canvas width. */
export const IconLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const choice = resolveIcon(params.name, Object.keys(ICONS));
  const name = choice.own ?? "";
  const size = num(params.size, 0.18) * width;
  const at = num(params.at, 0) * fps;
  const pop = spring({ frame: frame - at, fps, config: SPRING.pop });
  const color = str(params.color, "#1C1C1E");
  const solid =
    SOLID.has(name) || (FILLABLE.has(name) && params.solid === true);
  const box: React.CSSProperties = {
    position: "absolute",
    left: num(params.x, 0.5) * width - size / 2,
    top: num(params.y, 0.5) * height - size / 2,
    transform: `scale(${pop})`,
    overflow: "visible",
  };
  if (choice.lucide) {
    const Lucide = LUCIDE[choice.lucide];
    // Lucide draws on a 24 grid: the same line weight as ours (weight of 100) is weight * 0.24
    return (
      <Lucide
        size={size}
        color={color}
        strokeWidth={num(params.weight, 6) * 0.24}
        absoluteStrokeWidth={false}
        fill="none" // solid would fill every part, hiding inner marks (ShieldCheck's tick)
        style={box}
      />
    );
  }
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} style={box}>
      <path
        d={ICONS[name]}
        fill={solid ? color : "none"}
        fillRule="evenodd"
        stroke={solid ? "none" : color}
        strokeWidth={num(params.weight, 6)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** bg.sky: a gradient sky, stars that twinkle, a sun or moon, and a dark ground for silhouettes to stand on. */
export const SkyLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const [top, bottom, presetStars, presetBody, presetGlow] = pick(
    SKIES,
    params.preset,
    "dusk",
  );
  const n = num(params.stars, -1);
  const stars = Math.min(300, Math.floor(n < 0 ? presetStars : n));
  const body = low(params.body) || presetBody;
  const bx = num(params.bodyX, 0.72) * width;
  const by = num(params.bodyY, 0.2) * height;
  const br = width * 0.06;
  const ground = str(params.ground, "#0E0E12");
  const gy = height * 0.86;
  const glow = skyGlow(
    params.glow,
    presetGlow,
    (c) => typeof CSS === "undefined" || CSS.supports("color", c),
  );
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${str(params.top, "") || top}, ${str(params.bottom, "") || bottom})`,
      }}
    >
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0 }}
      >
        <radialGradient id="plan-sky-glow">
          <stop offset="0" stopColor="#FFF6E0" stopOpacity={0.35} />
          <stop offset="1" stopColor="#FFF6E0" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="plan-sky-backlight">
          <stop offset="0" stopColor={glow} stopOpacity={0.6} />
          <stop offset="0.55" stopColor={glow} stopOpacity={0.22} />
          <stop offset="1" stopColor={glow} stopOpacity={0} />
        </radialGradient>
        {glow !== "none" && (
          // a backlight on the horizon behind the figures (glowX/glowY place its centre)
          <ellipse
            cx={num(params.glowX, 0.5) * width}
            cy={num(params.glowY, 0.72) * height}
            rx={width * 0.8}
            ry={height * 0.34}
            fill="url(#plan-sky-backlight)"
          />
        )}
        {Array.from({ length: stars }, (_, i) => (
          <circle
            key={i}
            cx={hash01(i * 3 + 1) * width}
            cy={hash01(i * 3 + 2) ** 1.6 * height * 0.62}
            r={1 + hash01(i * 3 + 3) * 2.2}
            fill="#FFFFFF"
            opacity={0.35 + 0.45 * Math.abs(Math.sin(frame / 22 + i))}
          />
        ))}
        {body === "moon" && (
          <>
            <circle cx={bx} cy={by} r={br * 3} fill="url(#plan-sky-glow)" />
            <path
              d={`M${bx},${by - br} A${br},${br} 0 1 0 ${bx + br * 0.72},${by + br * 0.69} A${br * 0.82},${br * 0.82} 0 1 1 ${bx},${by - br} Z`}
              fill="#F4EEDC"
            />
          </>
        )}
        {body === "sun" && (
          <>
            <circle cx={bx} cy={by} r={br * 3} fill="url(#plan-sky-glow)" />
            <circle cx={bx} cy={by} r={br} fill="#FFF1CF" />
          </>
        )}
        {ground && (
          <path
            d={`M0,${gy} Q${width * 0.3},${gy - height * 0.025} ${width * 0.55},${gy - height * 0.008} T${width},${gy - height * 0.02} V${height} H0 Z`}
            fill={ground}
          />
        )}
      </svg>
    </AbsoluteFill>
  );
};

/** bg.paper: off-white paper with a faint grain for doodle scenes. */
export const PaperLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const { width, height } = useVideoConfig();
  const grain = Math.max(0, Math.min(1, num(params.grain, 0.5)));
  return (
    <AbsoluteFill style={{ backgroundColor: str(params.color, "#F6F3EC") }}>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0 }}
      >
        <filter id="plan-paper-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves={2}
            seed={3}
          />
          <feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.28  0 0 0 0 0.25  0 0 0 0.9 0" />
        </filter>
        <rect
          width={width}
          height={height}
          filter="url(#plan-paper-grain)"
          opacity={0.18 * grain}
        />
      </svg>
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 60%, rgba(80,70,50,0.10))",
        }}
      />
    </AbsoluteFill>
  );
};

/** fx.doodle paths in a unit box (0..1): a hand-drawn underline, a loop that overshoots its start, an arrow. */
const DOODLES: Record<string, string[]> = {
  underline: ["M0,0.55 C0.25,0.42 0.5,0.62 0.75,0.48 S0.95,0.5 1,0.45"],
  circle: [
    "M0.62,0.04 C0.2,-0.04 -0.04,0.3 0.04,0.62 C0.12,0.98 0.8,1.04 0.96,0.6 C1.06,0.28 0.78,0.02 0.42,0.1",
  ],
  arrow: [
    "M0,0.9 C0.3,0.85 0.65,0.6 0.95,0.1",
    "M0.7,0.12 L0.95,0.1 L0.9,0.36",
  ],
};

/** fx.doodle: a mark drawn on over `dur` seconds from `at`; x/y its centre, w/h its size (canvas fractions). */
export const DoodleLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const strokes = pick(DOODLES, params.kind, "underline");
  const w = num(params.w, 0.5) * width;
  const h = num(params.h, 0.08) * height;
  const at = num(params.at, 0) * fps;
  const dur = Math.max(1, num(params.dur, 0.6) * fps);
  const share = dur / strokes.length; // strokes draw one after another
  // unit-box points to pixels, so the stroke width stays even (a scaled <g> would stretch it)
  const px = (d: string) =>
    d.replace(
      /(-?[\d.]+),(-?[\d.]+)/g,
      (_, a, b) => `${(+a * w).toFixed(1)},${(+b * h).toFixed(1)}`,
    );
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      <g
        transform={`translate(${num(params.x, 0.5) * width - w / 2},${num(params.y, 0.5) * height - h / 2})`}
      >
        {strokes.map((d, i) => {
          const p = interpolate(frame - at - i * share, [0, share], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
          return (
            <path
              key={i}
              d={px(d)}
              pathLength={1}
              strokeDasharray="1 2" // the gap outlasts the path: no round-cap dot before it starts
              strokeDashoffset={1 - p}
              fill="none"
              stroke={str(params.color, "#1C1C1E")}
              strokeWidth={num(params.weight, 8)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </g>
    </svg>
  );
};

/** A thought cloud around an ellipse: `n` round bumps between points on it (clockwise, so each arc bulges out). */
const cloudPath = (rx: number, ry: number, n = 11): string => {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a) * rx, Math.sin(a) * ry];
  });
  const bump = (Math.PI * (rx + ry)) / n / 1.6;
  const arcs = pts.map((_, i) => {
    const [x, y] = pts[(i + 1) % n];
    return `A${bump.toFixed(1)},${bump.toFixed(1)} 0 0 1 ${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)} ${arcs.join(" ")} Z`;
};

/**
 * fx.bubble: a speech or thought bubble with text that pops in at `at` from its tail; x/y its centre, w/h its size,
 * tailX/tailY where the tail points (canvas fractions, usually the speaker's head). Long text shrinks to fit the box.
 */
export const BubbleLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const theme = useTheme();
  const thought = low(params.kind) === "thought";
  const w = num(params.w, 0.6) * width;
  const h = num(params.h, 0.12) * height;
  const cx = num(params.x, 0.5) * width;
  const cy = num(params.y, 0.4) * height;
  const tx = num(params.tailX, 0.5) * width - cx; // the tail tip, from the centre
  const ty = num(params.tailY, 0.55) * height - cy;
  const ink = str(params.color, "#1C1C1E");
  const fill = str(params.fill, "#FFFFFF");
  const stroke = num(params.weight, 6);
  const pop = spring({
    frame: frame - num(params.at, 0) * fps,
    fps,
    config: SPRING.pop,
  });
  // null: the tip is inside the bubble, no tail; the thought cloud is drawn at w/2.3, so its tail test uses that size
  const shape = thought ? 1 / 1.15 : 1;
  const tail = bubbleTail(w * shape, h * shape, tx, ty, stroke);
  const pts = (ps: P[]) =>
    ps.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`);
  const text = str(params.text, ""); // a number is dropped upstream: paramsOf keeps only the default's type
  const r = Math.min(w, h) * 0.38;
  // a thought cloud's text sits in the rectangle inside its ellipse (~0.6 of w and h), not the full box
  const [tw, th] = thought ? [w * 0.6, h * 0.6] : [w, h];
  // the shape and the text share one move: out from the tail tip, scaling up around the bubble's centre
  const move = `translate(${(tx * (1 - pop)).toFixed(1)}px,${(ty * (1 - pop)).toFixed(1)}px) scale(${pop.toFixed(4)})`;
  return (
    <AbsoluteFill>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0, overflow: "visible" }}
      >
        <g transform={`translate(${cx.toFixed(1)},${cy.toFixed(1)})`}>
          <g
            style={{ transform: move }}
            fill={fill}
            stroke={ink}
            strokeWidth={stroke}
            strokeLinejoin="round"
          >
            {thought ? (
              <>
                {tail &&
                  [0.55, 0.8].map((k, i) => (
                    <circle
                      key={i}
                      cx={tail.tip[0] * k}
                      cy={tail.tip[1] * k}
                      r={Math.min(w, h) * (0.07 - i * 0.025)}
                    />
                  ))}
                <path d={cloudPath(w / 2.3, h / 2.3)} />
              </>
            ) : (
              <>
                {tail && (
                  <polygon
                    points={pts([tail.root[0], tail.tip, tail.root[1]]).join(
                      " ",
                    )}
                  />
                )}
                <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} />
                {tail && (
                  <polygon points={pts(tail.patch).join(" ")} stroke="none" />
                )}
              </>
            )}
          </g>
        </g>
      </svg>
      <div
        style={{
          position: "absolute",
          // the text box is the one fitFont plans for: the full bubble, or the rectangle inside a thought cloud
          left: cx - tw / 2,
          top: cy - th / 2,
          width: tw,
          height: th,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: `0 ${tw * 0.1}px`,
          boxSizing: "border-box",
          fontFamily: theme.display,
          fontWeight: 700,
          fontSize: fitFont(
            text,
            num(params.size, 0.05) * width,
            tw,
            th,
            (s) =>
              measureText({
                text: s,
                fontFamily: theme.display,
                fontSize: 100,
                fontWeight: "700",
              }).width / 100,
          ),
          whiteSpace: "pre-line", // a newline in the text starts a line
          lineHeight: 1.15,
          color: ink,
          opacity: interpolate(pop, [0.6, 1], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          transform: move,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const LOOKS = ["stickman", "doodle", "silhouette", "bold"] as const;

/**
 * char.crowd: `count` figures in `rows` rows across `w` of the canvas; `highlight` indexes stand out. `on` says what
 * the crowd stands on (light or dark) and picks the inks when `color`/`highlightColor` are empty. Params arrive over
 * blocks.json's defaults (paramsOf), so no default is repeated here.
 */
export const CrowdLayer: React.FC<{ params: Record<string, unknown> }> = ({
  params,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const look: CharStyle = LOOKS.includes(low(params.look) as never)
    ? (low(params.look) as CharStyle)
    : "stickman";
  const highlight = new Set(
    // indexes; numeric strings ("3") count too
    (Array.isArray(params.highlight) ? params.highlight : [])
      .filter(
        (v) => typeof v === "number" || (typeof v === "string" && v.trim()),
      )
      .map(Number)
      .filter(Number.isInteger),
  );
  const pose = POSES.includes(low(params.pose) as never)
    ? low(params.pose)
    : "stand";
  const hiPose = POSES.includes(low(params.highlightPose) as never)
    ? low(params.highlightPose)
    : "wave";
  const ink = crowdInk(
    str(params.on, ""),
    str(params.color, ""),
    str(params.highlightColor, ""),
  );
  // every look as tall as the stickman (the doodle's short body made its crowd ~12% smaller)
  const k = (num(params.scale, 0.45) * 0.4 * height * LOOK_SCALE[look]) / 200;
  const spread = num(params.w, 0.72) * width;
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, overflow: "visible" }}
    >
      {crowdSlots(num(params.count, 12), num(params.rows, 2)).map(
        ({ i, x, depth, rise }) => {
          const hi = highlight.has(i);
          const jitter = 1 + (hash01(i + 7) - 0.5) * 0.12; // no two figures the same height
          const s = k * depth * jitter * (hi ? 1.08 : 1);
          const flip = hash01(i + 19) < 0.5 ? -1 : 1;
          const tone = hi ? ink.highlight : ink.color;
          const fp = hi ? hiPose : pose;
          const c = charParams({
            pose: fp,
            // bold figures are filled with the tone and outlined in near-black; the others are drawn in the tone
            ...(look === "bold"
              ? { color: "#1C1C1E", fill: tone }
              : { color: tone, fill: crowdFill(ink.fill, tone) }),
            // a crowd figure in the yawn pose yawns; else the highlight smiles
            expression: fp === "yawn" ? "yawn" : hi ? "happy" : "neutral",
          });
          const gx = num(params.x, 0.5) * width + x * spread * depth;
          const gy = num(params.y, 0.85) * height - rise * k;
          return (
            <g
              key={i}
              transform={`translate(${gx.toFixed(1)},${gy.toFixed(1)}) scale(${(s * flip).toFixed(4)},${s.toFixed(4)})`}
            >
              <Figure
                look={look}
                c={c}
                t={frame / fps + hash01(i) * 2}
                shotT={frame / fps}
                frame={frame}
                seed={i}
              />
            </g>
          );
        },
      )}
    </svg>
  );
};
