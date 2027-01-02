import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import catalog from "../../scripts/studio/scene-catalog.json";
import { BRANDING } from "../branding";
import { ReelComposition } from "../Composition";
import { REEL_FPS } from "../theme";
import { KineticLine, ThemeProvider } from "../kit/motion";
import { CharacterLayer, type CharStyle } from "./char2d/Character";
import {
  CrowdLayer,
  BubbleLayer,
  DoodleLayer,
  IconLayer,
  PaperLayer,
  SkyLayer,
} from "./char2d/scene";
import { skyParams } from "./char2d/sky";
import type { ResolvedScene } from "../types";
import shared from "./blocks.json";
import { type DiagramProps, Flow, Process } from "./diagrams";
import { Callout, Chart, Compare, Gauge } from "./diagramsData";
import { KaraokeCaption, type KaraokeParams } from "./KaraokeCaption";
import { captionParams } from "./karaoke";
import { QuoteBox, type QuoteParams } from "./QuoteBox";
import { CutawayLayer } from "./world/Cutaway";
import {
  legacyBlockIds,
  lookupBlock,
  sameIds,
  warnOnce as warnPlan,
  withDefaults,
} from "./registry";
import type { PlanAspect, ShotWord } from "./types";

/** What every block gets: its layer's params and asset, the shot's voice line, and the shot's size. */
export type BlockProps = {
  params: Record<string, unknown>;
  asset: string;
  say: string;
  /** The voice line's word timings, when the plan has them (plan.timed.json). */
  words?: ShotWord[];
  durationInFrames: number;
  width: number;
  height: number;
  aspect: PlanAspect;
};

/** The studio's own top-level look for a fresh project (topLevel() in scripts/studio/compose.mjs), minus voice, music and brand. */
const STUDIO_LOOK = {
  aesthetic: "cloud-os",
  theme: "studio-light",
  autoContrast: false,
  pacing: "balanced",
  showHeader: false,
  showCaptions: false,
  fullBleed: true,
  backdrop: "clean",
  camera: "none",
  // eslint-disable-next-line @remotion/non-pure-animation -- the Reel's scene transition, not a CSS one
  transition: "none",
  sfx: false, // a plan asks for its sound itself
} as const;

const warnOnce = (message: string) => warnPlan(`PlanFilm: ${message}`);

/**
 * A storyboard scene (an imported `legacy.<scene>` layer: params hold the scene's fields, `screen` its content),
 * drawn by the Reel composition as a one-scene video in the studio's look: same backdrop, camera and scene component.
 * shortcut: no compose.mjs pass (asset renaming, example timing, footage, 3D model fields, polish), no header,
 * captions, voice or sound effects; opaque (a layer under it doesn't show); 1:1 and 4:5 get the 9:16 layout;
 * scene animations are timed for 30 fps. Upgrade when plans render real projects (issue #339).
 */
const LegacyBlock =
  (type: string): React.FC<BlockProps> =>
  ({ params, say, durationInFrames, aspect }) => {
    if (aspect !== "9:16" && aspect !== "16:9")
      warnOnce(
        `legacy blocks have no ${aspect} layout yet, using 9:16 (may crop)`,
      );
    const screen = (params.screen ?? {}) as Record<string, unknown>;
    const scene = {
      ...screen,
      type,
      say,
      seconds: durationInFrames / REEL_FPS, // the Reel counts frames at REEL_FPS: same frame count as the shot
      audio: "",
    } as ResolvedScene;
    return (
      <ReelComposition
        branding={BRANDING}
        script={{
          ...STUDIO_LOOK,
          aspect: aspect === "16:9" ? "16:9" : "9:16",
          scenes: [scene],
        }}
      />
    );
  };

/** A layer's params over the block's defaults in blocks.json, wrong types dropped. */
const defaultsOf = <T,>(id: string): T =>
  (shared.blocks.find((b) => b.id === id)?.params ?? {}) as T;

const paramsOf = <T,>(id: string, params: Record<string, unknown>): T =>
  withDefaults(defaultsOf<Record<string, unknown>>(id), params) as T;

const SolidBg: React.FC<BlockProps> = ({ params }) => {
  const { color } = paramsOf<{ color: string }>("bg.solid", params);
  return <AbsoluteFill style={{ backgroundColor: color }} />;
};

const GradientBg: React.FC<BlockProps> = ({ params }) => {
  const p = paramsOf<{ from: string; to: string; angle: number }>(
    "bg.gradient",
    params,
  );
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${p.angle}deg, ${p.from}, ${p.to})`,
      }}
    />
  );
};

const SIZES = ["hero", "display", "title", "body"] as const;
/** A KineticLine size: a preset name or px at the reference canvas; anything else is "display". */
const sizeOf = (v: unknown): (typeof SIZES)[number] | number =>
  (typeof v === "number" && Number.isFinite(v) && v > 0) ||
  SIZES.includes(v as never)
    ? (v as (typeof SIZES)[number] | number)
    : "display";

/** Words land one at a time (KineticLine); *asterisk* words get the serif accent in the same colour. */
const KineticType: React.FC<BlockProps> = ({ params, width }) => {
  const p = paramsOf<{
    text: string;
    size: string;
    color: string;
    shadow: boolean; // keeps light text readable over a photo
  }>("type.kinetic", params);
  return (
    <ThemeProvider theme={{ ink: p.color, accent: p.color }}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <KineticLine
          text={p.text}
          size={sizeOf(params.size)}
          color={p.color}
          maxWidth={width * 0.84}
          style={
            p.shadow ? { textShadow: "0 2px 18px rgba(0,0,0,0.55)" } : undefined
          }
        />
      </AbsoluteFill>
    </ThemeProvider>
  );
};

/** The layer's asset (a path under public/), cover-fit, pushing in slowly over the shot. */
const MediaImage: React.FC<BlockProps> = ({
  params,
  asset,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { push } = paramsOf<{ push: number }>("media.image", params);
  if (!asset) return null;
  const scale = interpolate(
    frame,
    [0, durationInFrames],
    [1, 1 + Math.min(Math.max(push, 0), 0.5)],
    {
      extrapolateRight: "clamp",
    },
  );
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img
        src={/^https?:/i.test(asset) ? asset : staticFile(asset)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
};

/** char.stickman / char.doodle / char.silhouette: one rig (src/plan/char2d/), three looks. */
const CharBlock =
  (look: CharStyle): React.FC<BlockProps> =>
  ({ params, width, height }) => (
    <CharacterLayer
      look={look}
      params={paramsOf(`char.${look}`, params)}
      width={width}
      height={height}
    />
  );

/** bg.sky: its params over the defaults, but `glow` as the plan wrote it, so false, 0 or null can turn it off. */
const SkyBlock: React.FC<BlockProps> = ({ params }) => (
  <SkyLayer params={skyParams(paramsOf("bg.sky", params), params)} />
);

/** A scene block (src/plan/char2d/scene.tsx) that needs only its params over the defaults. */
const ParamsBlock =
  (
    id: string,
    Layer: React.FC<{ params: Record<string, unknown> }>,
  ): React.FC<BlockProps> =>
  ({ params }) => <Layer params={paramsOf(id, params)} />;

const Karaoke: React.FC<BlockProps> = (props) => (
  <KaraokeCaption
    {...props}
    p={captionParams(
      defaultsOf<KaraokeParams>("caption.karaoke"),
      props.params,
    )}
  />
);

const Quote: React.FC<BlockProps> = ({ params }) => (
  <QuoteBox p={paramsOf<QuoteParams>("type.quote", params)} />
);

/** How many entries of each text param a diagram draws; the plan's glyph check reads the same (studio_api/typefaces.py). */
const drawsOf = (id: string) =>
  (shared.blocks.find((b) => b.id === id)?.draws ?? {}) as Record<
    string,
    number
  >;

const diagram =
  (id: string, Diagram: React.FC<DiagramProps>): React.FC<BlockProps> =>
  ({ params, durationInFrames }) => (
    <Diagram
      p={paramsOf<DiagramProps["p"]>(id, params)}
      raw={params}
      draws={drawsOf(id)}
      durationInFrames={durationInFrames}
    />
  );

/**
 * fx.sound: the layer's asset (a sound under public/) played `at` seconds into the shot.
 * shortcut: the shot's end cuts it off; give a long sound to the shot where it should ring out.
 */
const Sound: React.FC<BlockProps> = ({ params, asset, durationInFrames }) => {
  const { fps } = useVideoConfig();
  const p = paramsOf<{ at: number; volume: number }>("fx.sound", params);
  const from = Math.max(0, Math.round(p.at * fps));
  if (!asset || from >= durationInFrames) return null;
  return (
    <Sequence from={from} layout="none">
      <Audio
        src={staticFile(asset)}
        volume={Math.min(1, Math.max(0, p.volume))}
      />
    </Sequence>
  );
};

const NEW_BLOCKS: Record<string, React.FC<BlockProps>> = {
  "bg.solid": SolidBg,
  "bg.gradient": GradientBg,
  "type.kinetic": KineticType,
  "media.image": MediaImage,
  "char.stickman": CharBlock("stickman"),
  "char.doodle": CharBlock("doodle"),
  "char.silhouette": CharBlock("silhouette"),
  "char.crowd": ParamsBlock("char.crowd", CrowdLayer),
  "prop.icon": ParamsBlock("prop.icon", IconLayer),
  "bg.sky": SkyBlock,
  "bg.paper": ParamsBlock("bg.paper", PaperLayer),
  "fx.doodle": ParamsBlock("fx.doodle", DoodleLayer),
  "caption.karaoke": Karaoke,
  "type.quote": Quote,
  "diagram.flow": diagram("diagram.flow", Flow),
  "diagram.process": diagram("diagram.process", Process),
  "diagram.compare": diagram("diagram.compare", Compare),
  "diagram.gauge": diagram("diagram.gauge", Gauge),
  "diagram.callout": diagram("diagram.callout", Callout),
  "diagram.chart": diagram("diagram.chart", Chart),
  "world.cutaway": ({ params, durationInFrames }) => (
    <CutawayLayer
      params={paramsOf("world.cutaway", params)}
      durationInFrames={durationInFrames}
    />
  ),
  "fx.bubble": ParamsBlock("fx.bubble", BubbleLayer),
  "fx.sound": Sound,
};
sameIds(
  shared.blocks.map((b) => b.id),
  Object.keys(NEW_BLOCKS),
);

export const BLOCKS: Readonly<Record<string, React.FC<BlockProps>>> = {
  ...Object.fromEntries(
    legacyBlockIds(catalog).map((id) => [
      id,
      LegacyBlock(id.slice("legacy.".length)),
    ]),
  ),
  ...NEW_BLOCKS,
};

/** A block that can't be drawn: a visible marker with the reason, never a crash. */
const Placeholder: React.FC<{ readonly text: string }> = ({ text }) => {
  warnOnce(`${text}, showing a placeholder`);
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        padding: 48,
        textAlign: "center",
        background:
          "repeating-linear-gradient(45deg, #1C1C1E 0 24px, #2C2C2E 24px 48px)",
        color: "#FFFFFF",
        fontFamily: "monospace",
        fontSize: 48,
      }}
    >
      {text}
    </AbsoluteFill>
  );
};

/** A block that throws while drawing (e.g. a legacy scene without the footage compose.mjs would add) shows a placeholder. */
class BlockBoundary extends React.Component<
  { readonly id: string; readonly children: React.ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <Placeholder
        text={`block ${this.props.id} failed: ${this.state.error}`}
      />
    );
  }
}

export const Block: React.FC<BlockProps & { readonly id: string }> = ({
  id,
  ...props
}) => {
  const Component = lookupBlock(BLOCKS, id);
  return Component ? (
    // keyed on the layer, so an edited layer (in the Studio) gets a fresh try
    <BlockBoundary
      key={JSON.stringify([id, props.params, props.asset])}
      id={id}
    >
      <Component {...props} />
    </BlockBoundary>
  ) : (
    <Placeholder text={`unknown block: ${id}`} />
  );
};
