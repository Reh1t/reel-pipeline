import React, { useEffect, useState } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import {
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useFormat } from "./theme";
import { clamp } from "./time";
import { EASE, SPRING } from "./tokens";

/**
 * A 3D object (a .glb, e.g. modelled with Sculta via scripts/motion/model.mjs) lit like a product
 * shot: a soft studio environment, neutral tone mapping (keeps the brand accent's hue), and a soft
 * contact shadow. Use it for ONE metaphor object (a lock for privacy, a coin for money), not decoration.
 *
 *   <Object3D src="library/models/padlock.glb" width={900} height={900} enterAt={4} idle={12}
 *     keys={[{ frame: 0, ry: -30 }, { frame: 40, ry: 20 }]} tint={{ body: theme.accent }} />
 *
 * Renders need WebGL: add --gl=angle to `npx remotion render` / `still` for films that use it.
 */
export type Pose = {
  frame: number;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  scale?: number;
};

const cache = new Map<string, Promise<THREE.Group>>();
const loadGlb = (url: string): Promise<THREE.Group> => {
  if (!cache.has(url))
    cache.set(
      url,
      new GLTFLoader().loadAsync(url).then((g) => g.scene),
    );
  return cache.get(url)!;
};

const deg = (d: number) => (d * Math.PI) / 180;

export function poseAt(keys: Pose[], frame: number) {
  const pick = (k: keyof Omit<Pose, "frame">, fallback: number) => {
    const ks = keys.filter((p) => p[k] !== undefined);
    if (ks.length === 0) return fallback;
    if (ks.length === 1) return ks[0][k] as number;
    return interpolate(
      frame,
      ks.map((p) => p.frame),
      ks.map((p) => p[k] as number),
      { ...clamp, easing: EASE.inOut },
    );
  };
  return {
    x: pick("x", 0),
    y: pick("y", 0),
    z: pick("z", 0),
    rx: pick("rx", 0),
    ry: pick("ry", 0),
    rz: pick("rz", 0),
    scale: pick("scale", 1),
  };
}

/** Points the camera at the world origin (where the model is centred). */
const Aim: React.FC = () => {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera]);
  return null;
};

const Studio: React.FC<{ readonly exposure: number }> = ({ exposure }) => {
  const { gl, scene } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = exposure;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, exposure]);
  return null;
};

const Model: React.FC<{
  readonly src: string;
  readonly size: number;
  readonly keys: Pose[];
  readonly idle: number;
  readonly float: number;
  readonly enterAt?: number;
  readonly tint?: Record<string, string>;
  readonly shadow: number;
  readonly parts?: Record<string, Pose[]>;
}> = ({ src, size, keys, idle, float, enterAt, tint, shadow, parts }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [obj, setObj] = useState<THREE.Group | null>(null);
  const { advance } = useThree();
  const [handle] = useState(() => delayRender(`Loading 3D model ${src}`));

  useEffect(() => {
    let live = true;
    loadGlb(staticFile(src))
      .then((root) => {
        if (!live) return;
        const model = root.clone(true);
        // Centre the model and scale it so its largest side is `size` world units.
        const box = new THREE.Box3().setFromObject(model);
        const centre = box.getCenter(new THREE.Vector3());
        const dims = box.getSize(new THREE.Vector3());
        model.position.sub(centre);
        const wrap = new THREE.Group();
        wrap.add(model);
        // The fit scale lives in userData: the `scale` prop below overwrites wrap.scale every frame.
        wrap.userData.fit = size / Math.max(dims.x, dims.y, dims.z, 1e-6);
        wrap.scale.setScalar(wrap.userData.fit);
        // Remember each named part's rest transform, so `parts` poses are offsets from it.
        model.traverse((o) => {
          o.userData.rest = { p: o.position.clone(), r: o.rotation.clone() };
        });
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (tint && mat?.name && tint[mat.name]) {
            const m = mat.clone();
            m.color = new THREE.Color(tint[mat.name]);
            mesh.material = m;
          }
        });
        setObj(wrap);
      })
      .catch((err) => cancelRender(err));
    return () => {
      live = false;
    };
  }, [src, size, tint, handle]);

  // Renders don't redraw a ThreeCanvas on their own (frameloop "never"): once the model is in the
  // scene, draw it synchronously, then let the frame be captured.
  useEffect(() => {
    if (!obj) return;
    advance(performance.now());
    continueRender(handle);
  }, [obj, advance, handle]);

  const p = poseAt(keys, frame);
  if (obj && parts) {
    for (const [name, partKeys] of Object.entries(parts)) {
      const node = obj.getObjectByName(name);
      const rest = node?.userData.rest as
        | { p: THREE.Vector3; r: THREE.Euler }
        | undefined;
      if (!node || !rest) continue;
      const q = poseAt(partKeys, frame);
      node.position.set(rest.p.x + q.x, rest.p.y + q.y, rest.p.z + q.z);
      node.rotation.set(
        rest.r.x + deg(q.rx),
        rest.r.y + deg(q.ry),
        rest.r.z + deg(q.rz),
      );
    }
  }
  const t = frame / fps;
  const enter =
    enterAt === undefined
      ? 1
      : spring({ frame: frame - enterAt, fps, config: SPRING.heavy });
  const bob = float ? Math.sin(t * 1.6) * float : 0;
  return (
    <>
      {obj ? (
        <primitive
          object={obj}
          position={[p.x, p.y + bob + (1 - enter) * -0.4 * size, p.z]}
          rotation={[deg(p.rx), deg(p.ry + idle * t), deg(p.rz)]}
          scale={(obj.userData.fit as number) * p.scale * (0.6 + 0.4 * enter)}
        />
      ) : null}
      {shadow > 0 ? (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -size * 0.5 - 0.001, 0]}
          receiveShadow
        >
          <planeGeometry args={[size * 6, size * 6]} />
          <shadowMaterial opacity={shadow * enter} />
        </mesh>
      ) : null}
    </>
  );
};

export const Object3D: React.FC<{
  readonly src: string; // path under public/, e.g. "motion/<slug>/models/lock.glb"
  readonly width: number; // px at the reference canvas
  readonly height: number;
  readonly keys?: Pose[]; // rotations in degrees, positions in world units
  readonly idle?: number; // slow spin, degrees per second (life during holds)
  readonly float?: number; // bob amplitude in world units (0.02–0.06)
  readonly enterAt?: number; // frame: rises and scales in with a heavy spring
  readonly tint?: Record<string, string>; // material name → hex (Sculta `mat("name", …)`)
  readonly size?: number; // world units of the largest side (camera framing assumes ~2)
  readonly fov?: number;
  readonly distance?: number;
  readonly elevation?: number; // camera height in degrees above the object
  readonly exposure?: number;
  readonly shadow?: number; // contact shadow opacity, 0 = none
  /** Poses for named parts (Sculta part names), as offsets from their rest pose, in the model's own
   *  units (Y up): e.g. { shackle: [{ frame: 20, y: 0.35 }, { frame: 34, y: 0 }] } closes a lock. */
  readonly parts?: Record<string, Pose[]>;
  readonly style?: React.CSSProperties;
}> = ({
  src,
  width,
  height,
  keys = [],
  idle = 0,
  float = 0,
  enterAt,
  tint,
  size = 2,
  fov = 30,
  distance = 6,
  elevation = 12,
  exposure = 1,
  shadow = 0.18,
  parts,
  style,
}) => {
  const { s } = useFormat();
  const w = Math.round(s(width));
  const h = Math.round(s(height));
  const e = deg(elevation);
  return (
    <ThreeCanvas
      width={w}
      height={h}
      style={{ width: w, height: h, ...style }}
      shadows
      camera={{
        fov,
        position: [0, Math.sin(e) * distance, Math.cos(e) * distance],
      }}
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }}
    >
      <Aim />
      <Studio exposure={exposure} />
      <directionalLight
        position={[2, 6, 3]}
        intensity={1.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-radius={8}
      />
      <Model
        src={src}
        size={size}
        keys={keys}
        idle={idle}
        float={float}
        enterAt={enterAt}
        tint={tint}
        shadow={shadow}
        parts={parts}
      />
    </ThreeCanvas>
  );
};
