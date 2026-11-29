export type BrandingConfig = {
  name: string;
  title: string;
  handle: string;
};

export type SceneTimingFields = {
  say: string;
  seconds: number;
  audio: string;
  audioDuration?: number;
};

export type HookSceneData = SceneTimingFields & {
  type: "hook";
  text?: string;
  headline?: string;
  title?: string;
  subtext?: string;
  badge?: string;
};

export type TerminalSceneData = SceneTimingFields & {
  type: "terminal";
  title?: string;
  commands?: string[];
  command?: string;
  lines?: string[];
  output?: string[] | string;
};

export type StatSceneData = SceneTimingFields & {
  type: "stat";
  value: number | string;
  prefix?: string;
  unit?: string;
  label: string;
  sublabel?: string;
  decimals?: number;
};

export type DiffLineObject = {
  type?: "add" | "remove" | "context";
  code: string;
  lineNumber?: number;
};

export type DiffSceneData = SceneTimingFields & {
  type: "diff";
  filename?: string;
  lines: Array<DiffLineObject | string>;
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
  name?: string;
  title?: string;
  branch?: string;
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
  badge?: string;
};

export type ResolvedScene =
  | HookSceneData
  | TerminalSceneData
  | StatSceneData
  | DiffSceneData
  | RepoSceneData
  | FlowSceneData
  | CtaSceneData;

export type ResolvedVideoScript = {
  title?: string;
  accent?: string;
  scenes: ResolvedScene[];
};

export type ReelProps = {
  script: ResolvedVideoScript;
  branding: BrandingConfig;
};
