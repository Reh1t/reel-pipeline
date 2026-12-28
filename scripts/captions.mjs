#!/usr/bin/env node
/**
 * Caption files (SRT, VTT) for a built video, from the word timings of its voice.
 *
 *   node scripts/captions.mjs public/build/video.resolved.json --srt out/my.srt --vtt out/my.vtt
 *
 * Run it after the build: the resolved file is replaced by the next video's.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { placeScenes } from "../src/kit/audio/timeline.ts";

const LINE_CHARS = 42;
/** A silence this long between two words starts a new caption. */
const PAUSE_SEC = 0.35;
/** A caption stays at least this long, if the next one leaves room. */
const MIN_SEC = 1;

const textOf = (words) => words.map((w) => w.word).join(" ");

/** Of the places where `words` can be cut in two, the one with the lowest `cost(left, right)`. */
function bestCut(words, cost) {
  const cuts = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1), words.slice(i + 1)]);
  return cuts.reduce((a, b) => (cost(...b) < cost(...a) ? b : a));
}

const unevenness = (a, b) => Math.abs(textOf(a).length - textOf(b).length);

/** One or two lines of at most 42 characters, about as long as each other; null when it needs more. */
function linesOf(words) {
  if (words.length === 1 || textOf(words).length <= LINE_CHARS)
    return [textOf(words)]; // a single longer word (a link) stays whole
  const lines = bestCut(words, unevenness).map(textOf);
  return lines.every((l) => l.length <= LINE_CHARS) ? lines : null;
}

/** Captions that fit two lines: cut near the middle, at the end of a sentence or clause where there is one. */
function split(words) {
  if (linesOf(words)) return [words];
  const [a, b] = bestCut(
    words,
    (l, r) => unevenness(l, r) - (/[.!?,;:]$/.test(l.at(-1).word) ? 25 : 0),
  );
  return [...split(a), ...split(b)];
}

/** The words of one scene, cut wherever the voice pauses. */
function phrases(words) {
  const out = [[]];
  for (const w of words) {
    const last = out.at(-1).at(-1);
    if (last && w.start - last.end >= PAUSE_SEC) out.push([]);
    out.at(-1).push(w);
  }
  return out;
}

/** [{ start, end, lines }] in seconds from the start of the video. */
export function captionCues(script) {
  const { placed, seconds } = placeScenes(script);
  const cues = placed.flatMap(({ scene, startSec }, i) => {
    if (!scene.say?.trim()) return [];
    if (!scene.wordTimings?.length)
      throw new Error(
        `scene ${i + 1} has no word timings: build the video without --no-align first`,
      );
    return phrases(scene.wordTimings)
      .flatMap(split)
      .map((words) => ({
        start: startSec + words[0].start,
        end: startSec + words.at(-1).end,
        lines: linesOf(words),
      }));
  });
  return cues.map((c, i) => ({
    ...c,
    end: Math.min(
      Math.max(c.end, c.start + MIN_SEC),
      cues[i + 1]?.start ?? seconds,
    ),
  }));
}

/** 3725.5 -> "01:02:05,500" (SRT; VTT writes a dot). */
const clock = (sec, dot) => {
  const ms = Math.round(sec * 1000);
  const part = (n, size) => String(Math.floor(n)).padStart(size, "0");
  return `${part(ms / 3.6e6, 2)}:${part((ms / 6e4) % 60, 2)}:${part((ms / 1000) % 60, 2)}${dot}${part(ms % 1000, 3)}`;
};

export const toSrt = (cues) =>
  cues
    .map(
      (c, i) =>
        `${i + 1}\n${clock(c.start, ",")} --> ${clock(c.end, ",")}\n${c.lines.join("\n")}\n`,
    )
    .join("\n");

export const toVtt = (cues) =>
  `WEBVTT\n\n${cues
    .map((c) => {
      const text = c.lines
        .join("\n")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;");
      return `${clock(c.start, ".")} --> ${clock(c.end, ".")}\n${text}\n`;
    })
    .join("\n")}`;

function main(argv) {
  const usage =
    "Usage: node scripts/captions.mjs <video.resolved.json> [--srt out.srt] [--vtt out.vtt]";
  const files = { srt: null, vtt: null };
  const pos = [];
  for (let i = 0; i < argv.length; i += 1) {
    const flag = /^--(srt|vtt)$/.exec(argv[i])?.[1];
    if (flag) files[flag] = argv[++i];
    else pos.push(argv[i]);
  }
  if (
    pos.length !== 1 ||
    pos[0].startsWith("-") ||
    !(files.srt || files.vtt) ||
    Object.values(files).some((f) => f === undefined || f?.startsWith("-"))
  )
    throw new Error(usage);
  const cues = captionCues(JSON.parse(fs.readFileSync(pos[0], "utf8")));
  for (const [kind, write] of Object.entries({ srt: toSrt, vtt: toVtt })) {
    if (!files[kind]) continue;
    fs.mkdirSync(path.dirname(path.resolve(files[kind])), { recursive: true });
    fs.writeFileSync(files[kind], write(cues), "utf8");
    console.log(`Wrote ${files[kind]} (${cues.length} captions)`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`captions: ${err.message}`);
    process.exit(1);
  }
}
