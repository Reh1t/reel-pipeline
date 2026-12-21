import type { Pose } from "./Object3D";

/** The object-3d scene's motions: Object3D props (keys, parts, idle, float, enterAt) for a scene `frames` long. */
export const MOTIONS_3D = ["spin", "rise", "swing", "head-dip"] as const;
export type Motion3D = (typeof MOTIONS_3D)[number];
export type Vec3 = [number, number, number];

/**
 * Object3D turns a part about its own origin; to turn it by rx degrees about pivot c instead, the part
 * also moves by c − R·c. With c = (0, 1, 0) (a neck) that is (0, 1 − cos θ, −sin θ).
 */
export function pivotShift(rx: number, [, cy, cz]: Vec3) {
  const t = (rx * Math.PI) / 180;
  return {
    y: cy - (cy * Math.cos(t) - cz * Math.sin(t)),
    z: cz - (cy * Math.sin(t) + cz * Math.cos(t)),
  };
}

export function preset3d(
  motion: string,
  frames: number,
  { pivot = [0, 0, 0], parts = [] }: { pivot?: Vec3; parts?: string[] } = {},
): {
  keys: Pose[];
  parts?: Record<string, Pose[]>;
  idle?: number;
  float?: number;
  enterAt?: number;
} {
  const at = (share: number) => Math.round(share * frames);
  if (motion === "rise")
    return {
      keys: [
        { frame: 0, ry: -20 },
        { frame: frames, ry: 20 },
      ],
      enterAt: 0,
      float: 0.03,
    };
  if (motion === "swing")
    return {
      keys: [
        { frame: 0, rz: -55, ry: -20 },
        { frame: at(0.2), rz: -70, ry: -20 }, // back-lift
        { frame: at(0.32), rz: 40, ry: 10 }, // the swing
        { frame: at(0.45), rz: 95, ry: 30 }, // follow-through
        { frame: frames, rz: 100, ry: 36 },
      ],
    };
  if (motion === "head-dip") {
    // The parts start tilted up 32° and dip to their rest pose (e.g. a head bowed to a phone) by the middle.
    const [a, b] = [at(0.2), Math.max(at(0.2) + 1, at(0.48))];
    const tilt = (f: number) => {
      const t = Math.min(1, Math.max(0, (f - a) / (b - a)));
      return -32 + 32 * t * t * (3 - 2 * t);
    };
    const frameList = [
      ...Array.from({ length: Math.ceil(frames / 3) }, (_, i) => i * 3),
      frames,
    ];
    const head = frameList.map((frame) => ({
      frame,
      rx: tilt(frame),
      ...pivotShift(tilt(frame), pivot),
    }));
    return {
      keys: [
        { frame: 0, ry: -14, scale: 0.96 },
        { frame: frames, ry: 8, scale: 1.04 },
      ],
      parts: Object.fromEntries(parts.map((n) => [n, head])),
    };
  }
  return { keys: [{ frame: 0, ry: -30 }], idle: 110, float: 0.03, enterAt: 0 };
}
