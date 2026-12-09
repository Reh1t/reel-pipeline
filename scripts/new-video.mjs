#!/usr/bin/env node
/**
 * Generate a 100% dynamic video script JSON (with zero React edits required).
 * Supports presets: product-launch | dev-reel | comparison
 *
 * Example:
 *   node scripts/new-video.mjs --preset product-launch --title "Acme Cloud" --brand "Acme Studio" --user "Jordan" --out examples/my-launch.json
 */
import fs from "node:fs";
import path from "node:path";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const preset = String(args.preset || "product-launch");
const aspect = String(
  args.aspect || (preset === "product-launch" ? "16:9" : "9:16"),
);
const title = String(args.title || "Your Product");
const brand = String(args.brand || "Acme Studio");
const user = String(args.user || "Jordan");
const tagline = String(args.tagline || "Animated by");
const clip = args.clip ? String(args.clip) : "";
const compareClip = args.compare ? String(args.compare) : "";
const outRel = String(args.out || `examples/generated-${preset}.json`);

function buildProductLaunch() {
  return {
    title: `${title} — ${brand}`,
    aspect,
    aesthetic: "cloud-os",
    tts: "kokoro",
    voiceSpeaker: "af_heart",
    theme: "studio-light",
    accent: "#2563EB",
    pacing: "balanced",
    emotion: "crisp",
    backdrop: "clean",
    captionStyle: "minimal",
    showHeader: false,
    showCaptions: false,
    fullBleed: true,
    sfx: true,
    music: {
      track: "library/music/launch-120bpm.wav",
      volume: 0.3,
      duckVolume: 0.11,
    },
    scenes: [
      {
        type: "sky-opener",
        say: `Meet ${title}. A faster, calmer way to work right on your desktop.`,
        mode: "opener",
        title: `Meet ${title}`,
        subtitle: "Built for macOS & Creators",
        cursorPill: `hey, ${user}! (^~^)`,
        showStickers: true,
        aiVideo: {
          imagePrompt:
            "bright sunny blue azure sky with luminous soft volumetric white cumulus clouds floating gently, wide open airy sky center, crisp studio daylight photography",
          prompt:
            "gentle slow cinematic camera drift through soft luminous white clouds in bright blue sky, smooth airy cloud wisps moving calmly, clean daylight",
          outName: "sky-opener-clouds",
          steps: 10,
          frames: 49,
          loopMode: "pingpong",
        },
        camera: "none",
        transition: "none",
        pauseAfterSec: 0.25,
      },
      {
        type: "mascot-orb",
        say: "And the best part? It adapts live across every app you open.",
        promptText: `Can ${title} adapt to any workflow?`,
        mascotVariant: "sky",
        orbProgressStart: 0.68,
        aiImage: {
          prompt:
            "minimal translucent frosted sky-blue glass orb resting softly over sunlit pearl studio desk backdrop, soft volumetric caustic light refraction, clean apple keynote product aesthetics, no text",
          outName: "mascot-orb-stage",
          steps: 6,
        },
        camera: "push",
        transition: "white-flash",
        pauseAfterSec: 0.25,
      },
      {
        type: "spatial-desktop",
        say: "Whether you are editing code, previewing renders, or reviewing metrics, context stays sharp.",
        cursorLabel: title,
        wallpaperAiImage: {
          prompt:
            "minimal soft sky blue and misty silver macOS abstract studio gradient wallpaper, smooth silk light waves, high taste clean aesthetic, no text",
          outName: "desktop-wallpaper",
          steps: 6,
        },
        windows: [
          {
            id: "primary",
            kind: clip ? "video" : "code",
            src: clip || undefined,
            title: `${brand} Studio — workspace`,
            focusFrameFrac: 0.22,
            chat: {
              user: "Summarize current sprint progress?",
              reply:
                "Zero regressions: build green and render exported cleanly.",
            },
            lines: [
              { code: `export const pipeline = "${brand}";`, accent: true },
              { code: `const target = "1920x1080 @ 30fps";` },
              {
                code: `await renderLocal({ gpu: "8GB", apiCost: "$0" });`,
                accent: true,
              },
            ],
          },
          {
            id: "preview",
            kind: "image",
            title: `${title} — Visual Preview`,
            focusFrameFrac: 0.56,
            aiImage: {
              prompt:
                "isometric sleek matte glass desk workspace with glowing cobalt blue light ribbon and floating translucent UI tiles, ultra clean modern studio product photography, no text",
              outName: "desktop-preview-art",
              steps: 6,
            },
            chat: {
              user: "Generate key visual variation.",
              reply: "Created local FLUX.2 still (seed 42, $0 API).",
            },
          },
          {
            id: "metrics",
            kind: "table",
            title: `${brand} Pipeline Metrics`,
            focusFrameFrac: 0.82,
            chat: {
              user: "Compare GPU & Cloud costs?",
              reply: "100% offline execution on RTX 3070 Ti ($0/render).",
            },
            rows: [
              ["Render Cost", "$0.00 Local", "Active"],
              ["Voice Engine", "Kokoro-82M 48kHz", "Ready"],
              ["Visual AI", "FLUX.2 + LTX-Video", "Cached"],
            ],
          },
        ],
        camera: "none",
        transition: "orb-zoom",
        pauseAfterSec: 0.25,
      },
      {
        type: "interactive-grid",
        say: "Your apps, your workflow, your buddy.",
        prefix: "your",
        rollingWords: ["apps.", "workflow.", "buddy."],
        widgets: {
          appName: title,
          sliderLabel: "Motion Intensity",
          sliderValue: "78%",
          calendarTitle: brand,
        },
        camera: "none",
        transition: "whip-up",
        pauseAfterSec: 0.25,
      },
      {
        type: "logo-draw",
        say: `Meet ${title}, animated by ${brand}.`,
        leadTitle: `Meet ${title}`,
        leadRatio: 0.34,
        eyebrow: `${tagline} ${brand.toUpperCase()}`,
        title: brand,
        subtitle: `Meet ${title}  ·  ${tagline} ${brand}`,
        monogram: brand.slice(0, 2).toUpperCase(),
        camera: "none",
        transition: "white-flash",
        pauseAfterSec: 0.65,
      },
    ],
  };
}

function buildComparison() {
  return {
    title: `${title} Comparison`,
    aspect,
    aesthetic: "cloud-os",
    tts: "kokoro",
    voiceSpeaker: "af_heart",
    theme: "studio-light",
    pacing: "fast",
    emotion: "hyped",
    sfx: true,
    scenes: [
      {
        type: "hook",
        style: "editorial",
        eyebrow: brand.toUpperCase(),
        headline: `${title} vNext`,
        subtext: `Built for ${user}`,
        say: `Here is the side-by-side difference with ${title}.`,
        transition: "none",
      },
      {
        type: "clip",
        layout: compareClip ? "split-video" : "window",
        src: clip || "build/images/demo.mp4",
        compareSrc: compareClip || undefined,
        title: `${title} Showcase`,
        label: "New Build",
        compareLabel: "Previous Build",
        say: "Faster local rendering, richer audio mastering, and zero API costs.",
        transition: "whip-up",
      },
      {
        type: "logo-draw",
        title: brand,
        eyebrow: `${tagline} ${brand.toUpperCase()}`,
        subtitle: `${title} · $0 Local AI`,
        say: `Powered completely locally by ${brand}.`,
        transition: "white-flash",
        pauseAfterSec: 0.5,
      },
    ],
  };
}

function buildDevReel() {
  return {
    title,
    aspect,
    aesthetic: "editorial-swiss",
    tts: "kokoro",
    voiceSpeaker: "af_heart",
    theme: "midnight",
    pacing: "fast",
    emotion: "hyped",
    sfx: true,
    scenes: [
      {
        type: "hook",
        style: "slam",
        eyebrow: brand.toUpperCase(),
        headline: title,
        subtext: "100% Local AI Pipeline",
        say: `Stop editing videos by hand with ${title}.`,
        transition: "none",
      },
      {
        type: "terminal",
        title: `${brand} CLI`,
        commands: [
          `node scripts/new-video.mjs --title "${title}"`,
          `npm run make -- ${outRel}`,
        ],
        say: "Generate scenes, AI visuals, and studio voiceover from a single script.",
        transition: "whip-left",
      },
      {
        type: "logo-draw",
        title: brand,
        eyebrow: `${tagline} ${brand.toUpperCase()}`,
        subtitle: title,
        say: `${brand}. Automated motion from JSON.`,
        transition: "white-flash",
        pauseAfterSec: 0.5,
      },
    ],
  };
}

const payload =
  preset === "comparison"
    ? buildComparison()
    : preset === "dev-reel"
      ? buildDevReel()
      : buildProductLaunch();

const outAbs = path.resolve(process.cwd(), outRel);
fs.mkdirSync(path.dirname(outAbs), { recursive: true });
fs.writeFileSync(outAbs, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(
  `Generated ${outRel} (preset=${preset}, aspect=${aspect}, scenes=${payload.scenes.length})`,
);
