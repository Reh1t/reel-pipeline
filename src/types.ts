export type BrandingConfig = {
  name: string;
  title: string;
  handle: string;
};

export type ThemePresetName =
  | "midnight"
  | "editorial"
  | "neon"
  | "emerald"
  | "studio-light";

export type SceneSurface = "dark" | "light" | "paper" | "accent";
export type CameraMotion = "none" | "push" | "pull" | "float" | "punch";
export type SceneTransitionType =
  | "none"
  | "pop"
  | "whip-up"
  | "whip-left"
  | "zoom";
export type BackdropStyle = "grid" | "dots" | "shapes" | "code" | "clean";
export type CaptionStyle = "pill" | "minimal" | "kinetic";

export type SceneTimingFields = {
  say: string;
  seconds: number;
  audio: string;
  audioDuration?: number;
  surface?: SceneSurface;
  camera?: CameraMotion;
  transition?: SceneTransitionType;
  backdrop?: BackdropStyle;
  sfx?: boolean;
};

export type HookSceneData = SceneTimingFields & {
  type: "hook";
  text?: string;
  headline?: string;
  title?: string;
  subtext?: string;
  badge?: string;
  style?: "default" | "selection" | "editorial" | "stamp";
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

export type StatSceneData = SceneTimingFields & {
  type: "stat";
  value: number | string;
  prefix?: string;
  unit?: string;
  label: string;
  sublabel?: string;
  decimals?: number;
  variant?: "bar" | "ring";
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
  | ChatSceneData;

export type ResolvedVideoScript = {
  title?: string;
  theme?: ThemePresetName;
  accent?: string;
  autoContrast?: boolean;
  backdrop?: BackdropStyle;
  captionStyle?: CaptionStyle;
  camera?: CameraMotion;
  transition?: SceneTransitionType;
  sfx?: boolean;
  scenes: ResolvedScene[];
};

export type ReelProps = {
  script: ResolvedVideoScript;
  branding: BrandingConfig;
};
