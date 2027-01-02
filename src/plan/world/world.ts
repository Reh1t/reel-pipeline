/**
 * world.cutaway's pure parts, free of Remotion so `node --test` runs them (scripts/plan/world.test.mjs).
 * One world lasts across shots: each shot's world layer states only its changes (a ledger), and resolveWorlds()
 * folds them into every shot's full state before the render. World units: x right, y down, the ground line at y = 0.
 */

export const WORLD_BLOCK = "world.cutaway";

/** A named thing in the world. Its other keys are the kind's own (x, y, w, h, colours, states). */
export type Piece = { id: string; kind: string; [key: string]: unknown };

/** What the camera frames: the centre (x, y) and the width (w) in world units; the height follows the aspect. */
export type Camera = { x: number; y: number; w: number };
export type Move = Camera & { at: number }; // a new framing `at` seconds into the shot

export const DEFAULT_CAMERA: Camera = { x: 0, y: 0, w: 1000 };
export const MOVE_SEC = 0.6; // how long a change of framing takes
export const DRIFT = 0.04; // how far the camera pushes in over a shot, as a share of its width

// keys a shot uses to state its changes; they are never carried to the next shot
const LEDGER = new Set(
  "add change remove pieces cameraFrom backdropFrom moves camera".split(" "),
);
// the render marks and the timed keys (a person's `poses`) of a shot; the next shot starts without them
const MARKS = ["_new", "_from", "_at", "poses"] as const;

type Layer = { block: string; params?: Record<string, unknown> };
type Shot = {
  id: string;
  layers: Layer[];
  durSec?: number | null;
  durBeats?: number | null;
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** A camera from a plan's value, or null when it is not one ({x, y, w} numbers, w above 0). */
export function cameraOf(v: unknown): Camera | null {
  if (!isObj(v) || !finite(v.x) || !finite(v.y) || !finite(v.w) || v.w <= 0)
    return null;
  return { x: v.x, y: v.y, w: v.w };
}

/** The shot's camera moves: valid ones only, in time order. */
export function movesOf(v: unknown): Move[] {
  return (Array.isArray(v) ? v : [])
    .flatMap((m) => {
      const cam = cameraOf(m);
      return cam && isObj(m) && finite(m.at) && m.at >= 0
        ? [{ ...cam, at: m.at }]
        : [];
    })
    .sort((a, b) => a.at - b.at);
}

const pieceOf = (v: unknown): Piece | null =>
  isObj(v) &&
  typeof v.id === "string" &&
  v.id.trim() === v.id && // " hole" could never be changed as "hole"
  v.id !== "" &&
  typeof v.kind === "string"
    ? (v as Piece)
    : null;

/**
 * The plan with every world layer's params made whole: the scene settings carried from the shot before, `pieces`
 * the full list after this shot's `remove`, `add` and `change` (in that order, so a piece can be added and then
 * changed in one shot: it moves within the shot). A piece added this shot gets `_new: true`; a changed
 * one gets `_from` (its previous numbers, so the render can tween them) and `_at` (the change's `at`, seconds).
 * `cameraFrom` is where the camera was when the world's last shot ended (its last move). `pieces` given as a list
 * starts the world afresh.
 */
export function resolveWorlds<
  P extends { shots: Shot[]; music?: { bpm?: number | null } | null },
>(plan: P): { plan: P; problems: string[] } {
  const problems: string[] = [];
  let settings: Record<string, unknown> = {};
  let pieces: Piece[] = [];
  let camera: Camera | null = null; // where the last world shot ended
  const shots = plan.shots.map((shot) => ({
    ...shot,
    layers: shot.layers.map((layer) => {
      if (layer.block !== WORLD_BLOCK) return layer;
      const p = layer.params ?? {};
      const note = (m: string) => problems.push(`shot ${shot.id}: ${m}`);
      for (const key of ["pieces", "add", "moves"])
        if (p[key] !== undefined && !Array.isArray(p[key]))
          note(`${key} must be a list`);
      // the last shot's marks and timed keys are not this shot's (a list given here keeps its own)
      pieces = pieces.map((x) => {
        const rest = { ...x };
        for (const k of MARKS) delete rest[k];
        return rest;
      });
      if (Array.isArray(p.pieces)) pieces = listOf(p.pieces, note, "pieces");
      if (p.remove !== undefined && !Array.isArray(p.remove))
        note("remove must be a list of piece ids");
      if (p.change !== undefined && !isObj(p.change))
        note("change must be an object of piece id → new values");
      const removed = new Set(
        Array.isArray(p.remove) ? p.remove.map(String) : [],
      );
      for (const id of removed)
        if (!pieces.some((x) => x.id === id)) note(`remove: no piece "${id}"`);
      pieces = pieces.filter((x) => !removed.has(x.id));
      const added = listOf(Array.isArray(p.add) ? p.add : [], note, "add");
      for (const piece of added) {
        const i = pieces.findIndex((x) => x.id === piece.id);
        const fresh = { ...piece, _new: true };
        if (i < 0) pieces.push(fresh);
        else pieces[i] = fresh;
      }
      if (isObj(p.change))
        for (const [id, edit] of Object.entries(p.change)) {
          const i = pieces.findIndex((x) => x.id === id);
          if (i < 0 || !isObj(edit)) {
            note(`change: no piece "${id}"`);
            continue;
          }
          const before = pieces[i];
          const { at, ...fields } = edit;
          const from = Object.fromEntries(
            Object.entries(fields)
              .filter(
                ([k, v]) => finite(v) && finite(before[k]) && before[k] !== v,
              )
              .map(([k]) => [k, before[k]]),
          );
          pieces[i] = {
            ...before,
            ...fields,
            id,
            kind: before.kind,
            _from: from,
            _at: finite(at) ? at : 0,
          };
        }
      const lastBackdrop = settings.backdrop;
      settings = {
        ...settings,
        ...Object.fromEntries(
          Object.entries(p).filter(([k]) => !LEDGER.has(k)),
        ),
      };
      const before = camera;
      // no camera given: the shot holds the framing the last one ended on
      if (p.camera !== undefined && !cameraOf(p.camera))
        note("camera needs numbers x, y and w (w above 0)");
      const start = cameraOf(p.camera) ?? camera ?? DEFAULT_CAMERA;
      const moves = movesOf(p.moves);
      const rejected =
        (Array.isArray(p.moves) ? p.moves.length : 0) - moves.length;
      if (rejected > 0)
        note(`${rejected} move(s) need numbers at (0 or more), x, y and w`);
      const okDrift =
        finite(settings.drift) && settings.drift >= 0 && settings.drift < 1;
      if (settings.drift !== undefined && !okDrift)
        note("drift must be a number from 0 to below 1");
      const drift = okDrift ? (settings.drift as number) : DRIFT;
      settings.drift = drift; // the render draws what was checked here
      const bpm = plan.music?.bpm;
      // as planTiming: durSec, else beats at the music's tempo; unknown only when neither is given
      const sec = finite(shot.durSec)
        ? shot.durSec
        : finite(shot.durBeats) && finite(bpm) && bpm > 0
          ? (shot.durBeats * 60) / bpm
          : null;
      const last = cameraOf(moves.at(-1)) ?? start;
      camera =
        sec === null
          ? { ...last, w: last.w * (1 - drift) }
          : cameraAt(
              before,
              start,
              moves,
              sec,
              sec,
              num(settings, "moveSec", MOVE_SEC),
              drift,
            );
      return {
        ...layer,
        params: {
          ...settings,
          camera: start,
          pieces: [...pieces],
          moves,
          ...(before ? { cameraFrom: before } : {}),
          // a new picture grows in over the one before (Cutaway reveals it from where the camera looks)
          ...(typeof lastBackdrop === "string" &&
          lastBackdrop &&
          settings.backdrop !== lastBackdrop
            ? { backdropFrom: lastBackdrop }
            : {}),
        },
      };
    }),
  }));
  return { plan: { ...plan, shots }, problems };
}

function listOf(
  list: unknown[],
  note: (m: string) => void,
  key: string,
): Piece[] {
  const out: Piece[] = [];
  for (const v of list) {
    const piece = pieceOf(v);
    if (piece) out.push(piece);
    else
      note(`${key}: a piece needs a string id and kind (${JSON.stringify(v)})`);
  }
  return out;
}

/** 0..1, eased in and out. */
export const easeInOut = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

const lerpCam = (a: Camera, b: Camera, k: number): Camera => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  w: a.w + (b.w - a.w) * k,
});

/**
 * The camera at `t` seconds into a shot: from `from` (the last shot's end) to `start` over `moveSec`, then to each
 * move from its `at` over `moveSec` (eased; a move that starts before the last one ends starts from where it got),
 * pushing in slowly all along, `drift` of its width over the shot, so a held framing is never a still frame. The
 * width never jumps: resolveWorlds() hands the next shot this shot's last, drifted camera as its `from`.
 */
export function cameraAt(
  from: Camera | null,
  start: Camera,
  moves: readonly Move[],
  t: number,
  shotSec: number,
  moveSec: number,
  drift: number,
): Camera {
  const keys: Move[] = [{ ...start, at: 0 }, ...moves];
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].at <= t) i++;
  let cam: Camera = from ?? start; // where the camera is as key j begins
  for (let j = 0; j <= i; j++) {
    const until = j < i ? keys[j + 1].at : t;
    const k =
      (j === 0 && !from) || moveSec <= 0
        ? 1
        : easeInOut((until - keys[j].at) / moveSec);
    cam = lerpCam(cam, keys[j], k);
  }
  const push =
    1 - drift * Math.min(1, Math.max(0, t / Math.max(shotSec, 1e-6)));
  return { ...cam, w: cam.w * push };
}

/**
 * The piece at `t` seconds into the shot: each number in `_from` part way to its new value, from `_at` over `sec`.
 * Only numbers the piece already had tween; one it left to the kind's default snaps, so set it when adding.
 */
export function tweened(piece: Piece, t: number, sec: number): Piece {
  const from = isObj(piece._from) ? piece._from : {};
  const k = easeInOut((t - num(piece, "_at", 0)) / Math.max(sec, 1e-6));
  const out: Piece = { ...piece };
  for (const [key, a] of Object.entries(from))
    if (finite(a) && finite(piece[key]))
      out[key] = a + ((piece[key] as number) - a) * k;
  return out;
}

/** A number param of a piece, or its default. */
export const num = (piece: Record<string, unknown>, key: string, d: number) =>
  finite(piece[key]) ? (piece[key] as number) : d;

/** A string param of a piece, or its default ("" counts as unset). */
export const str = (piece: Record<string, unknown>, key: string, d: string) =>
  typeof piece[key] === "string" && piece[key] ? (piece[key] as string) : d;

export type Rect = { x: number; y: number; w: number; h: number };

/** A size that must be above 0: the default otherwise. */
const positive = (s: Record<string, unknown>, key: string, d: number) => {
  const v = num(s, key, d);
  return v > 0 ? v : d;
};

/**
 * Where a backdrop image sits in world units: `backdropW` wide, its `groundAt` row (a fraction of its height) on
 * y = 0. It does not reach past its edges: a camera wider than it, or panned past it, shows the page behind.
 */
export function backdropRect(s: Record<string, unknown>): Rect {
  const w = positive(s, "backdropW", 1400);
  const h = w / positive(s, "backdropAr", 768 / 1344);
  return { x: -w / 2, y: -num(s, "groundAt", 0.45) * h, w, h };
}

/** An image piece's box: `h` tall, `ar` (width / height) wide, standing on (x, y). */
export function imageRect(p: Record<string, unknown>): Rect {
  const h = positive(p, "h", 100);
  const w = h * positive(p, "ar", 1);
  return { x: num(p, "x", 0) - w / 2, y: num(p, "y", 0) - h, w, h };
}

/** A camera moved and narrowed so its view (width / height = aspect) stays inside the rect: no edge shows. */
export function keepInside(cam: Camera, r: Rect, aspect: number): Camera {
  const w = Math.min(cam.w, r.w, r.h * aspect);
  const vh = w / aspect;
  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(Math.max(v, lo), hi);
  return {
    x: clamp(cam.x, r.x + w / 2, r.x + r.w - w / 2),
    y: clamp(cam.y, r.y + vh / 2, r.y + r.h - vh / 2),
    w,
  };
}
