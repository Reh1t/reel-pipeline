import React from "react";
import { continueRender, delayRender, staticFile } from "remotion";
import { Figure, UNIT } from "../char2d/Character";
import { charParams } from "../char2d/rig";
import { sameIds } from "../registry";
import shared from "../blocks.json";
import { imageRect, num, type Piece, type Rect, str } from "./world";

// from the id, which never moves: people blink and sway out of step, and a walk does not change it
const seedOf = (id: string) =>
  [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);

export type PieceProps = { p: Piece; t: number; frame: number };

/** A person from the 2D rig standing at (x, y), `h` tall; pose, poses, facing, colours as char.stickman. */
const Person: React.FC<PieceProps> = ({ p, t, frame }) => {
  const c = charParams({ look: "bold", fill: "#3D6FB6", ...p });
  const k = num(p, "h", 170) / UNIT;
  return (
    <g
      transform={`translate(${num(p, "x", 0)},${num(p, "y", 0)}) scale(${c.facing === "left" ? -k : k},${k})`}
    >
      <Figure
        look={c.look === "bold" ? "bold" : "stickman"}
        c={c}
        t={t}
        frame={frame}
        seed={seedOf(p.id)}
      />
    </g>
  );
};

/** An image from public/ in the world's SVG; the frame waits until it has loaded, so none renders blank. */
export const Art: React.FC<{ src: string; r: Rect; flip?: boolean }> = ({
  src,
  r,
  flip,
}) => {
  // a path under public/ (a leading "/" or "public/" is forgiven) or a full http(s) URL
  const href = /^https?:\/\//.test(src)
    ? src
    : staticFile(src.replace(/^\/+/, "").replace(/^public\//, ""));
  React.useEffect(() => {
    const handle = delayRender(`world art ${href}`); // one wait per picture, so a changed src waits too
    let done = false;
    const release = () => {
      if (!done) continueRender(handle);
      done = true;
    };
    const img = new Image();
    img.onload = release;
    img.onerror = () => {
      console.warn(`world.cutaway: cannot load ${src}`);
      release();
    };
    img.src = href;
    return release;
  }, [href, src]);
  return (
    <image
      href={href}
      x={r.x}
      y={r.y}
      width={r.w}
      height={r.h}
      preserveAspectRatio="xMidYMax meet"
      transform={flip ? `translate(${2 * r.x + r.w},0) scale(-1,1)` : undefined}
    />
  );
};

/** A cut-out picture standing on (x, y): src under public/, h tall, ar (width / height) wide. */
const ImagePiece: React.FC<PieceProps> = ({ p }) => {
  const src = str(p, "src", "");
  if (!src) return null;
  return <Art src={src} r={imageRect(p)} flip={p.facing === "left"} />;
};

/** Every piece kind a world can hold, by name. */
export const PIECES: Readonly<Record<string, React.FC<PieceProps>>> = {
  person: Person,
  image: ImagePiece,
};
sameIds(
  Object.keys(shared.blocks.find((b) => b.id === "world.cutaway")?.kinds ?? {}),
  Object.keys(PIECES),
);
