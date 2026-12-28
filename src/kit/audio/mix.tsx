/**
 * Optional voice/SFX mix rules (recipe "sound" rules, checked by scripts/qa/measure.py).
 * Both are OFF by default so a script without them renders exactly like the gold master
 * (the approved gold render, verified with scripts/qa/compare.py):
 *  - script.voiceLeadSec: the voice waits for the transition SFX (see timeline.ts).
 *  - script.sfxMix = "under-voice": every SFX (transition or in-scene) ducks to SFX_DUCK while
 *    someone speaks, from a few frames before each line (qa: sfx_under_voice).
 */
import { Audio } from "@remotion/media";
import React, { createContext, useContext } from "react";
import {
  Sequence,
  staticFile,
  useCurrentFrame,
  type VolumeProp,
} from "remotion";
import { duckFactor, footageWindows, type SpeechWindow } from "./duck";

const SFX_DUCK = 0.2; // -14 dB under speech
/** Transition SFX level in "under-voice" mode vs the gold's (0.78 -> ~0.44, about -5 dB). */
export const UNDER_VOICE_SFX_TRIM = 0.56;

export type { SpeechWindow };

export type SfxMixMode = "legacy" | "under-voice";

/** 1 = full SFX volume, SFX_DUCK = under speech, with short ramps around each line. */
export const sfxDuckFactor = (
  absFrame: number,
  windows: readonly SpeechWindow[],
): number => duckFactor(absFrame, windows, SFX_DUCK);

/** The footage's own sound (game audio, app sounds) under speech: about -12 dB. */
const FOOTAGE_DUCK = 0.25;

/**
 * A volume for a clip that starts at this component's frame 0: `base` in the gaps, ducked while
 * someone speaks, from just before a line to just after it and through short breaths between lines
 * (whatever the SFX mix mode), so the voice always stays on top.
 */
export function useDuckedVolume(base: number): VolumeProp {
  const { absFrame, windows } = useContext(MixContext);
  const start = absFrame - useCurrentFrame();
  const held = footageWindows(windows);
  return (f) => base * duckFactor(start + f, held, FOOTAGE_DUCK);
}

type MixState = {
  absFrame: number;
  windows: readonly SpeechWindow[];
  mode: SfxMixMode;
};
const MixContext = createContext<MixState>({
  absFrame: 0,
  windows: [],
  mode: "legacy",
});

/** Render once at the composition root, outside any Sequence, so absFrame is absolute. */
export const MixProvider: React.FC<{
  readonly windows: readonly SpeechWindow[];
  readonly mode: SfxMixMode;
  readonly children: React.ReactNode;
}> = ({ windows, mode, children }) => {
  const absFrame = useCurrentFrame();
  return (
    <MixContext.Provider value={{ absFrame, windows, mode }}>
      {children}
    </MixContext.Provider>
  );
};

/**
 * Inside a dissolve the picture starts early to overlap the previous scene. A scene SFX that would
 * start in that overlap is held back to the scene's real start (absolute frame `notBefore`), the
 * timing a cut gives it (under its voice) instead of the short gap right before the first word.
 * SFX timed later (e.g. on a spoken word) are untouched.
 */
const SfxDelayContext = createContext(-1);
export const SfxDelay: React.FC<{
  readonly notBefore: number;
  readonly children: React.ReactNode;
}> = ({ notBefore, children }) => (
  <SfxDelayContext.Provider value={Math.round(notBefore)}>
    {children}
  </SfxDelayContext.Provider>
);

/** A scene sound effect. Use inside a <Sequence> like <Audio>; ducks only in "under-voice" mode. */
export const Sfx: React.FC<{
  readonly src: string;
  readonly volume: number;
}> = ({ src, volume }) => {
  const { absFrame, windows, mode } = useContext(MixContext);
  const notBefore = useContext(SfxDelayContext);
  const local = useCurrentFrame(); // relative to the enclosing Sequence = this SFX's start
  const delay =
    notBefore >= 0 ? Math.max(0, notBefore - (absFrame - local)) : 0;
  const absStart = absFrame - local + delay;
  const audio =
    mode !== "under-voice" ? (
      <Audio src={staticFile(src)} volume={volume} />
    ) : (
      <Audio
        src={staticFile(src)}
        volume={(f) => volume * sfxDuckFactor(absStart + f, windows)}
      />
    );
  if (delay <= 0) return audio;
  return (
    <Sequence from={delay} layout="none">
      {audio}
    </Sequence>
  );
};
