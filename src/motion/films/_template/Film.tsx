import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import {
  Backdrop,
  MusicBed,
  SfxTrack,
  ThemeProvider,
  VoiceTrack,
} from "../../../kit/motion";
import { SCENES } from "./beats";
import { CUES, FPS, MUSIC, SIZE, THEME, TIMELINE } from "./plan";

/**
 * The film: backdrop, one Sequence per beat, then the sound layer.
 * For one continuous world, replace the Sequences with a single <Camera> whose keys follow the
 * beats (see references/kit-api.md, "Continuous world"). For scene transitions use
 * <TransitionSeries> and layoutBeats(..., { overlap }).
 */
export const Film: React.FC = () => (
  <ThemeProvider theme={THEME}>
    <AbsoluteFill>
      <Backdrop />
      {TIMELINE.beats.map((b) => {
        const Scene = SCENES[b.id];
        return (
          <Sequence
            key={b.id}
            name={b.id}
            from={b.from}
            durationInFrames={b.durationInFrames}
            premountFor={FPS}
          >
            {Scene ? <Scene beat={b} /> : null}
          </Sequence>
        );
      })}
      <VoiceTrack lines={TIMELINE.voice} />
      <MusicBed src={MUSIC.src} voice={TIMELINE.voice} />
      <SfxTrack cues={CUES} />
    </AbsoluteFill>
  </ThemeProvider>
);

/** Register in src/motion/films/index.ts: { id: "<Slug>Film", component: Film, ...FILM_META } */
export const FILM_META = {
  ...SIZE,
  fps: FPS,
  durationInFrames: TIMELINE.durationInFrames,
};
