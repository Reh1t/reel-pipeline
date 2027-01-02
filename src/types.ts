export type BrandingConfig = {
  name: string;
  title: string;
  handle: string;
  /** A picture under public/, shown in the header instead of the name's first letter. git ignores public/brands/. */
  avatar?: string; // "brands/me.jpg"
};

export type AspectRatioPreset = "9:16" | "16:9";
export type AestheticPreset =
  "default" | "cloud-os" | "editorial-swiss" | "cobalt-glass";
export type TtsBackendPreset = "auto" | "kokoro" | "chatterbox" | "qwen3";

export type ThemePresetName =
  "midnight" | "editorial" | "neon" | "emerald" | "studio-light";

export type SceneSurface = "dark" | "light" | "paper" | "accent";
export type CameraMotion =
  "none" | "push" | "push-fast" | "pull" | "float" | "punch";
export type SceneTransitionType =
  | "none"
  | "dissolve"
  | "pop"
  | "whip-up"
  | "whip-left"
  | "zoom"
  | "white-flash"
  | "orb-zoom"
  | "macro-pull"
  | "blur-swipe";
export type BackdropStyle = "grid" | "dots" | "shapes" | "code" | "clean";
export type CaptionStyle = "pill" | "minimal" | "kinetic" | "block";
export type HeaderStyle = "default" | "glass-tag";
export type PacingPreset = "fast" | "balanced" | "explainer";
export type VoiceEmotion = "hyped" | "crisp" | "story" | "suspense" | "urgent";

export type SfxCue = {
  name: string;
  atSec: number;
  volume?: number;
};

export type WordTimingEntry = {
  word: string;
  start: number;
  end: number;
};

export type MusicConfig =
  | string
  | {
      track: string;
      volume?: number;
      duckVolume?: number;
      /** Arrange the bed to the story (scripts/audio/score.py): muffled hook, drop on scene 2, break before the close. */
      arrange?: boolean;
      /** Set by score.py: the bed the arranged track was made from. */
      source?: string;
    };

export type SceneTimingFields = {
  say: string;
  seconds: number;
  audio: string;
  audioDuration?: number;
  wordTimings?: WordTimingEntry[];
  emotion?: VoiceEmotion;
  instruct?: string;
  /** Words the voice must stress; voice.py scores takes on them (qwen3). */
  stress?: string[];
  /** Takes to generate for this line; the best-scoring one is kept. */
  voiceTakes?: number;
  pauseAfterSec?: number;
  stampAtProgress?: number;
  surface?: SceneSurface;
  camera?: CameraMotion;
  transition?: SceneTransitionType;
  backdrop?: BackdropStyle;
  sfx?: boolean;
  sfxCues?: SfxCue[];
  fullBleed?: boolean;
};

export type HookSceneData = SceneTimingFields & {
  type: "hook";
  text?: string;
  headline?: string;
  title?: string;
  subtext?: string;
  badge?: string;
  eyebrow?: string;
  style?: "default" | "selection" | "editorial" | "stamp" | "slam";
  stamp?: string;
};

export type TerminalSceneData = SceneTimingFields & {
  type: "terminal";
  title?: string;
  commands?: string[];
  command?: string;
  lines?: string[];
  output?: string[] | string;
  pasteBadge?: string;
};

export type BentoStatTile = {
  label: string;
  value: number | string;
  prefix?: string;
  unit?: string;
  accent?: boolean;
};

export type StatSceneData = SceneTimingFields & {
  type: "stat";
  value: number | string;
  startValue?: number;
  prefix?: string;
  unit?: string;
  label: string;
  sublabel?: string;
  decimals?: number;
  variant?: "bar" | "ring" | "bento";
  stats?: BentoStatTile[];
  sparkline?: number[];
};

export type DiffLineObject = {
  type?: "add" | "remove" | "context";
  code: string;
  lineNumber?: number;
};

export type DiffSceneData = SceneTimingFields & {
  type: "diff";
  filename?: string;
  file?: string;
  lines?: Array<DiffLineObject | string>;
  removed?: string[];
  added?: string[];
};

export type RepoItemObject = {
  path: string;
  kind?: "dir" | "file";
  note?: string;
  highlight?: boolean;
};

export type RepoSceneData = SceneTimingFields & {
  type: "repo";
  repo?: string;
  root?: string;
  name?: string;
  title?: string;
  branch?: string;
  highlight?: string | string[];
  items?: Array<RepoItemObject | string>;
  files?: Array<RepoItemObject | string>;
  tree?: Array<RepoItemObject | string>;
};

export type FlowStepObject = {
  label: string;
  detail?: string;
  accent?: boolean;
};

export type FlowSceneData = SceneTimingFields & {
  type: "flow";
  title?: string;
  direction?: "vertical" | "horizontal";
  steps?: Array<FlowStepObject | string>;
  nodes?: Array<FlowStepObject | string>;
  boxes?: Array<FlowStepObject | string>;
};

export type CtaSceneData = SceneTimingFields & {
  type: "cta";
  style?: "default" | "liquid-glass" | "dm-funnel";
  handle?: string;
  line?: string;
  text?: string;
  tagline?: string;
  sub?: string;
  subtext?: string;
  badge?: string;
  buttonText?: string;
  clickedText?: string;
  stamp?: string;
  comment?: {
    author?: string;
    text: string;
    time?: string;
  };
  dm?: {
    sender?: string;
    message: string;
    linkTitle?: string;
    linkSubtitle?: string;
  };
};

export type BeatItemObject = {
  text: string;
  sub?: string;
  style?: "pop" | "selection" | "pill" | "stamp" | "code";
  surface?: SceneSurface;
  stamp?: string;
  weight?: number;
};

export type BeatsSceneData = SceneTimingFields & {
  type: "beats";
  beats: Array<BeatItemObject | string>;
  flipSurface?: boolean;
};

export type TimelineClipObject = {
  label: string;
  badge?: string;
  accent?: boolean;
};

export type TimelineSceneData = SceneTimingFields & {
  type: "timeline";
  title?: string;
  preview?: string;
  clips: Array<TimelineClipObject | string>;
};

export type ChatMessageObject = {
  author?: string;
  text: string;
  side?: "left" | "right";
  likes?: string | number;
  highlight?: boolean;
  stamp?: string;
};

export type ChatSceneData = SceneTimingFields & {
  type: "chat";
  title?: string;
  messages: ChatMessageObject[];
  replyPlaceholder?: string;
};

export type SplitSideContent = {
  badge?: string;
  headline: string;
  sub?: string;
  lines?: string[];
  chip?: string;
};

export type SplitSceneData = SceneTimingFields & {
  type: "split";
  title?: string;
  beforeLabel?: string;
  afterLabel?: string;
  before: SplitSideContent;
  after: SplitSideContent;
};

export type CardShineSceneData = SceneTimingFields & {
  type: "card-shine";
  eyebrow?: string;
  value: number | string;
  unit?: string;
  label?: string;
  handle?: string;
  badge?: string;
  caption?: string;
};

export type AudioCardSceneData = SceneTimingFields & {
  type: "audio-card";
  title: string;
  subtitle?: string;
  durationLabel?: string;
  badge?: string;
};

export type LogoDrawSceneData = SceneTimingFields & {
  type: "logo-draw";
  /** "lockup": product lead title, then the credited studio's mark + wordmark (title) on a dark end card. */
  variant?: "monogram" | "lockup";
  brand?: string;
  leadTitle?: string;
  leadSubheading?: string;
  eyebrow?: string;
  creditPrefix?: string;
  tagline?: string;
  leadRatio?: number;
  monogram?: string;
  svgPath?: string;
  title: string;
  subtitle?: string;
  /** "lockup" variant: filled mark drawn on the end card (outlines draw, then fill).
   *  Default: markStrokes, else the demo brand's stroke "A". */
  markPaths?: string[];
  /** "lockup" variant: stroke-only mark (round caps, drawn in), used when markPaths is not set.
   *  Stroke width 12 and glow are tuned for a 120-wide viewBox and scale with markViewBox. */
  markStrokes?: string[];
  /** viewBox for markPaths / markStrokes, e.g. "0 0 22.5 19". Default "0 0 120 120". */
  markViewBox?: string;
  /** End-card accent (stroke start, glow, pill). Default #2563EB. */
  accent?: string;
  /** End-card background. Default #0F172A. */
  endBg?: string;
  /** Wordmark font. Default "rounded". */
  wordmarkFont?: "rounded" | "display";
  /** "lockup" variant: monochrome brand (black / charcoal / grays, white glow, no blue tints).
   *  Defaults become accent #FFFFFF, endBg #141414, ink #111111. Default false. */
  mono?: boolean;
};

export type AiImageSpec =
  | string
  | {
      prompt: string;
      negative?: string;
      width?: number;
      height?: number;
      steps?: number;
      cfg?: number;
      seed?: number;
      outName?: string;
      /** Key out the plain white studio background (objects shot for the Metaphor Objects template). */
      cutout?: boolean;
      /** With cutout: crop to the object and centre it on a square, so it fills its slot. */
      trim?: boolean;
    };

export type AiVideoSpec =
  | string
  | {
      prompt: string;
      negative?: string;
      imagePrompt?: string;
      sourceImage?: string;
      width?: number;
      height?: number;
      outWidth?: number;
      outHeight?: number;
      frames?: number;
      genFps?: number;
      outFps?: number;
      steps?: number;
      cfg?: number;
      strength?: number;
      seed?: number;
      loopMode?: "blend" | "pingpong" | "forward";
      slowMo?: number;
      outName?: string;
    };

export type SkyStickerPlacement = {
  kind?: string;
  label?: string;
  xPct?: number;
  yPct?: number;
  rotDeg?: number;
  delay?: number;
};

export type SkyOpenerSceneData = SceneTimingFields & {
  type: "sky-opener";
  mode?: "opener" | "lockup";
  kicker?: string;
  title: string;
  subtitle?: string;
  cursorPill?: string;
  showStickers?: boolean;
  stickers?: SkyStickerPlacement[];
  backgroundImage?: string;
  backgroundVideo?: string;
  aiImage?: AiImageSpec;
  aiVideo?: AiVideoSpec;
  /** Where the cursor + pill land, [x, y] as fractions of the frame. Default [0.56, 0.49]. */
  cursorTo?: [number, number];
};

export type MascotOrbSceneData = SceneTimingFields & {
  type: "mascot-orb";
  promptText: string;
  /** Mascot palette (src/kit/components/Mascot.tsx MASCOT_PALETTES), e.g. "sky". The mascot shape is brand.mascot (default: glass orb). */
  mascotVariant?: string;
  orbProgressStart?: number;
  backgroundImage?: string;
  backgroundVideo?: string;
  mascotImage?: string;
  /** Show mascotImage whole, as a transparent cut-out (spec "cutout": true). Default: oval photo crop. */
  mascotCutout?: boolean;
  orbVideo?: string;
  aiImage?: AiImageSpec;
  aiVideo?: AiVideoSpec;
  mascotAiImage?: AiImageSpec;
  orbAiVideo?: AiVideoSpec;
};

export type SpatialDesktopFocus = "overview" | "daw" | "anatomy" | "sheets";

export type SpatialDesktopWindowSpec = {
  id?: string;
  kind: "video" | "image" | "code" | "daw" | "table" | "browser";
  title?: string;
  src?: string;
  image?: string;
  aiImage?: AiImageSpec;
  aiVideo?: AiVideoSpec;
  lines?: Array<{ code: string; accent?: boolean } | string>;
  rows?: string[][];
  columns?: string[];
  toast?: string;
  badge?: string;
  stepTarget?: string;
  focusFrameFrac?: number;
  chat?: {
    user: string;
    reply: string;
  };
};

export type SpatialDesktopSceneData = SceneTimingFields & {
  type: "spatial-desktop";
  promptHeader?: string;
  cursorLabel?: string;
  wallpaperImage?: string;
  wallpaperAiImage?: AiImageSpec;
  windows?: SpatialDesktopWindowSpec[];
  dawTitle?: string;
  dawStepTarget?: string;
  dawUserChat?: string;
  dawReplyChat?: string;
  anatomyUserChat?: string;
  anatomyReplyChat?: string;
  sheetsTitle?: string;
  sheetsUserChat?: string;
  sheetsReplyChat?: string;
  sheetsToast?: string;
  initialFocus?: SpatialDesktopFocus;
  /** Image above the opening prompt pill instead of the cloud mascot (from mascotAiImage). */
  mascotImage?: string;
  mascotAiImage?: AiImageSpec;
};

export type NotesHighlightSceneData = SceneTimingFields & {
  type: "notes-highlight";
  windowTitle?: string;
  /** Push toward the highlighted line and dim the rest (fixes the gold's 4.7 s still). */
  focusPush?: boolean;
  lines: string[];
  highlightLine: string;
};

/** Finder window on the product's drive → right-click → Get Info → marker on the proving row. */
export type FinderInfoSceneData = SceneTimingFields & {
  type: "finder-info";
  /** Drive name in the sidebar (default: brand name). */
  drive?: string;
  windowTitle?: string;
  sidebar?: string[];
  /** Up to 7 rows. onDisk defaults to "Zero bytes". */
  items: {
    name: string;
    size: string;
    onDisk?: string;
    kind?: "folder" | "file";
  }[];
  /** Name of the item that gets Get Info. */
  target: string;
  info: {
    size: string;
    onDisk?: string;
    where?: string;
    kind?: string;
    extra?: [string, string][];
  };
  /** Info row label to highlight. Default "On disk". */
  highlight?: string;
};

/** Version graph drawing itself: trunk, agent branches (some landing), caption, optional rewind. */
export type BranchGraphSceneData = SceneTimingFields & {
  type: "branch-graph";
  title?: string;
  /** Enlarge the whole graph around its centre (1 = gold size, up to 1.4). */
  zoom?: number;
  trunk?: string;
  /** 1–3 branches. */
  branches: { name: string; label?: string; color?: string; land?: boolean }[];
  caption?: string;
  rewindLabel?: string;
};

export type DotOrbitSceneData = SceneTimingFields & {
  type: "dot-orbit";
  openingText: string;
  closingText: string;
  dotCount?: number;
};

export type CustomizerSplitSceneData = SceneTimingFields & {
  type: "customizer-split";
  leftTitle?: string;
  packFrom?: string;
  packTo?: string;
  previewTitle?: string;
  previewImage?: string;
  aiImage?: AiImageSpec;
  navItems?: string[];
  wallpaperImage?: string;
  wallpaperAiImage?: AiImageSpec;
  headlineTop: string;
  headlineMid: string;
  headlineBottom: string;
  /** Product avatars instead of the built-in mascots and heads: each tile/head is previewImage hue-rotated. */
  packTiles?: {
    from: { label: string; hue?: number }[];
    to: { label: string; hue?: number }[];
  };
  /** Hue (deg) per head on the right panel: 3 in row 1, 5 in row 2. */
  headHues?: number[];
  /** Preview caption before / after the tab switch. */
  previewLabels?: [string, string];
  /** Settings strip under the "to" grid (default "Hair" + hair colours). */
  stripLabel?: string;
  stripColors?: string[];
};

export type SkyRailMilestone = {
  title: string;
  subtitle: string;
  color?: string;
  icon?: "target" | "click" | "puzzle";
};

export type SkyRailSceneData = SceneTimingFields & {
  type: "sky-rail";
  items: SkyRailMilestone[];
  backgroundImage?: string;
  backgroundVideo?: string;
  aiImage?: AiImageSpec;
  aiVideo?: AiVideoSpec;
};

/** Metaphor Objects template (docs/METAPHOR_OBJECTS_TEMPLATE.md): light backgrounds only. */
/** "brand" uses the brand kit's colours (brand.ink / paper / uiAccent); scenes without them fall back to mist. */
export type LightTone = "mist" | "sky" | "paper" | "brand";

export type ObjectLineSceneData = SceneTimingFields & {
  type: "object-line";
  /** One or two short lines, revealed word by word in time with the voice. */
  lines: string[];
  /** Words in the lines to set in the accent colour. */
  emphasis?: string[];
  /** Small pill under the line (e.g. "0 bytes on disk"). */
  caption?: string;
  tone?: LightTone;
  /** Where the object sits; the line goes opposite. Default "right". */
  layout?: "left" | "right" | "center";
  motion?: "float" | "swing" | "tilt";
  objectImage?: string;
  /** Generated object on a plain white background; use "cutout": true. */
  objectAiImage?: AiImageSpec;
  /** Set by the storyboard preview: a missing object shows a note for the reviewer. */
  previewNote?: boolean;
};

export type BeforeAfterSceneData = SceneTimingFields & {
  type: "before-after";
  /** The claim, shown when the two lists become one (max 7 words), e.g. "3 steps instead of 12". */
  line: string;
  emphasis?: string[];
  /** 2-12 short items: what it took before. */
  before: string[];
  /** 1-5 short items: what it takes now, never more than before. */
  after: string[];
  beforeLabel?: string;
  afterLabel?: string;
  tone?: LightTone;
};

export type TileLineSceneData = SceneTimingFields & {
  type: "tile-line";
  /** One short line (max 8 words), typed word by word with the voice. */
  line: string;
  emphasis?: string[];
  /** Up to 6 glass tiles drifting around the line: the product's own nouns. */
  tiles?: { name: string; note?: string }[];
  tone?: LightTone;
};

export type OrbAgentsSceneData = SceneTimingFields & {
  type: "orb-agents";
  line: string;
  emphasis?: string[];
  /** Text inside the orb (the product name). */
  center?: string;
  /** Up to 6 chips orbiting the orb. */
  items?: string[];
  tone?: LightTone;
};

export type ChecklistSceneData = SceneTimingFields & {
  type: "checklist";
  line: string;
  emphasis?: string[];
  title?: string;
  /** 2-5 rows that tick on one by one. */
  rows: string[];
  tone?: LightTone;
};

export type ShortcutSceneData = SceneTimingFields & {
  type: "shortcut";
  /** Typed beside the keys (max 7 words). */
  line: string;
  emphasis?: string[];
  /** 1-4 keys in the order they are pressed, e.g. ["Ctrl", "K"]. */
  keys: string[];
  tone?: LightTone;
};

export type FileMeterSceneData = SceneTimingFields & {
  type: "file-meter";
  /** Typed beside the card (max 9 words). */
  line: string;
  emphasis?: string[];
  /** The file whose size counts up, e.g. { name: "A003_C001_4K.mov", size: "48.6 GB", kind: "video" }. */
  file: { name: string; size: string; kind?: "video" | "folder" | "doc" };
  /** Up to 3 more files drifting beside it. */
  files?: { name: string; size: string }[];
  /** Label of the growing meter (default "Size"). */
  sizeLabel?: string;
  /** Label and value of the meter that holds still (default "On disk" / "Zero bytes"). */
  holdLabel?: string;
  holdValue?: string;
  tone?: LightTone;
};

export type WordSwapSceneData = SceneTimingFields & {
  type: "word-swap";
  lead: string;
  /** 2-4 words swapped through one giant pill. */
  words: string[];
  tone?: LightTone;
};

export type TypeSkySceneData = SceneTimingFields & {
  type: "type-sky";
  /** The hook question (max 10 words). Write {chip} where the product pill goes. */
  line: string;
  emphasis?: string[];
  /** Text of the inline product pill (usually the product name). */
  chip?: string;
  skyImage?: string;
  /** Painted sky, landscape. */
  skyAiImage?: AiImageSpec;
};

export type EndCardSceneData = SceneTimingFields & {
  type: "end-card";
  name?: string;
  tagline?: string;
  cta?: string;
  url?: string;
  tone?: LightTone;
  /** Opt-in: official store badges under the call to action (files in public/brands/stores/). */
  stores?: StoreBadge[];
  /** The clip's frame at atSec holds behind the card, blurred (story formats that end on evidence). voice.py sets atSec. */
  over?: { src: string; atSec?: number };
  /** The beat's longest length (story formats); voice.py trims the tail after the real voice to keep to it. */
  maxSec?: number;
};

export type StoreBadge = "google-play" | "app-store";

/** A real screen recording or screenshot of a mobile app in a neutral phone frame (not an iPhone). */
export type PhoneScreenSceneData = SceneTimingFields & {
  type: "phone-screen";
  /** Video or image under public/ (the studio copies project footage to build/footage/<slug>/). */
  src: string;
  /** Short line beside the phone (16:9) or above it (9:16). */
  headline?: string;
  sub?: string;
  /** 16:9 only: which side the phone stands on. Default "right". */
  side?: "left" | "right";
  /** Slow push toward one spot of the screen: x, y in 0..1 of the screen, scale up to 1.6. */
  focus?: { x: number; y: number; scale?: number };
  /** Small pill over the phone's top corner, e.g. "Airplane mode on". */
  chip?: string;
  startAtSec?: number;
  playbackRate?: number;
  /** The recording's own sound, 0..1 (default 0 = muted); ducked under the voice. */
  volume?: number;
  /** The recording fills the frame (no phone): gameplay reels. 16:9 shows it over a blurred copy. */
  fullScreen?: boolean;
  /** Full screen only: the product's logo and name in the top left corner for the whole scene. */
  brandMark?: boolean;
  /** 9:16: where the mark's top edge sits, 0..1 of the height (default: just below the area Reels covers). */
  brandAt?: number;
  /** Full screen only: where the headline sits, clear of the recording's own HUD (default "top"); a number 0..1 is the band's centre as a share of the height ("middle" = 0.5). */
  textAt?: "top" | "middle" | "bottom" | number;
  /** Plays on from where the scene before it stopped in the same clip (a result's follow-up); voice.py sets startAtSec. */
  continues?: boolean;
  /** How the line lands on the moment (studio story formats); voice.py sets startAtSec / voiceLeadSec from it. */
  lands?: "during" | "on-peak" | "before";
  /** The moment's peak (the hit) and end, in seconds of the recording (scripts/evidence/moments.py). */
  peakAtSec?: number;
  momentEndSec?: number;
  /** Set by voice.py: the line starts this long into the scene. */
  voiceLeadSec?: number;
  /** The beat's longest length (story formats); voice.py trims the clip's tail after the line to keep to it. */
  maxSec?: number;
  /** A result call: the headline slams in with the voice (studio story formats). */
  slam?: boolean;
  /** A thin outline around the number the line says (a score, a target): box [x, y, w, h] as fractions of
   * the recording's box on screen; drawn from atSec (seconds into the scene, default voiceLeadSec) to the scene's end. */
  callout?: { box: [number, number, number, number]; atSec?: number };
  /** Full screen only, instead of focus: the camera moves to each zoom (x, y, scale as in focus) from atSec,
   * in seconds of the recording. */
  closeUps?: { atSec: number; x: number; y: number; scale: number }[];
};

/** A 3D model (.glb) in motion with an optional headline (src/kit/motion/Object3D; renders need --gl=angle). */
export type Object3DSceneData = SceneTimingFields & {
  type: "object-3d";
  /** A .glb under public/ (the studio takes it from the project's models). */
  src: string;
  headline?: string;
  /** Default "spin". head-dip turns `parts` about `pivot` (src/kit/motion/presets3d.ts). */
  motion?: "spin" | "rise" | "swing" | "head-dip";
  /** head-dip: the point the parts turn about, in the model's units (Y up), e.g. a neck at [0, 1, 0]. */
  pivot?: [number, number, number];
  /** head-dip: the model's named parts (Sculta part names) that dip. */
  parts?: string[];
};

/** A project .glb whose parts land, line up and close into the product (pipeline/blender/parts_assemble.py). */
export type ProductAssembleSceneData = SceneTimingFields & {
  type: "product-assemble";
  /** A .glb under public/ (the studio takes it from the project's models). */
  src: string;
  /** Up to two short lines printed into the render. */
  words?: string[];
  /** Which way the parts come apart: "y" towards the viewer, "x" sideways, "z" up. Default "y". */
  axis?: "x" | "y" | "z";
  /** Set at build time: folder under public/ with the rendered 0000.png… frames. */
  clip?: string;
  fps?: number;
  first?: number;
  last?: number;
  /** Set by the storyboard preview: the clip is rendered at build time, so show a note. */
  previewNote?: boolean;
};

export type InteractiveGridWidgets = {
  appName?: string;
  sliderLabel?: string;
  sliderValue?: string;
  calendarTitle?: string;
  tabs?: [string, string, string];
};

export type InteractiveGridSceneData = SceneTimingFields & {
  type: "interactive-grid";
  prefix?: string;
  rollingWords?: string[];
  triplets?: [string, string, string];
  widgets?: InteractiveGridWidgets;
};

export type ClipLayout = "phone" | "window" | "split-video" | "card";

export type ClipSceneData = SceneTimingFields & {
  type: "clip";
  src: string;
  compareSrc?: string;
  layout?: ClipLayout;
  title?: string;
  label?: string;
  compareLabel?: string;
  badge?: string;
  compareBadge?: string;
  callout?: string;
  caption?: string;
  startAtSec?: number;
  endAtSec?: number;
  compareStartAtSec?: number;
  compareEndAtSec?: number;
  playbackRate?: number;
  muted?: boolean;
  volume?: number;
  loop?: boolean;
  fit?: "cover" | "contain";
};

export type ResolvedScene =
  | HookSceneData
  | TerminalSceneData
  | StatSceneData
  | DiffSceneData
  | RepoSceneData
  | FlowSceneData
  | CtaSceneData
  | BeatsSceneData
  | TimelineSceneData
  | ChatSceneData
  | SplitSceneData
  | CardShineSceneData
  | AudioCardSceneData
  | LogoDrawSceneData
  | SkyOpenerSceneData
  | MascotOrbSceneData
  | SpatialDesktopSceneData
  | NotesHighlightSceneData
  | DotOrbitSceneData
  | FinderInfoSceneData
  | BranchGraphSceneData
  | CustomizerSplitSceneData
  | SkyRailSceneData
  | InteractiveGridSceneData
  | ObjectLineSceneData
  | EndCardSceneData
  | TypeSkySceneData
  | FileMeterSceneData
  | OrbAgentsSceneData
  | ChecklistSceneData
  | ShortcutSceneData
  | WordSwapSceneData
  | TileLineSceneData
  | BeforeAfterSceneData
  | ClipSceneData
  | PhoneScreenSceneData
  | Object3DSceneData
  | ProductAssembleSceneData;

export type ResolvedVideoScript = {
  title?: string;
  aspect?: AspectRatioPreset;
  aesthetic?: AestheticPreset;
  tts?: TtsBackendPreset;
  /** Default takes per line for qwen3; the best-scoring take is kept (see voice.py). */
  voiceTakes?: number;
  /** How the voice says names it gets wrong: { "Lumic": "Loo mick" } or Kokoro phonemes "/…/" (pipeline/pronounce.py). */
  pronounce?: Record<string, string>;
  /** Seconds the voice waits after an audible transition (0/absent = gold behaviour). */
  voiceLeadSec?: number;
  /** The studio story format this video was built with (formats/<id>.json); QA adds its targets. */
  storyFormat?: string;
  /** "under-voice" ducks every SFX under speech; absent/"legacy" = gold behaviour. */
  sfxMix?: "legacy" | "under-voice";
  /** Product brand for the cloud-os scenes (logo or stroke mark, mascot, Dock icon, stickers); see src/brand.tsx.
   *  Without one the scenes show the fictional demo brand "Acme". */
  brand?: import("./brand").Brand;
  theme?: ThemePresetName;
  accent?: string;
  autoContrast?: boolean;
  pacing?: PacingPreset;
  emotion?: VoiceEmotion;
  music?: MusicConfig;
  backdrop?: BackdropStyle;
  captionStyle?: CaptionStyle;
  headerStyle?: HeaderStyle;
  showHeader?: boolean;
  showCaptions?: boolean;
  fullBleed?: boolean;
  camera?: CameraMotion;
  transition?: SceneTransitionType;
  sfx?: boolean;
  scenes: ResolvedScene[];
};

export type ReelProps = {
  script: ResolvedVideoScript;
  branding: BrandingConfig;
};
