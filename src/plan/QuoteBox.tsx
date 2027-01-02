import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { EASE, prog } from "../kit/motion";
import { emphasized, isRtl, scriptFonts } from "./karaoke";

export type QuoteParams = {
  text: string;
  source: string; // who or what is quoted; plan check requires it when quoteOf is "person" or "text"
  quoteOf: string; // "" (a reminder or note) | person | text
  font: string; // mono | serif
  size: number; // px when the frame's short side is 1080 px
  y: number; // centre of the box as a share of frame height
  color: string;
  fill: string;
  emphasis: unknown[];
  emphasisColor: string; // "" = underline the emphasis words
};

const FONTS: Record<string, string> = {
  mono: "JetBrains Mono",
  serif: "Fraunces",
};

// Nastaliq's slanted words need taller lines
const leading = (text: string) =>
  scriptFonts(text).includes("Noto Nastaliq Urdu") ? 1.9 : 1.35;

/**
 * A short quote in a dark rounded box above the scene, with its source under it, easing in.
 * shortcut: long text wraps but never shrinks; measure and fit it if plans start quoting paragraphs.
 */
export const QuoteBox: React.FC<{ p: QuoteParams }> = ({ p }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (!p.text.trim()) return null;
  const fontFamily = [
    ...scriptFonts(p.text),
    FONTS[p.font.trim().toLowerCase()] ?? FONTS.mono,
    INTER_FONT,
  ]
    .map((f) => `"${f}"`)
    .join(", ");
  const fontSize = (Math.max(8, p.size) * Math.min(width, height)) / 1080;
  const hit = emphasized(p.emphasis);
  const enter = prog(frame, 0, 8, EASE.out);
  return (
    <AbsoluteFill>
      <div
        dir={isRtl(p.text) ? "rtl" : "ltr"}
        style={{
          position: "absolute",
          left: width * 0.1,
          right: width * 0.1,
          top: height * p.y,
          transform: `translateY(calc(-50% + ${(1 - enter) * fontSize * 0.4}px))`,
          opacity: enter,
          padding: `${fontSize * 0.6}px ${fontSize * 0.8}px`,
          borderRadius: fontSize * 0.4,
          backgroundColor: p.fill,
          border: `${Math.max(1, fontSize * 0.04)}px solid rgba(255, 255, 255, 0.22)`,
          boxShadow: "0 12px 40px rgba(0, 0, 0, 0.35)",
          color: p.color,
          fontFamily,
          fontSize,
          lineHeight: leading(p.text),
          textAlign: "center",
        }}
      >
        <div>
          {p.text.split(/(\s+)/).map((w, i) =>
            hit(w) ? (
              <span
                key={i}
                style={
                  p.emphasisColor
                    ? { color: p.emphasisColor }
                    : {
                        textDecorationLine: "underline",
                        textDecorationThickness: "0.08em",
                        textUnderlineOffset: "0.18em",
                      }
                }
              >
                {w}
              </span>
            ) : (
              w
            ),
          )}
        </div>
        {p.source.trim() ? (
          <div
            dir={isRtl(p.source) ? "rtl" : "ltr"} // its own: an English name keeps its dash in front under an Urdu quote
            style={{
              marginTop: fontSize * 0.45,
              lineHeight: leading(p.source),
              fontSize: fontSize * 0.72,
              opacity: 0.7,
              // a name in Urdu, Arabic or Hebrew needs its script font too
              fontFamily: [...scriptFonts(p.source), INTER_FONT]
                .map((f) => `"${f}"`)
                .join(", "),
              fontWeight: 600,
            }}
          >
            {`— ${p.source.trim()}`}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
