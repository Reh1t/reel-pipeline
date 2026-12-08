import React from "react";
import { Audio } from "@remotion/media";
import {
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/**
 * The sound layer: music bed (ducked under the voice), voice lines, and one SFX per on-screen action.
 * Sound is half of "agency grade": a tap without a click looks fake, a cut without a whoosh looks cheap.
 *
 * SFX in public/library/sfx/: blur-swipe chime click daw-kick droplet-pop key lens-swell lockup-chime
 * macro-pull marker-zip pop sky-chime stamp ui-tick white-flash whoosh   (staticFile("library/sfx/click.wav"))
 */
export type Cue = { frame: number; src: string; volume?: number };
export type VoiceLine = { frame: number; src: string; durationSec: number };

export const SfxTrack: React.FC<{
  readonly cues: Cue[];
  readonly gain?: number;
}> = ({ cues, gain = 0.6 }) => (
  <>
    {cues.map((c, i) => (
      <Sequence
        key={i}
        from={Math.max(0, Math.round(c.frame))}
        layout="none"
        name={`sfx ${c.src.split("/").pop()}`}
      >
        <Audio src={staticFile(c.src)} volume={(c.volume ?? 1) * gain} />
      </Sequence>
    ))}
  </>
);

export const VoiceTrack: React.FC<{
  readonly lines: VoiceLine[];
  readonly gain?: number;
}> = ({ lines, gain = 1 }) => (
  <>
    {lines.map((l, i) => (
      <Sequence
        key={i}
        from={Math.round(l.frame)}
        layout="none"
        name={`vo ${i + 1}`}
      >
        <Audio src={staticFile(l.src)} volume={gain} />
      </Sequence>
    ))}
  </>
);

/**
 * The music bed: fades in, ducks to `duck` while any voice line plays (with short ramps so it
 * breathes rather than pumps), swells on `lift` frames (the reveal), and fades out at the end.
 */
export const MusicBed: React.FC<{
  readonly src: string;
  readonly voice?: VoiceLine[];
  readonly level?: number; // bed level with no voice (0–1)
  readonly duck?: number; // bed level under voice
  readonly fadeIn?: number; // frames
  readonly fadeOut?: number; // frames
  readonly startFrom?: number; // trim the track's start, in frames (to land its downbeat on frame 0)
}> = ({
  src,
  voice = [],
  level = 0.55,
  duck = 0.22,
  fadeIn = 6,
  fadeOut = 30,
  startFrom = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ramp = Math.round(fps * 0.15);
  const spans = voice.map(
    (v) =>
      [Math.round(v.frame), Math.round(v.frame + v.durationSec * fps)] as const,
  );
  const volume = (f: number) => {
    let v = level;
    for (const [a, b] of spans) {
      const d = interpolate(f, [a - ramp, a, b, b + ramp * 2], [0, 1, 1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      v = Math.min(v, level - (level - duck) * d);
    }
    const fade = interpolate(
      f,
      [0, fadeIn, durationInFrames - fadeOut, durationInFrames],
      [0, 1, 1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
    return v * fade;
  };
  return (
    <Audio
      src={staticFile(src)}
      volume={volume(frame)}
      trimBefore={startFrom || undefined}
      loop
    />
  );
};
