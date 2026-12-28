/**
 * Where each scene and its voice sit in the finished video. Plain TypeScript, no JSX, so the renderer
 * (Composition.tsx) and scripts/captions.mjs share one answer.
 */
import { REEL_FPS } from "../../theme.ts";
import type { ResolvedScene, ResolvedVideoScript } from "../../types";

type LeadScene = ResolvedScene & { voiceLeadSec?: number };
type LeadScript = ResolvedVideoScript & { _voiceLeadApplied?: boolean };

export function secondsToFrames(seconds: number): number {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 3;
  return Math.max(1, Math.round(safeSeconds * REEL_FPS));
}

export function hasAudibleTransition(
  scene: ResolvedScene,
  idx: number,
  script: ResolvedVideoScript,
): boolean {
  const transition = scene.transition ?? script.transition ?? "pop";
  const sfxOn = scene.sfx ?? script.sfx ?? true;
  // A dissolve plays no transition SFX, so the voice needs no gap after it.
  return idx > 0 && transition !== "none" && transition !== "dissolve" && sfxOn;
}

/** Delay each line after an audible transition (script.voiceLeadSec). Idempotent. */
export function applyVoiceLead(
  script: ResolvedVideoScript,
): ResolvedVideoScript {
  const s = script as LeadScript;
  const lead = script.voiceLeadSec ?? 0;
  if (s._voiceLeadApplied || !(lead > 0)) return script;
  const scenes = (script.scenes ?? []).map((scene, idx) => {
    if (!scene.audio || !hasAudibleTransition(scene, idx, script)) return scene;
    const out: LeadScene = {
      ...scene,
      voiceLeadSec: lead,
      seconds: (scene.seconds ?? 0) + lead,
      wordTimings: scene.wordTimings?.map((w) => ({
        ...w,
        start: w.start + lead,
        end: w.end + lead,
      })),
    };
    return out;
  });
  return { ...script, scenes, _voiceLeadApplied: true } as LeadScript;
}

export function voiceLeadFrames(scene: ResolvedScene): number {
  return Math.round(((scene as LeadScene).voiceLeadSec ?? 0) * REEL_FPS);
}

/** Every scene with the second it starts in the video (its word timings count from there), and the video's length. */
export function placeScenes(script: ResolvedVideoScript): {
  placed: { scene: ResolvedScene; startSec: number }[];
  seconds: number;
} {
  let frames = 0;
  const placed = applyVoiceLead(script).scenes.map((scene) => {
    const startSec = frames / REEL_FPS;
    frames += secondsToFrames(scene.seconds);
    return { scene, startSec };
  });
  return { placed, seconds: frames / REEL_FPS };
}
