export type BrandingConfig = {
  name: string;
  title: string;
  handle: string;
};

export type AspectRatioPreset = "9:16" | "16:9";
export type AestheticPreset = "default" | "cloud-os" | "editorial-swiss" | "cobalt-glass";
export type TtsBackendPreset = "auto" | "kokoro" | "chatterbox" | "qwen3" | "orpheus";

export type ThemePresetName =
  | "midnight"
  | "editorial"
  | "neon"
  | "emerald"
  | "studio-light";

export type SceneSurface = "dark" | "light" | "paper" | "accent";
export type CameraMotion = "none" | "push" | "push-fast" | "pull" | "float" | "punch";
export type SceneTransitionType =
  | "none"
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
    };

export type SceneTimingFields = {
  say: string;
  seconds: number;
  audio: string;
  audioDuration?: number;
  wordTimings?: WordTimingEntry[];
  emotion?: VoiceEmotion;
  instruct?: string;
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
  variant?: "monogram" | "nollaframe";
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
};

export type MascotOrbSceneData = SceneTimingFields & {
  type: "mascot-orb";
  promptText: string;
  mascotVariant?: string;
  orbProgressStart?: number;
  backgroundImage?: string;
  backgroundVideo?: string;
  mascotImage?: string;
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
};

export type NotesHighlightSceneData = SceneTimingFields & {
  type: "notes-highlight";
  windowTitle?: string;
  lines: string[];
  highlightLine: string;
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
  | CustomizerSplitSceneData
  | SkyRailSceneData
  | InteractiveGridSceneData
  | ClipSceneData;

export type ResolvedVideoScript = {
  title?: string;
  aspect?: AspectRatioPreset;
  aesthetic?: AestheticPreset;
  tts?: TtsBackendPreset;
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
