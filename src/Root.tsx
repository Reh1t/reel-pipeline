import React from "react";
import { Composition } from "remotion";
import { BRANDING } from "./branding";
import { calculateReelMetadata, ReelComposition } from "./Composition";
import { REEL_FPS, REEL_HEIGHT, REEL_WIDTH } from "./theme";
import { FILMS } from "./motion/films";
import { MotionKitSampler } from "./motion/KitSampler";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Reel"
        component={ReelComposition}
        durationInFrames={90}
        fps={REEL_FPS}
        width={REEL_WIDTH}
        height={REEL_HEIGHT}
        calculateMetadata={calculateReelMetadata}
        defaultProps={{
          branding: {
            name: BRANDING.name,
            title: BRANDING.title,
            handle: BRANDING.handle,
          },
          script: {
            theme: "midnight",
            captionStyle: "pill",
            scenes: [
              {
                type: "hook",
                text: "Run *npm run make* to generate your Reel",
                say: "Run make dot P S one to generate your Reel.",
                seconds: 3,
                audio: "",
              },
            ],
          },
        }}
      />
      <Composition
        id="MotionKitSampler"
        component={MotionKitSampler}
        durationInFrames={307}
        fps={30}
        width={1080}
        height={1920}
      />
      {FILMS.map((f) => (
        <Composition
          key={f.id}
          id={f.id}
          component={f.component}
          durationInFrames={f.durationInFrames}
          fps={f.fps}
          width={f.width}
          height={f.height}
        />
      ))}
    </>
  );
};
