import React from "react";
import {
  AbsoluteFill,
  interpolate,
  random,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { noise2D } from "@remotion/noise";
import { alpha, useTheme } from "./theme";
import { clamp } from "./time";
import { EASE } from "./tokens";

/**
 * One continuous world. Instead of cutting between slides, lay the beats out on a large canvas
 * and move a camera across it: the viewer feels they are travelling through one place.
 *
 *   <Camera keys={[{ frame: 0, x: 0, y: 0, zoom: 1 }, { frame: 45, x: 0, y: 1400, zoom: 1.0 }, { frame: 90, x: 0, y: 1400, zoom: 2.4 }]}>
 *     <Place x={0} y={0}>…beat 1…</Place>
 *     <Place x={0} y={1400}>…beat 2…</Place>
 *   </Camera>
 *
 * x / y are where the camera looks (world px, the centre of the frame); zoom 2 = twice as close.
 */
export type CamKey = {
  frame: number;
  x: number;
  y: number;
  zoom?: number;
  rotate?: number;
};

export function cameraAt(keys: CamKey[], frame: number) {
  if (keys.length === 1)
    return {
      x: keys[0].x,
      y: keys[0].y,
      zoom: keys[0].zoom ?? 1,
      rotate: keys[0].rotate ?? 0,
    };
  const f = keys.map((k) => k.frame);
  const o = { ...clamp, easing: EASE.inOut };
  // Zoom interpolates in log space so a push-in feels even all the way.
  const logZoom = interpolate(
    frame,
    f,
    keys.map((k) => Math.log(k.zoom ?? 1)),
    o,
  );
  return {
    x: interpolate(
      frame,
      f,
      keys.map((k) => k.x),
      o,
    ),
    y: interpolate(
      frame,
      f,
      keys.map((k) => k.y),
      o,
    ),
    zoom: Math.exp(logZoom),
    rotate: interpolate(
      frame,
      f,
      keys.map((k) => k.rotate ?? 0),
      o,
    ),
  };
}

export const Camera: React.FC<{
  readonly keys: CamKey[];
  /** Handheld-like drift in px (0 = locked off). Keep it tiny: 2–6. */
  readonly drift?: number;
  readonly children: React.ReactNode;
}> = ({ keys, drift = 0, children }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const cam = cameraAt(keys, frame);
  const t = frame / fps;
  const dx = drift ? noise2D("cam-x", t * 0.35, 0) * drift : 0;
  const dy = drift ? noise2D("cam-y", 0, t * 0.35) * drift : 0;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: width / 2,
          top: height / 2,
          width: 0,
          height: 0,
          transform: `scale(${cam.zoom}) rotate(${cam.rotate}deg) translate(${-cam.x + dx}px, ${-cam.y + dy}px)`,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

/** Something placed in the world, centred on (x, y). */
export const Place: React.FC<{
  readonly x: number;
  readonly y: number;
  readonly children: React.ReactNode;
  readonly style?: React.CSSProperties;
}> = ({ x, y, children, style }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      transform: "translate(-50%, -50%)",
      ...style,
    }}
  >
    {children}
  </div>
);

/**
 * The ground: a clean flat colour with an optional slow-moving accent glow (a light source, not a
 * gradient wash). Grain and vignette are off by default: on a flat ground they read as a filter
 * that hides a weak frame. Use them only when the style calls for it (photographic or dark films).
 */
export const Backdrop: React.FC<{
  readonly color?: string;
  readonly glow?: number; // 0–1 strength of the accent glow
  readonly grain?: number; // 0–1; off by default, 0.03–0.06 for photographic/dark styles
  readonly vignette?: number; // 0–1; off by default
  readonly dark?: boolean;
}> = ({ color, glow = 0.25, grain = 0, vignette = 0, dark = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const base = color ?? (dark ? theme.ink : theme.paper);
  const t = frame / fps;
  const gx = 50 + noise2D("glow-x", t * 0.08, 0) * 18;
  const gy = 40 + noise2D("glow-y", 0, t * 0.08) * 14;
  const seed = Math.floor(frame / 2); // grain refreshes at 15 fps, like film
  return (
    <AbsoluteFill style={{ background: base }}>
      {glow > 0 ? (
        <AbsoluteFill
          style={{
            background: `radial-gradient(60% 45% at ${gx}% ${gy}%, ${alpha(theme.accent, glow * (dark ? 0.45 : 0.22))}, transparent 70%)`,
          }}
        />
      ) : null}
      {vignette > 0 ? (
        <AbsoluteFill
          style={{
            background: `radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,${vignette * (dark ? 0.6 : 0.18)}))`,
          }}
        />
      ) : null}
      {grain > 0 ? (
        <AbsoluteFill
          style={{ opacity: grain, mixBlendMode: dark ? "screen" : "multiply" }}
        >
          <svg width="100%" height="100%">
            <filter id={`grain-${seed}`}>
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.9"
                numOctaves="2"
                seed={Math.floor(random(`g${seed}`) * 1000)}
                stitchTiles="stitch"
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width="100%" height="100%" filter={`url(#grain-${seed})`} />
          </svg>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

/** A colour wash that sweeps across the frame between `at` and `at + dur` (a "wipe" that is also a mood change). */
export const Wash: React.FC<{
  readonly at: number;
  readonly dur: number;
  readonly color?: string;
  readonly angle?: number;
}> = ({ at, dur, color, angle = 100 }) => {
  const frame = useCurrentFrame();
  const theme = useTheme();
  const p = interpolate(frame, [at, at + dur], [0, 1], {
    ...clamp,
    easing: EASE.inOut,
  });
  if (p <= 0 || p >= 1) return null;
  const edge = p * 160 - 30;
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${angle}deg, ${color ?? theme.accent} ${edge - 30}%, transparent ${edge}%)`,
      }}
    />
  );
};
