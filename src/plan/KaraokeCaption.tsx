import { measureText } from "@remotion/layout-utils";
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { FONT_FACES } from "../fontManifest";
import { EASE, prog } from "../kit/motion";
import { isLightHex } from "../theme";
import {
  activeWord,
  captionStyle,
  chunkPages,
  emphasized,
  isRtl,
  pageAt,
  scriptFont,
  timedWords,
  uncoveredChars,
} from "./karaoke";
import type { ShotWord } from "./types";

export type KaraokeParams = {
  font: string; // "" = the script's font (Inter, Noto Nastaliq Urdu, Noto Naskh Arabic)
  size: number; // px when the frame's short side is 1080 px
  color: string;
  highlight: string; // the word being spoken
  box: boolean;
  position: string; // bottom | middle | top
  wordsPerLine: number;
  lines: number; // 1 or 2
  style: string; // "" (the look above) | outline | clean | box | punch: see CAPTION_STYLES
  emphasis: unknown[]; // words to mark
  emphasisColor: string; // "" = underline them (the brand default), else this colour
};

// Centre of the caption as a share of frame height: "bottom" sits at 70%, above the Reels/Shorts caption and button area.
const CENTER: Record<string, number> = { bottom: 0.7, middle: 0.5, top: 0.27 };
const SIDE = 0.1; // of frame width, each side: clear of the right-hand action buttons
// "" style: today's caption
const PLAIN = {
  stroke: 0,
  upper: false,
  reveal: false,
  weight: "800",
  shadow: true,
};

/** The shot's voice line as captions, two lines at most, the spoken word lit; Urdu and Arabic read right to left. */
export const KaraokeCaption: React.FC<{
  p: KaraokeParams;
  say: string;
  words?: ShotWord[];
  durationInFrames: number;
}> = ({ p, say, words, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const text = words?.length ? words.map((w) => w.text).join(" ") : say;
  const rtl = isRtl(text);
  const script = scriptFont(text);
  const named = p.font
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
  const families = [
    ...new Set([...named, ...(script ? [script] : []), INTER_FONT]),
  ];
  // Inter last (digits in an Urdu line); Latin letters and symbols (→ Ł ₹) may fall back, other scripts and emoji throw (a placeholder)
  const missing = uncoveredChars(text, families, FONT_FACES);
  const fatal = missing.filter((c) =>
    /\p{Extended_Pictographic}|[^\P{L}\p{Script=Latin}]/u.test(c),
  );
  if (frame === 0 && missing.length > fatal.length)
    console.warn(`caption.karaoke: a system font draws ${missing.join(" ")}`);
  if (fatal.length)
    throw new Error(
      `caption.karaoke: no vendored font (${families.join(", ")}) has ${fatal.join(" ")}; add one under public/fonts (scripts/fonts/vendor-fonts.mjs)`,
    );
  const fontFamily = families.map((f) => `"${f}"`).join(", ");
  const look = captionStyle(p.style)?.look ?? PLAIN;
  const hit = emphasized(p.emphasis);
  // upper-cased only when drawn: chunking must still see "Dr." as an abbreviation, not "DR." as a sentence end
  const shown = (text: string) => (look.upper ? text.toUpperCase() : text);
  const pages = chunkPages(
    timedWords(say, words, fps, durationInFrames),
    Math.max(1, Math.round(p.wordsPerLine)),
    Math.min(2, Math.max(1, Math.round(p.lines))),
    durationInFrames,
  );
  const maxWidth = width * (1 - 2 * SIDE) - (p.box ? width * 0.06 : 0);
  // One size for the whole shot: the widest line fits, so captions never jump in size between pages.
  const wanted = (Math.max(8, p.size) * Math.min(width, height)) / 1080;
  const widest = Math.max(
    1,
    ...pages.flatMap((pg) =>
      pg.lines.map(
        (l) =>
          measureText({
            text: shown(l.map((w) => w.text).join(" ")),
            fontFamily,
            fontSize: wanted,
            fontWeight: look.weight,
          }).width *
            1.12 + // the word gaps and the lit word's pop
          l.length * look.stroke * wanted, // the outline around each word
      ),
    ),
  );
  const fontSize = Math.min(wanted, (wanted * maxWidth) / widest);

  const page = pageAt(pages, frame);
  if (!page) return null;
  const lit = activeWord(page.lines.flat(), frame);
  // words that pop in as spoken need no page entrance
  const enter = look.reveal ? 1 : prog(frame, page.from, 5, EASE.out);
  // shortcut: only hex colours are judged (rgb()/named read as dark text), parse them when a plan needs them
  const light = isLightHex(p.color);
  const nastaliq = families.includes("Noto Nastaliq Urdu");
  return (
    <AbsoluteFill>
      <div
        dir={rtl ? "rtl" : "ltr"}
        style={{
          position: "absolute",
          left: width * SIDE,
          right: width * SIDE,
          top: height * (CENTER[p.position] ?? CENTER.bottom),
          transform: `translateY(calc(-50% + ${(1 - enter) * fontSize * 0.25}px))`,
          opacity: enter,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: fontSize * (nastaliq ? 0.45 : 0.12),
            padding: p.box ? `${fontSize * 0.3}px ${width * 0.03}px` : 0,
            borderRadius: fontSize * 0.35,
            // with revealed words, no empty box before the first is spoken
            backgroundColor:
              p.box && (lit || !look.reveal)
                ? "rgba(28, 28, 30, 0.82)"
                : "transparent",
            fontFamily,
            fontWeight: look.weight,
            fontSize,
            lineHeight: nastaliq ? 1.9 : 1.15, // Nastaliq stacks letters diagonally and needs the room
            // light words over a photo need the shadow; dark words on paper would only blur
            textShadow:
              p.box || !light || !look.shadow
                ? undefined
                : look.stroke > 0.1
                  ? "0 0.07em 0 rgba(0, 0, 0, 0.9)" // a hard drop under the outline, as Shorts captions
                  : "0 3px 14px rgba(0, 0, 0, 0.65)",
            // the outline sits outside the letters (paint-order), dark under light words and light under dark ones
            WebkitTextStroke: look.stroke
              ? // a colour that is not hex ("white") reads as light: a dark edge shows on most backdrops
                `${look.stroke * fontSize}px ${light || !p.color.trim().startsWith("#") ? "#0B0B0C" : "#FFFFFF"}`
              : undefined,
            paintOrder: "stroke fill",
          }}
        >
          {page.lines.map((line, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: fontSize * 0.28,
                // a revealed line keeps its height before its first word, so the lines above don't jump
                minHeight: look.reveal
                  ? fontSize * (nastaliq ? 1.9 : 1.15)
                  : undefined,
              }}
            >
              {line.map((w, j) => {
                const on = w === lit;
                const marked = hit(w.text);
                const pop = prog(frame, w.start, 4, EASE.out);
                return (
                  <span
                    key={j}
                    style={{
                      color:
                        marked && p.emphasisColor
                          ? p.emphasisColor
                          : on
                            ? p.highlight
                            : p.color,
                      // revealed words join the line as spoken, so what shows stays centred
                      display:
                        look.reveal && frame < w.start
                          ? "none"
                          : "inline-block",
                      scale: look.reveal
                        ? `${0.85 + 0.15 * pop}`
                        : on
                          ? `${1 + 0.06 * (1 - prog(frame, w.start, 6, EASE.out))}`
                          : "1",
                      textDecorationLine:
                        marked && !p.emphasisColor ? "underline" : undefined,
                      textDecorationThickness: "0.09em",
                      textUnderlineOffset: "0.16em",
                    }}
                  >
                    {shown(w.text)}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
