import React from "react";
import { Figure, UNIT } from "../char2d/Character";
import { charParams } from "../char2d/rig";
import { sameIds } from "../registry";
import shared from "../blocks.json";
import { num, type Piece } from "./world";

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
        seed={Math.round(num(p, "x", 0))} // people blink and sway out of step, as char.stickman
      />
    </g>
  );
};

/** Every piece kind a world can hold, by name. */
export const PIECES: Readonly<Record<string, React.FC<PieceProps>>> = {
  person: Person,
};
sameIds(
  shared.blocks.find((b) => b.id === "world.cutaway")?.kinds ?? [],
  Object.keys(PIECES),
);
