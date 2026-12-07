import React from "react";
import { Composition } from "remotion";
import { BRANDING } from "./branding";
import { calculateReelMetadata, ReelComposition } from "./Composition";
import { REEL_FPS, REEL_HEIGHT, REEL_WIDTH } from "./theme";

export const RemotionRoot: React.FC = () => {
  return (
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
              text: "Run *make.ps1* to generate your Reel",
              say: "Run make dot P S one to generate your Reel.",
              seconds: 3,
              audio: "",
            },
          ],
        },
      }}
    />
  );
};
