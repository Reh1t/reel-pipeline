import { Audio } from "@remotion/media";
import React from "react";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import {
  MixProvider,
  SfxDelay,
  sfxDuckFactor,
  UNDER_VOICE_SFX_TRIM,
} from "./kit/audio/mix";
import {
  applyVoiceLead,
  secondsToFrames,
  voiceLeadFrames,
} from "./kit/audio/timeline";
import { BrandProvider, uiAccentVars } from "./brand";
import { BrandingHeader } from "./kit/components/BrandingHeader";
import { CameraRig } from "./kit/components/CameraRig";
import { Captions } from "./kit/components/Captions";
import { ReelBackdrop } from "./kit/components/ReelBackdrop";
import { waitForFonts } from "./fonts";
import { SceneDurationContext } from "./sceneContext";
import { AudioCardScene } from "./scenes/AudioCardScene";
import { BeatsScene } from "./scenes/BeatsScene";
import { CardShineScene } from "./scenes/CardShineScene";
import { ChatScene } from "./scenes/ChatScene";
import { ClipScene } from "./scenes/ClipScene";
import { PHONE_CAPTION_TOP, PhoneScreenScene } from "./scenes/PhoneScreenScene";
import { CtaScene } from "./scenes/CtaScene";
import { CustomizerSplitScene } from "./scenes/CustomizerSplitScene";
import { DiffScene } from "./scenes/DiffScene";
import { DotOrbitScene } from "./scenes/DotOrbitScene";
import { FlowScene } from "./scenes/FlowScene";
import { HookScene } from "./scenes/HookScene";
import { InteractiveGridScene } from "./scenes/InteractiveGridScene";
import { LogoDrawScene } from "./scenes/LogoDrawScene";
import { MascotOrbScene } from "./scenes/MascotOrbScene";
import { NotesHighlightScene } from "./scenes/NotesHighlightScene";
import { FinderInfoScene } from "./scenes/FinderInfoScene";
import { BranchGraphScene } from "./scenes/BranchGraphScene";
import { ObjectLineScene } from "./scenes/ObjectLineScene";
import { EndCardScene } from "./scenes/EndCardScene";
import { Object3DScene } from "./scenes/Object3DScene";
import { ProductAssembleScene } from "./scenes/ProductAssembleScene";
import { TileLineScene } from "./scenes/TileLineScene";
import { BeforeAfterScene } from "./scenes/BeforeAfterScene";
import { TypeSkyScene } from "./scenes/TypeSkyScene";
import { FileMeterScene } from "./scenes/FileMeterScene";
import { OrbAgentsScene } from "./scenes/OrbAgentsScene";
import { ChecklistScene } from "./scenes/ChecklistScene";
import { ShortcutScene } from "./scenes/ShortcutScene";
import { WordSwapScene } from "./scenes/WordSwapScene";
import { RepoScene } from "./scenes/RepoScene";
import { SkyOpenerScene } from "./scenes/SkyOpenerScene";
import { SkyRailScene } from "./scenes/SkyRailScene";
import { SpatialDesktopScene } from "./scenes/SpatialDesktopScene";
import { SplitScene } from "./scenes/SplitScene";
import { libraryPath } from "./assetPath";
import { sceneTransition } from "./kit/motion/overlayMath";
import { StatScene } from "./scenes/StatScene";
import { TerminalScene } from "./scenes/TerminalScene";
import { TimelineScene } from "./scenes/TimelineScene";
import {
  CONTENT_WIDTH,
  getCanvasDimensions,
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
    return trimmed
      ? { track: libraryPath(trimmed), volume: 0.16, duckVolume: 0.045 }
      : null;
  }
  const track = music.track?.trim();
  if (!track) return null;
  return {
    track: libraryPath(track),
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

export const calculateReelMetadata: CalculateMetadataFunction<
  ReelProps
> = async ({ props, abortSignal }) => {
  await waitForFonts();

  let script: ResolvedVideoScript = props.script;

  const isPlaceholderScript =
    script.scenes.length === 1 &&
    script.scenes[0]?.type === "hook" &&
    script.scenes[0].text === "Run *npm run make* to generate your Reel";

  if (isPlaceholderScript) {
    try {
      const response = await fetch(staticFile("build/video.resolved.json"), {
        signal: abortSignal,
      });
      if (response.ok) {
        const parsed = (await response.json()) as ResolvedVideoScript;
        if (
          parsed &&
          Array.isArray(parsed.scenes) &&
          parsed.scenes.length > 0
        ) {
          script = parsed;
        }
      }
    } catch (err) {
      if (abortSignal.aborted) {
        throw err;
      }
    }
  }

  script = applyVoiceLead(script); // no-op unless script.voiceLeadSec > 0

  const totalFrames = script.scenes.reduce(
    (sum, scene) => sum + secondsToFrames(scene.seconds),
    0,
  );
  const { width, height } = getCanvasDimensions(script.aspect);

  return {
    durationInFrames: Math.max(1, totalFrames),
    width,
    height,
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
    case "sky-opener":
      return (
        <SkyOpenerScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "mascot-orb":
      return (
        <MascotOrbScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "spatial-desktop":
      return (
        <SpatialDesktopScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "notes-highlight":
      return (
        <NotesHighlightScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "finder-info":
      return (
        <FinderInfoScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "branch-graph":
      return (
        <BranchGraphScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "object-line":
      return (
        <ObjectLineScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "orb-agents":
      return (
        <OrbAgentsScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "checklist":
      return (
        <ChecklistScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "shortcut":
      return (
        <ShortcutScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "word-swap":
      return (
        <WordSwapScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "file-meter":
      return (
        <FileMeterScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "type-sky":
      return (
        <TypeSkyScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "before-after":
      return (
        <BeforeAfterScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "tile-line":
      return (
        <TileLineScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "end-card":
      return (
        <EndCardScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "dot-orbit":
      return (
        <DotOrbitScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "customizer-split":
      return (
        <CustomizerSplitScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "sky-rail":
      return (
        <SkyRailScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "interactive-grid":
      return (
        <InteractiveGridScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
        />
      );
    case "clip":
      return (
        <ClipScene scene={scene} palette={palette} sfxEnabled={sfxEnabled} />
      );
    case "object-3d":
      return <Object3DScene scene={scene} palette={palette} />;
    case "product-assemble":
      return <ProductAssembleScene scene={scene} />;
    case "phone-screen":
      return (
        <PhoneScreenScene
          scene={scene}
          palette={palette}
          sfxEnabled={sfxEnabled}
          captionsOn={script.showCaptions ?? true}
        />
      );
  }
};

const DISSOLVE_FRAMES = 10;

/** Fades the entering scene in from a soft blur over the outgoing one. */
const DissolveLayer: React.FC<{
  readonly frames: number;
  readonly children: React.ReactNode;
}> = ({ frames, children }) => {
  const frame = useCurrentFrame();
  if (frame > frames) return <AbsoluteFill>{children}</AbsoluteFill>;
  const t = interpolate(frame, [0, frames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  return (
    <AbsoluteFill
      style={{
        opacity: t,
        filter: `blur(${(1 - t) * 14}px)`,
        transform: `scale(${1.03 - 0.03 * t})`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const OrbPortalLayer: React.FC<{
  readonly orbLeadFrames: number;
  readonly children: React.ReactNode;
}> = ({ orbLeadFrames, children }) => {
  const frame = useCurrentFrame();
  if (orbLeadFrames <= 0 || frame > orbLeadFrames + 3) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }
  const t = interpolate(frame, [0, orbLeadFrames + 2], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const radiusPct = 3 + t * 82;
  const ringOpacity = interpolate(t, [0, 0.2, 0.85, 1], [0.25, 0.95, 0.78, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        clipPath: `circle(${radiusPct.toFixed(2)}% at 50% 50%)`,
        WebkitClipPath: `circle(${radiusPct.toFixed(2)}% at 50% 50%)`,
      }}
    >
      {children}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at 50% 50%, rgba(125,211,252,0) ${Math.max(0, radiusPct - 8).toFixed(1)}%, rgba(147,197,253,0.48) ${radiusPct.toFixed(1)}%, rgba(255,255,255,0.85) ${(radiusPct + 1.5).toFixed(1)}%, transparent ${(radiusPct + 5).toFixed(1)}%)`,
          opacity: ringOpacity,
          pointerEvents: "none",
          zIndex: 90,
        }}
      />
    </div>
  );
};

export const ReelComposition: React.FC<ReelProps> = ({ script, branding }) => {
  const scenes = script.scenes ?? [];
  const globalSfx = script.sfx ?? true;
  const captionStyle = script.captionStyle ?? "pill";
  const showHeader = script.showHeader ?? true;
  const showCaptions = script.showCaptions ?? true;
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
    const lead = voiceLeadFrames(scene); // 0 unless script.voiceLeadSec
    speechWindows.push({
      startFrame: startFrame + lead,
      endFrame: Math.min(
        startFrame + sceneDuration,
        startFrame + lead + speechFrames,
      ),
    });
  });

  const totalFrames = Math.max(1, cursorFrame);

  const sfxMix = script.sfxMix ?? "legacy";
  const underVoice = sfxMix === "under-voice";

  return (
    <BrandProvider brand={script.brand}>
      <MixProvider windows={speechWindows} mode={sfxMix}>
        <AbsoluteFill
          style={{
            backgroundColor: THEME.background,
            ...uiAccentVars(script.brand),
          }}
        >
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
              scene.backdrop ??
              script.backdrop ??
              defaultBackdropForScene(scene);
            const defaultCamera = pacing === "fast" ? "push-fast" : "push";
            const camera = scene.camera ?? script.camera ?? defaultCamera;
            const transition = sceneTransition(
              scene,
              scenes[idx - 1],
              script.transition,
            );
            const sfxEnabled = scene.sfx ?? globalSfx;
            const isFullBleed =
              scene.type === "product-assemble" ||
              (scene.fullBleed ??
                script.fullBleed ??
                (script.aspect === "16:9" && !showHeader && !showCaptions));
            // Overlap with the previous scene: orb-zoom opens through a ring, dissolve fades in over it.
            const orbLeadFrames =
              transition === "orb-zoom" && idx > 0 && startFrame >= 12
                ? 12
                : transition === "dissolve" &&
                    idx > 0 &&
                    startFrame >= DISSOLVE_FRAMES
                  ? DISSOLVE_FRAMES
                  : 0;
            const isDissolve = transition === "dissolve" && orbLeadFrames > 0;
            // A dissolving scene starts early, so its word timings move with it and beats stay on the voice.
            const visualScene = isDissolve
              ? {
                  ...scene,
                  wordTimings: scene.wordTimings?.map((w) => ({
                    ...w,
                    start: w.start + orbLeadFrames / REEL_FPS,
                    end: w.end + orbLeadFrames / REEL_FPS,
                  })),
                }
              : scene;
            const seqFrom = startFrame - orbLeadFrames;
            const seqDuration = sceneDuration + orbLeadFrames;

            const visualBody = (
              <>
                <ReelBackdrop palette={palette} backdropStyle={backdropStyle} />

                {scene.audio ? (
                  <Sequence
                    from={orbLeadFrames + voiceLeadFrames(scene)}
                    layout="none"
                  >
                    <Audio src={staticFile(scene.audio)} />
                  </Sequence>
                ) : null}
                {sfxEnabled &&
                idx > 0 &&
                transition !== "none" &&
                transition !== "dissolve"
                  ? (() => {
                      const sfxAsset =
                        transition === "white-flash"
                          ? {
                              file: "library/sfx/white-flash.wav",
                              frames: 22,
                              vol: 0.78,
                              at: 0,
                            }
                          : transition === "macro-pull"
                            ? {
                                file: "library/sfx/macro-pull.wav",
                                frames: 26,
                                vol: 0.78,
                                at: 0,
                              }
                            : transition === "blur-swipe"
                              ? {
                                  file: "library/sfx/blur-swipe.wav",
                                  frames: 18,
                                  vol: 0.82,
                                  at: 0,
                                }
                              : transition === "orb-zoom"
                                ? {
                                    file: "library/sfx/lens-swell.wav",
                                    frames: 28,
                                    vol: 0.8,
                                    at: 0,
                                  }
                                : transition === "pop"
                                  ? {
                                      file: "library/sfx/pop.wav",
                                      frames: 14,
                                      vol: 0.7,
                                      at: orbLeadFrames,
                                    }
                                  : {
                                      file: "library/sfx/whoosh.wav",
                                      frames: 16,
                                      vol: 0.76,
                                      at: orbLeadFrames,
                                    };
                      return (
                        <Sequence
                          from={sfxAsset.at}
                          durationInFrames={sfxAsset.frames}
                          layout="none"
                        >
                          <Audio
                            src={staticFile(sfxAsset.file)}
                            volume={
                              underVoice
                                ? (f) =>
                                    sfxAsset.vol *
                                    UNDER_VOICE_SFX_TRIM *
                                    sfxDuckFactor(
                                      seqFrom + sfxAsset.at + f,
                                      speechWindows,
                                    )
                                : sfxAsset.vol
                            }
                          />
                        </Sequence>
                      );
                    })()
                  : null}
                {sfxEnabled && scene.sfxCues
                  ? scene.sfxCues.map((cue, cueIdx) => (
                      <Sequence
                        key={`cue-${cueIdx}-${cue.name}`}
                        from={
                          orbLeadFrames +
                          Math.max(0, Math.round(cue.atSec * REEL_FPS))
                        }
                        durationInFrames={32}
                        layout="none"
                      >
                        <Audio
                          src={staticFile(`library/sfx/${cue.name}.wav`)}
                          volume={
                            underVoice
                              ? (f) =>
                                  (cue.volume ?? 0.72) *
                                  sfxDuckFactor(
                                    seqFrom +
                                      orbLeadFrames +
                                      Math.max(
                                        0,
                                        Math.round(cue.atSec * REEL_FPS),
                                      ) +
                                      f,
                                    speechWindows,
                                  )
                              : (cue.volume ?? 0.72)
                          }
                        />
                      </Sequence>
                    ))
                  : null}

                {showHeader ? (
                  <BrandingHeader
                    branding={branding}
                    palette={palette}
                    sceneIndex={idx}
                    totalScenes={scenes.length}
                    headerStyle={script.headerStyle}
                  />
                ) : null}

                <div
                  style={
                    isFullBleed
                      ? {
                          position: "absolute",
                          inset: 0,
                          overflow: "hidden",
                        }
                      : {
                          position: "absolute",
                          top: STAGE_TOP,
                          left: SAFE_SIDE,
                          width: CONTENT_WIDTH,
                          height: STAGE_HEIGHT,
                          overflow: "hidden",
                        }
                  }
                >
                  <CameraRig
                    camera={camera}
                    enterTransition={transition}
                    pacing={pacing}
                    sceneSeed={idx + 1}
                  >
                    <SceneVisual
                      scene={visualScene}
                      palette={palette}
                      branding={branding}
                      script={script}
                      sfxEnabled={sfxEnabled}
                    />
                  </CameraRig>
                </div>

                {showCaptions ? (
                  <Captions
                    text={scene.say}
                    audioDurationSeconds={scene.audioDuration}
                    wordTimings={scene.wordTimings}
                    palette={palette}
                    captionStyle={captionStyle}
                    // A vertical phone-screen fills the caption slot: its captions sit above the phone instead.
                    top={
                      scene.type === "phone-screen" && script.aspect === "9:16"
                        ? PHONE_CAPTION_TOP
                        : undefined
                    }
                  />
                ) : null}
              </>
            );

            return (
              <Sequence
                key={`${idx}-${scene.type}`}
                name={`Scene ${idx + 1} (${scene.type})`}
                from={seqFrom}
                durationInFrames={seqDuration}
              >
                <SceneDurationContext.Provider value={seqDuration}>
                  {isDissolve ? (
                    <DissolveLayer frames={orbLeadFrames}>
                      <SfxDelay notBefore={startFrame}>{visualBody}</SfxDelay>
                    </DissolveLayer>
                  ) : orbLeadFrames > 0 ? (
                    <OrbPortalLayer orbLeadFrames={orbLeadFrames}>
                      {visualBody}
                    </OrbPortalLayer>
                  ) : (
                    visualBody
                  )}
                </SceneDurationContext.Provider>
              </Sequence>
            );
          })}
        </AbsoluteFill>
      </MixProvider>
    </BrandProvider>
  );
};
