import React from "react";
import { Audio } from "@remotion/media";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Sequence,
  staticFile,
} from "remotion";
import { BrandingHeader } from "./components/BrandingHeader";
import { Captions } from "./components/Captions";
import { ReelBackdrop } from "./components/ReelBackdrop";
import { waitForFonts } from "./fonts";
import { CtaScene } from "./scenes/CtaScene";
import { DiffScene } from "./scenes/DiffScene";
import { FlowScene } from "./scenes/FlowScene";
import { HookScene } from "./scenes/HookScene";
import { RepoScene } from "./scenes/RepoScene";
import { StatScene } from "./scenes/StatScene";
import { TerminalScene } from "./scenes/TerminalScene";
import {
  CONTENT_WIDTH,
  REEL_FPS,
  SAFE_SIDE,
  STAGE_HEIGHT,
  STAGE_TOP,
  THEME,
} from "./theme";
import type { ReelProps, ResolvedScene, ResolvedVideoScript } from "./types";

function secondsToFrames(seconds: number): number {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 3;
  return Math.max(1, Math.round(safeSeconds * REEL_FPS));
}

export const calculateReelMetadata: CalculateMetadataFunction<ReelProps> = async ({
  props,
  abortSignal,
}) => {
  await waitForFonts();

  let script: ResolvedVideoScript = props.script;

  try {
    const response = await fetch(staticFile("video.resolved.json"), {
      signal: abortSignal,
    });
    if (response.ok) {
      const parsed = (await response.json()) as ResolvedVideoScript;
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        script = parsed;
      }
    }
  } catch (err) {
    if (abortSignal.aborted) {
      throw err;
    }
    // Fall back to defaultProps when video.resolved.json has not been generated yet.
  }

  const totalFrames = script.scenes.reduce(
    (sum, scene) => sum + secondsToFrames(scene.seconds),
    0,
  );

  return {
    durationInFrames: Math.max(1, totalFrames),
    props: {
      ...props,
      script,
    },
  };
};

const SceneVisual: React.FC<{
  readonly scene: ResolvedScene;
  readonly accent: string;
  readonly branding: ReelProps["branding"];
}> = ({ scene, accent, branding }) => {
  switch (scene.type) {
    case "hook":
      return <HookScene scene={scene} accent={accent} />;
    case "terminal":
      return <TerminalScene scene={scene} accent={accent} />;
    case "stat":
      return <StatScene scene={scene} accent={accent} />;
    case "diff":
      return <DiffScene scene={scene} accent={accent} />;
    case "repo":
      return <RepoScene scene={scene} accent={accent} />;
    case "flow":
      return <FlowScene scene={scene} accent={accent} />;
    case "cta":
      return <CtaScene scene={scene} branding={branding} accent={accent} />;
  }
};

export const ReelComposition: React.FC<ReelProps> = ({ script, branding }) => {
  const accent = script.accent?.trim() || THEME.defaultAccent;
  const scenes = script.scenes ?? [];

  let cursorFrame = 0;

  return (
    <AbsoluteFill style={{ backgroundColor: THEME.background }}>
      <ReelBackdrop accent={accent} />

      {scenes.map((scene, idx) => {
        const sceneDuration = secondsToFrames(scene.seconds);
        const startFrame = cursorFrame;
        cursorFrame += sceneDuration;

        return (
          <Sequence
            key={`${idx}-${scene.type}`}
            name={`Scene ${idx + 1} (${scene.type})`}
            from={startFrame}
            durationInFrames={sceneDuration}
          >
            {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}

            <BrandingHeader
              branding={branding}
              accent={accent}
              sceneIndex={idx}
              totalScenes={scenes.length}
            />

            <div
              style={{
                position: "absolute",
                top: STAGE_TOP,
                left: SAFE_SIDE,
                width: CONTENT_WIDTH,
                height: STAGE_HEIGHT,
                overflow: "hidden",
              }}
            >
              <SceneVisual scene={scene} accent={accent} branding={branding} />
            </div>

            <Captions
              text={scene.say}
              audioDurationSeconds={scene.audioDuration}
              accent={accent}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
