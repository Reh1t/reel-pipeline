import { Audio } from "@remotion/media";
import React from "react";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Sequence,
  staticFile,
} from "remotion";
import { BrandingHeader } from "./components/BrandingHeader";
import { CameraRig } from "./components/CameraRig";
import { Captions } from "./components/Captions";
import { ReelBackdrop } from "./components/ReelBackdrop";
import { waitForFonts } from "./fonts";
import { AudioCardScene } from "./scenes/AudioCardScene";
import { BeatsScene } from "./scenes/BeatsScene";
import { CardShineScene } from "./scenes/CardShineScene";
import { ChatScene } from "./scenes/ChatScene";
import { ClipScene } from "./scenes/ClipScene";
import { CtaScene } from "./scenes/CtaScene";
import { DiffScene } from "./scenes/DiffScene";
import { FlowScene } from "./scenes/FlowScene";
import { HookScene } from "./scenes/HookScene";
import { LogoDrawScene } from "./scenes/LogoDrawScene";
import { RepoScene } from "./scenes/RepoScene";
import { SplitScene } from "./scenes/SplitScene";
import { StatScene } from "./scenes/StatScene";
import { TerminalScene } from "./scenes/TerminalScene";
import { TimelineScene } from "./scenes/TimelineScene";
import {
  CONTENT_WIDTH,
  REEL_FPS,
  type ResolvedPalette,
  resolvePalette,
  SAFE_SIDE,
  STAGE_HEIGHT,
  STAGE_TOP,
  THEME,
} from "./theme";
import type {
  BackdropStyle,
  MusicConfig,
  PacingPreset,
  ReelProps,
  ResolvedScene,
  ResolvedVideoScript,
  SceneSurface,
} from "./types";

type SpeechWindow = {
  startFrame: number;
  endFrame: number;
};

function resolveMusicSettings(music: MusicConfig | undefined): {
  track: string;
  volume: number;
  duckVolume: number;
} | null {
  if (!music) return null;
  if (typeof music === "string") {
    const trimmed = music.trim();
    return trimmed ? { track: trimmed, volume: 0.16, duckVolume: 0.045 } : null;
  }
  const track = music.track?.trim();
  if (!track) return null;
  return {
    track,
    volume: typeof music.volume === "number" ? music.volume : 0.16,
    duckVolume: typeof music.duckVolume === "number" ? music.duckVolume : 0.045,
  };
}

function computeDuckedMusicVolume(
  frame: number,
  totalFrames: number,
  windows: readonly SpeechWindow[],
  baseVolume: number,
  duckVolume: number,
): number {
  const rampFrames = 5;
  let speechActivity = 0;

  for (const w of windows) {
    if (frame >= w.startFrame && frame <= w.endFrame) {
      speechActivity = 1;
      break;
    }
    if (frame >= w.startFrame - rampFrames && frame < w.startFrame) {
      const rampIn = (frame - (w.startFrame - rampFrames)) / rampFrames;
      speechActivity = Math.max(speechActivity, rampIn);
    } else if (frame > w.endFrame && frame <= w.endFrame + rampFrames) {
      const rampOut = 1 - (frame - w.endFrame) / rampFrames;
      speechActivity = Math.max(speechActivity, rampOut);
    }
  }

  let vol = baseVolume + (duckVolume - baseVolume) * speechActivity;
  if (frame < 8) {
    vol *= frame / 8;
  }
  if (totalFrames > 12 && frame > totalFrames - 10) {
    vol *= Math.max(0, (totalFrames - frame) / 10);
  }
  return Math.max(0, Math.min(1, vol));
}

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

function defaultBackdropForScene(scene: ResolvedScene): BackdropStyle {
  switch (scene.type) {
    case "hook":
    case "beats":
      return "shapes";
    case "terminal":
    case "diff":
    case "repo":
      return "code";
    case "flow":
    case "timeline":
      return "dots";
    default:
      return "grid";
  }
}

function resolveAutoContrastSurface(
  scene: ResolvedScene,
  index: number,
  autoContrast: boolean | undefined,
): SceneSurface | undefined {
  if (scene.surface) return scene.surface;
  if (!autoContrast) return undefined;
  return index % 2 === 1 ? "paper" : "dark";
}

const SceneVisual: React.FC<{
  readonly scene: ResolvedScene;
  readonly palette: ResolvedPalette;
  readonly branding: ReelProps["branding"];
  readonly script: ResolvedVideoScript;
  readonly sfxEnabled: boolean;
}> = ({ scene, palette, branding, script, sfxEnabled }) => {
  switch (scene.type) {
    case "hook":
      return <HookScene scene={scene} palette={palette} />;
    case "terminal":
      return (
        <TerminalScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "stat":
      return (
        <StatScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "diff":
      return <DiffScene scene={scene} palette={palette} />;
    case "repo":
      return (
        <RepoScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "flow":
      return (
        <FlowScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "cta":
      return (
        <CtaScene
          scene={scene}
          branding={branding}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "beats":
      return (
        <BeatsScene
          scene={scene}
          palette={palette}
          themeName={script.theme}
          accentHex={script.accent}
          sfxEnabled={sfxEnabled}
        />
      );
    case "timeline":
      return (
        <TimelineScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "chat":
      return (
        <ChatScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "split":
      return (
        <SplitScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "card-shine":
      return (
        <CardShineScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "audio-card":
      return (
        <AudioCardScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "logo-draw":
      return (
        <LogoDrawScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "clip":
      return (
        <ClipScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
  }
};

export const ReelComposition: React.FC<ReelProps> = ({ script, branding }) => {
  const scenes = script.scenes ?? [];
  const globalSfx = script.sfx ?? true;
  const captionStyle = script.captionStyle ?? "pill";
  const pacing: PacingPreset = script.pacing ?? "balanced";
  const musicSettings = resolveMusicSettings(script.music);

  const timelineItems: Array<{
    scene: ResolvedScene;
    idx: number;
    startFrame: number;
    sceneDuration: number;
  }> = [];
  const speechWindows: SpeechWindow[] = [];

  let cursorFrame = 0;
  scenes.forEach((scene, idx) => {
    const sceneDuration = secondsToFrames(scene.seconds);
    const startFrame = cursorFrame;
    cursorFrame += sceneDuration;
    timelineItems.push({ scene, idx, startFrame, sceneDuration });

    const speechSec =
      scene.audioDuration && scene.audioDuration > 0
        ? scene.audioDuration
        : Math.max(0.2, scene.seconds - 0.15);
    const speechFrames = Math.min(
      sceneDuration,
      Math.max(1, Math.round(speechSec * REEL_FPS)),
    );
    speechWindows.push({
      startFrame,
      endFrame: startFrame + speechFrames,
    });
  });

  const totalFrames = Math.max(1, cursorFrame);

  return (
    <AbsoluteFill style={{ backgroundColor: THEME.background }}>
      {musicSettings ? (
        <Audio
          loop
          loopVolumeCurveBehavior="extend"
          src={staticFile(musicSettings.track)}
          volume={(f) =>
            computeDuckedMusicVolume(
              f,
              totalFrames,
              speechWindows,
              musicSettings.volume,
              musicSettings.duckVolume,
            )
          }
        />
      ) : null}

      {timelineItems.map(({ scene, idx, startFrame, sceneDuration }) => {
        const surface = resolveAutoContrastSurface(
          scene,
          idx,
          script.autoContrast,
        );
        const palette = resolvePalette({
          theme: script.theme,
          accent: script.accent,
          surface,
        });
        const backdropStyle =
          scene.backdrop ?? script.backdrop ?? defaultBackdropForScene(scene);
        const defaultCamera = pacing === "fast" ? "push-fast" : "push";
        const camera = scene.camera ?? script.camera ?? defaultCamera;
        const transition = scene.transition ?? script.transition ?? "pop";
        const sfxEnabled = scene.sfx ?? globalSfx;

        return (
          <Sequence
            key={`${idx}-${scene.type}`}
            name={`Scene ${idx + 1} (${scene.type})`}
            from={startFrame}
            durationInFrames={sceneDuration}
          >
            <ReelBackdrop palette={palette} backdropStyle={backdropStyle} />

            {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
            {sfxEnabled && idx > 0 && transition !== "none" ? (
              <Sequence durationInFrames={8} layout="none">
                <Audio src={staticFile("sfx/whoosh.wav")} volume={0.14} />
              </Sequence>
            ) : null}

            <BrandingHeader
              branding={branding}
              palette={palette}
              sceneIndex={idx}
              totalScenes={scenes.length}
              headerStyle={script.headerStyle}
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
              <CameraRig
                camera={camera}
                enterTransition={transition}
                pacing={pacing}
                sceneSeed={idx + 1}
              >
                <SceneVisual
                  scene={scene}
                  palette={palette}
                  branding={branding}
                  script={script}
                  sfxEnabled={sfxEnabled}
                />
              </CameraRig>
            </div>

            <Captions
              text={scene.say}
              audioDurationSeconds={scene.audioDuration}
              wordTimings={scene.wordTimings}
              palette={palette}
              captionStyle={captionStyle}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
