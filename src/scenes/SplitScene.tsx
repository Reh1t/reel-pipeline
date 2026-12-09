import { Audio } from "@remotion/media";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { SplitSceneData, SplitSideContent } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";

const SplitPanel: React.FC<{
  readonly content: SplitSideContent;
  readonly variant: "before" | "after";
  readonly accent: string;
}> = ({ content, variant, accent }) => {
  const isBefore = variant === "before";
  const headlineFit = useMemo(
    () =>
      fitWrappedText({
        text: content.headline,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 220,
        maxHeight: 190,
        maxFontSize: 54,
        minFontSize: 28,
        lineHeightRatio: 1.08,
        letterSpacing: "-0.025em",
      }),
    [content.headline],
  );

  const bg = isBefore
    ? "linear-gradient(155deg, #E2E8F0 0%, #CBD5E1 100%)"
    : `linear-gradient(145deg, #090D16 0%, #111827 55%, ${hexToRgba(accent, 0.28)} 100%)`;
  const textColor = isBefore ? "#334155" : "#F8FAFC";
  const subColor = isBefore ? "#64748B" : "#CBD5E1";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: bg,
        padding: "46px 42px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "flex-start",
        gap: 20,
        fontFamily: INTER_FONT,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {!isBefore ? (
        <div
          style={{
            position: "absolute",
            right: -60,
            top: -40,
            width: 340,
            height: 340,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${hexToRgba(accent, 0.42)} 0%, transparent 70%)`,
            filter: "blur(24px)",
            pointerEvents: "none",
          }}
        />
      ) : null}

      {content.badge ? (
        <div
          style={{
            padding: "8px 16px",
            borderRadius: 999,
            backgroundColor: isBefore
              ? "rgba(15,23,42,0.08)"
              : hexToRgba(accent, 0.2),
            border: isBefore
              ? "1px solid rgba(15,23,42,0.14)"
              : `1px solid ${hexToRgba(accent, 0.55)}`,
            color: isBefore ? "#475569" : accent,
            fontFamily: MONO_FONT,
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          {content.badge}
        </div>
      ) : null}

      <div
        style={{
          fontSize: headlineFit.fontSize,
          lineHeight: `${headlineFit.lineHeight}px`,
          fontWeight: 800,
          letterSpacing: "-0.025em",
          color: textColor,
          maxWidth: "100%",
          overflowWrap: "anywhere",
          textDecoration: isBefore ? "none" : "none",
        }}
      >
        {content.headline}
      </div>

      {content.sub ? (
        <div
          style={{
            fontSize: 28,
            lineHeight: 1.35,
            fontWeight: 500,
            color: subColor,
            maxWidth: "95%",
          }}
        >
          {content.sub}
        </div>
      ) : null}

      {content.lines && content.lines.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            width: "100%",
          }}
        >
          {content.lines.slice(0, 4).map((line, idx) => (
            <div
              key={idx}
              style={{
                padding: "10px 16px",
                borderRadius: 12,
                backgroundColor: isBefore
                  ? "rgba(255,255,255,0.55)"
                  : "rgba(255,255,255,0.06)",
                border: isBefore
                  ? "1px solid rgba(15,23,42,0.08)"
                  : "1px solid rgba(255,255,255,0.12)",
                fontFamily: MONO_FONT,
                fontSize: 21,
                fontWeight: 600,
                color: textColor,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      ) : null}

      {content.chip ? (
        <div
          style={{
            marginTop: 4,
            padding: "12px 24px",
            borderRadius: 14,
            backgroundColor: isBefore ? "#94A3B8" : accent,
            color: isBefore ? "#FFFFFF" : "#090D16",
            fontSize: 22,
            fontWeight: 800,
          }}
        >
          {content.chip}
        </div>
      ) : null}
    </div>
  );
};

export const SplitScene: React.FC<{
  readonly scene: SplitSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  // Sweep smoothly from before-heavy (16%) -> full reveal (84%) -> crisp resting split (68%)
  const t1 = Math.max(10, Math.round(durationInFrames * 0.14));
  const t2 = Math.max(t1 + 16, Math.round(durationInFrames * 0.62));
  const t3 = Math.max(t2 + 10, durationInFrames - 6);

  const splitPct = interpolate(frame, [0, t1, t2, t3], [22, 16, 86, 72], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const beforeLabel = (scene.beforeLabel ?? "BEFORE").trim();
  const afterLabel = (scene.afterLabel ?? "AFTER").trim();
  const cardHeight = Math.round(STAGE_HEIGHT * 0.78);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        overflow: "hidden",
        fontFamily: INTER_FONT,
      }}
    >
      {sfxEnabled ? (
        <Sequence from={t1} durationInFrames={8} layout="none">
          <Audio src={staticFile("library/sfx/whoosh.wav")} volume={0.16} />
        </Sequence>
      ) : null}

      {scene.title ? (
        <div
          style={{
            fontFamily: MONO_FONT,
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: palette.accent,
          }}
        >
          {scene.title}
        </div>
      ) : null}

      <div
        style={{
          position: "relative",
          width: "92%",
          height: cardHeight,
          borderRadius: 28,
          border: `1.5px solid ${hexToRgba(palette.accent, 0.45)}`,
          boxShadow: "0 26px 70px rgba(0, 0, 0, 0.44)",
          overflow: "hidden",
        }}
      >
        {/* Base BEFORE layer */}
        <div style={{ position: "absolute", inset: 0 }}>
          <SplitPanel
            content={scene.before}
            variant="before"
            accent={palette.accent}
          />
        </div>

        {/* Clipped AFTER layer wiping smoothly across */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            clipPath: `inset(0 ${(100 - splitPct).toFixed(2)}% 0 0)`,
          }}
        >
          <SplitPanel
            content={scene.after}
            variant="after"
            accent={palette.accent}
          />
        </div>

        {/* Corner AFTER / BEFORE tags */}
        <div
          style={{
            position: "absolute",
            left: 20,
            bottom: 20,
            padding: "6px 14px",
            borderRadius: 10,
            backgroundColor: palette.accent,
            color: "#090D16",
            fontFamily: MONO_FONT,
            fontSize: 16,
            fontWeight: 800,
            letterSpacing: "0.06em",
            boxShadow: "0 6px 16px rgba(0,0,0,0.3)",
          }}
        >
          {afterLabel}
        </div>
        <div
          style={{
            position: "absolute",
            right: 20,
            bottom: 20,
            padding: "6px 14px",
            borderRadius: 10,
            backgroundColor: "rgba(15, 23, 42, 0.78)",
            color: "#FFFFFF",
            fontFamily: MONO_FONT,
            fontSize: 16,
            fontWeight: 800,
            letterSpacing: "0.06em",
          }}
        >
          {beforeLabel}
        </div>

        {/* Vertical wipe handle */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${splitPct}%`,
            width: 4,
            marginLeft: -2,
            backgroundColor: "#FFFFFF",
            boxShadow: `0 0 18px rgba(0,0,0,0.5), 0 0 14px ${palette.accent}`,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: 52,
              height: 52,
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              color: "#090D16",
              border: `3px solid ${palette.accent}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: MONO_FONT,
              fontSize: 18,
              fontWeight: 900,
              boxShadow: "0 10px 26px rgba(0,0,0,0.4)",
            }}
          >
            {"<>"}
          </div>
        </div>
      </div>
    </div>
  );
};
