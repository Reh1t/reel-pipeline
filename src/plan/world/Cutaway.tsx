import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { hash01 } from "../char2d/rig";
import { warnOnce } from "../registry";
import { INK } from "./draw";
import { Art, PIECES, type PieceProps } from "./pieces";
import {
  backdropRect,
  cameraAt,
  keepInside,
  cameraOf,
  DEFAULT_CAMERA,
  DRIFT,
  MOVE_SEC,
  easeInOut,
  movesOf,
  num,
  type Piece,
  type Rect,
  str,
  tweened,
} from "./world";

const FAR = 6000; // how far the sky and soil reach, in world units

/** A house standing on the ground line, `w` wide, its centre at x. */
const House: React.FC<{ x: number; w: number; wall: string }> = ({
  x,
  w,
  wall,
}) => {
  const h = w * 0.55;
  const win = (cx: number, cy: number, i: number) => (
    <rect
      key={i}
      x={cx - w * 0.045}
      y={cy - w * 0.055}
      width={w * 0.09}
      height={w * 0.11}
      fill="#2E3A46"
      stroke={INK}
      strokeWidth={3}
    />
  );
  return (
    <g>
      <rect
        x={x - w / 2}
        y={-h}
        width={w}
        height={h}
        fill={wall}
        stroke={INK}
        strokeWidth={4}
      />
      <path
        d={`M${x - w * 0.56},${-h} L${x - w * 0.42},${-h - w * 0.2} H${x + w * 0.42} L${x + w * 0.56},${-h} Z`}
        fill="#4A4F57"
        stroke={INK}
        strokeWidth={4}
      />
      {[-0.36, -0.18, 0.18, 0.36].map((k, i) => win(x + k * w, -h * 0.72, i))}
      {[-0.36, -0.18, 0.36].map((k, i) => win(x + k * w, -h * 0.3, i + 4))}
      <rect
        x={x + w * 0.02}
        y={-h * 0.42}
        width={w * 0.12}
        height={h * 0.42}
        fill="#2E3A46"
        stroke={INK}
        strokeWidth={3}
      />
    </g>
  );
};

/** The set every shot of a world shares: sky, clouds, a house and trees on a lawn, and soil cut open below it. */
const Ground: React.FC<{ s: Record<string, unknown>; t: number }> = ({
  s,
  t,
}) => {
  const soil = str(s, "soil", "#9A5B34");
  const lawn = str(s, "lawn", "#5DAA3C");
  const houseX = num(s, "houseX", 0);
  return (
    <g>
      <defs>
        <linearGradient id="world-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={str(s, "skyTop", "#6FA8DC")} />
          <stop offset="1" stopColor={str(s, "skyBottom", "#CFE6F7")} />
        </linearGradient>
        <linearGradient id="world-soil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={soil} />
          <stop offset="1" stopColor={str(s, "soilDeep", "#6E3F22")} />
        </linearGradient>
      </defs>
      <rect
        x={-FAR}
        y={-1400}
        width={FAR * 2}
        height={1400}
        fill="url(#world-sky)"
      />
      <rect
        x={-FAR}
        y={-FAR}
        width={FAR * 2}
        height={FAR - 1400}
        fill={str(s, "skyTop", "#6FA8DC")}
      />
      {[0, 1, 2, 3].map((i) => {
        const cx = ((hash01(i * 7 + 1) * 2400 + t * 12) % 2400) - 1200;
        const cy = -700 - hash01(i * 7 + 2) * 500;
        return (
          <g key={i} fill="#FFFFFF" opacity={0.9}>
            <ellipse cx={cx} cy={cy} rx={120} ry={38} />
            <ellipse cx={cx + 60} cy={cy - 24} rx={70} ry={40} />
          </g>
        );
      })}
      {[-560, 540, -900, 880].map((tx, i) => (
        <g key={i}>
          <rect
            x={tx - 12}
            y={-150}
            width={24}
            height={150}
            fill="#6B4A2E"
            stroke={INK}
            strokeWidth={3}
          />
          <circle
            cx={tx}
            cy={-200}
            r={i < 2 ? 95 : 75}
            fill="#3F8A3A"
            stroke={INK}
            strokeWidth={4}
          />
        </g>
      ))}
      {s.house !== false && (
        <House
          x={houseX}
          w={num(s, "houseW", 700)}
          wall={str(s, "wall", "#F2EFE8")}
        />
      )}
      <rect
        x={houseX - 380}
        y={-46}
        width={760}
        height={46}
        rx={22}
        fill="#3F8A3A"
        stroke={INK}
        strokeWidth={3}
      />
      <rect
        x={-FAR}
        y={0}
        width={FAR * 2}
        height={FAR}
        fill="url(#world-soil)"
      />
      {Array.from({ length: 260 }, (_, i) => (
        <ellipse
          key={i}
          cx={(hash01(i * 3 + 11) - 0.5) * 3000}
          cy={20 + hash01(i * 3 + 12) ** 1.3 * 2600}
          rx={4 + hash01(i * 3 + 13) * 10}
          ry={3 + hash01(i * 3 + 13) * 5}
          fill="#000000"
          opacity={0.12}
        />
      ))}
      <rect
        x={-FAR}
        y={-18}
        width={FAR * 2}
        height={22}
        fill={lawn}
        stroke={INK}
        strokeWidth={3}
      />
    </g>
  );
};

/** A piece, popping in when it is new (from its `at`, seconds) and tweening what its shot changed. */
const PieceView: React.FC<PieceProps> = ({ p, t, frame }) => {
  const Draw = Object.hasOwn(PIECES, p.kind) ? PIECES[p.kind] : null;
  if (!Draw) {
    warnOnce(`world.cutaway: no piece kind "${p.kind}"`);
    return null;
  }
  const at = num(p, "at", 0);
  if (p._new && t < at) return null;
  const k = p._new ? easeInOut((t - at) / 0.45) : 1;
  const x = num(p, "x", 0);
  const y = num(p, "y", 0);
  return (
    <g
      opacity={k}
      transform={
        k < 1
          ? `translate(${x},${y}) scale(${0.85 + 0.15 * k}) translate(${-x},${-y})`
          : undefined
      }
    >
      <Draw p={tweened(p, t, num(p, "tweenSec", 0.6))} t={t} frame={frame} />
    </g>
  );
};

const BUILD_SEC = 0.9; // how long a changed picture takes to grow in

/** The picture, growing in over the one before it (if any) in a circle from `at`: the step being built. */
const BuildIn: React.FC<{
  from: string;
  src: string;
  r: Rect;
  at: { x: number; y: number };
  t: number;
}> = ({ from, src, r, at, t }) => {
  const id = React.useId().replace(/:/g, "");
  const k = easeInOut(Math.min(1, t / BUILD_SEC));
  if (!from || k >= 1) return <Art src={src} r={r} />;
  const far = Math.hypot(r.w, r.h);
  return (
    <>
      <Art src={from} r={r} />
      <clipPath id={`build-${id}`}>
        <circle cx={at.x} cy={at.y} r={far * k} />
      </clipPath>
      <g clipPath={`url(#build-${id})`}>
        <Art src={src} r={r} />
      </g>
    </>
  );
};

/** world.cutaway: the shared set, its pieces (resolveWorlds made the list whole) and the camera framing them. */
export const CutawayLayer: React.FC<{
  params: Record<string, unknown>;
  durationInFrames: number;
}> = ({ params, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const backdrop =
    typeof params.backdrop === "string" && params.backdrop
      ? backdropRect(params)
      : null;
  const moved = cameraAt(
    cameraOf(params.cameraFrom),
    cameraOf(params.camera) ?? DEFAULT_CAMERA,
    movesOf(params.moves),
    t,
    durationInFrames / fps,
    num(params, "moveSec", MOVE_SEC),
    num(params, "drift", DRIFT),
  );
  const cam = backdrop ? keepInside(moved, backdrop, width / height) : moved;
  const k = width / cam.w;
  const pieces = (Array.isArray(params.pieces) ? params.pieces : []) as Piece[];
  return (
    <AbsoluteFill>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", inset: 0 }}
      >
        <g
          transform={`translate(${width / 2 - cam.x * k},${height / 2 - cam.y * k}) scale(${k})`}
        >
          {backdrop ? (
            <BuildIn
              from={
                typeof params.backdropFrom === "string"
                  ? params.backdropFrom
                  : ""
              }
              src={String(params.backdrop)}
              r={backdrop}
              at={{ x: cam.x, y: cam.y }}
              t={t}
            />
          ) : (
            <Ground s={params} t={t} />
          )}
          {pieces.map((p) => (
            <PieceView key={p.id} p={p} t={t} frame={frame} />
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
