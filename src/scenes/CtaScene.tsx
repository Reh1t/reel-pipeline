import { Audio } from "@remotion/media";
import { evolvePath } from "@remotion/paths";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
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
import type { BrandingConfig, CtaSceneData } from "../types";
import {
  fitSingleLineFontSize,
  fitWrappedText,
} from "../kit/utils/fitTextBlock";
import { CursorPointer, StampBadge } from "../kit/components/MotionEffects";
import { RichText, stripRichMarkers } from "../kit/components/RichText";

export const CtaScene: React.FC<{
  readonly scene: CtaSceneData;
  readonly branding: BrandingConfig;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, branding, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const handle = (scene.handle ?? branding.handle ?? "@yourhandle").trim();
  const line = (scene.line ?? scene.text ?? scene.tagline ?? scene.say).trim();
  const sub = (scene.sub ?? scene.subtext)?.trim();
  const badge = scene.badge?.trim();
  const buttonText = (scene.buttonText ?? "+ Follow").trim();
  const clickedText = (scene.clickedText ?? "✓ Following").trim();
  const stamp = scene.stamp?.trim();
  const style = scene.style ?? "default";

  const handleFontSize = useMemo(
    () =>
      fitSingleLineFontSize({
        text: handle,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 120,
        maxFontSize: 72,
        minFontSize: 32,
        letterSpacing: "-0.02em",
      }),
    [handle],
  );

  const lineFitted = useMemo(
    () =>
      fitWrappedText({
        text: stripRichMarkers(line),
        fontFamily: INTER_FONT,
        fontWeight: "600",
        maxWidth: CONTENT_WIDTH - 112,
        maxHeight: sub ? 165 : 230,
        maxFontSize: 42,
        minFontSize: 22,
        lineHeightRatio: 1.25,
      }),
    [line, sub],
  );

  const subFitted = useMemo(
    () =>
      sub
        ? fitWrappedText({
            text: stripRichMarkers(sub),
            fontFamily: INTER_FONT,
            fontWeight: "500",
            maxWidth: CONTENT_WIDTH - 112,
            maxHeight: 96,
            maxFontSize: 28,
            minFontSize: 18,
            lineHeightRatio: 1.3,
          })
        : null,
    [sub],
  );

  const s = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 165 },
  });
  const opacity = interpolate(frame, [0, 6], [0.2, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const clickFrame = Math.min(
    34,
    Math.max(14, Math.round(durationInFrames * 0.36)),
  );
  const isClicked = frame >= clickFrame;
  const btnScale = isClicked
    ? 1 + Math.sin(Math.min(1, (frame - clickFrame) / 8) * Math.PI) * 0.08
    : 1;
  const btnGlowAlpha = isClicked
    ? 0.35 + 0.14 * Math.sin(((frame - clickFrame) / fps) * 4.5)
    : 0.35;
  const stampDelayFrames =
    typeof scene.stampAtProgress === "number" &&
    Number.isFinite(scene.stampAtProgress)
      ? Math.min(
          Math.max(12, durationInFrames - 8),
          Math.max(12, Math.round(durationInFrames * scene.stampAtProgress)),
        )
      : clickFrame + 4;

  const cursorX = interpolate(frame, [8, clickFrame - 2], [780, 480], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const targetCursorY = stamp ? STAGE_HEIGHT * 0.61 : STAGE_HEIGHT * 0.7;
  const cursorY = interpolate(
    frame,
    [8, clickFrame - 2],
    [STAGE_HEIGHT - 90, targetCursorY],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    },
  );

  if (style === "dm-funnel") {
    const commentAuthor = scene.comment?.author ?? "dev_builder";
    const commentText = scene.comment?.text ?? "REPO 🙌";
    const commentTime = scene.comment?.time ?? "1m";
    const dmSender = scene.dm?.sender ?? handle;
    const dmMessage = scene.dm?.message ?? "Here's your link 👇";
    const linkTitle = scene.dm?.linkTitle ?? "reel-pipeline (MIT)";
    const linkSub = scene.dm?.linkSubtitle ?? "github.com/Reh1t/reel-pipeline";

    const arrowStart = 12;
    const arrowProgress = interpolate(
      frame,
      [arrowStart, arrowStart + 14],
      [0, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      },
    );
    const dmReplyStart = 20;
    const dmSpring = spring({
      frame: Math.max(0, frame - dmReplyStart),
      fps,
      config: { damping: 14, stiffness: 180 },
    });
    const linkStart = 30;
    const linkSpring = spring({
      frame: Math.max(0, frame - linkStart),
      fps,
      config: { damping: 14, stiffness: 170 },
    });

    const arrowSvgPath = "M 6 34 Q 38 8 68 28";
    const arrowEvolved = evolvePath(arrowProgress, arrowSvgPath);

    return (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          fontFamily: INTER_FONT,
          overflow: "hidden",
        }}
      >
        {sfxEnabled ? (
          <>
            <Sequence from={dmReplyStart} durationInFrames={8} layout="none">
              <Audio src={staticFile("library/sfx/pop.wav")} volume={0.2} />
            </Sequence>
            <Sequence from={linkStart} durationInFrames={14} layout="none">
              <Audio src={staticFile("library/sfx/chime.wav")} volume={0.18} />
            </Sequence>
          </>
        ) : null}

        {badge ? (
          <div
            style={{
              padding: "8px 20px",
              borderRadius: 999,
              backgroundColor: hexToRgba(palette.accent, 0.16),
              border: `1.5px solid ${hexToRgba(palette.accent, 0.45)}`,
              color: palette.accent,
              fontFamily: MONO_FONT,
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {badge}
          </div>
        ) : null}

        <div
          style={{
            width: "90%",
            maxWidth: 820,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            boxSizing: "border-box",
          }}
        >
          {/* Left incoming comment bubble */}
          <div
            style={{
              flex: "0.84 1 0",
              minWidth: 0,
              boxSizing: "border-box",
              borderRadius: 22,
              backgroundColor: "#FFFFFF",
              color: "#0F172A",
              padding: "16px 18px",
              boxShadow: "0 20px 54px rgba(0,0,0,0.38)",
              display: "flex",
              alignItems: "center",
              gap: 12,
              scale: `${0.92 + s * 0.08}`,
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${palette.accent}, #EC4899)`,
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: 18,
                flexShrink: 0,
              }}
            >
              {(commentAuthor[0] || "D").toUpperCase()}
            </div>
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: "#64748B" }}>
                @{commentAuthor} · {commentTime}
              </div>
              <div style={{ fontSize: 23, fontWeight: 900, color: "#0F172A" }}>
                {commentText}
              </div>
            </div>
          </div>

          {/* Animated connector */}
          <svg
            width={76}
            height={58}
            viewBox="0 0 76 58"
            style={{ flexShrink: 0 }}
          >
            <path
              d={arrowSvgPath}
              fill="none"
              stroke={palette.accent}
              strokeWidth={4}
              strokeLinecap="round"
              strokeDasharray={arrowEvolved.strokeDasharray}
              strokeDashoffset={arrowEvolved.strokeDashoffset}
            />
            {arrowProgress > 0.85 ? (
              <polygon
                points="60,18 72,29 56,33"
                fill={palette.accent}
                opacity={(arrowProgress - 0.85) / 0.15}
              />
            ) : null}
          </svg>

          {/* Right DM auto-reply card */}
          <div
            style={{
              flex: "1.16 1 0",
              minWidth: 0,
              boxSizing: "border-box",
              borderRadius: 24,
              backgroundColor: "#FFFFFF",
              color: "#0F172A",
              padding: "16px 18px",
              boxShadow: "0 24px 60px rgba(0,0,0,0.42)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                borderBottom: "1px solid #E2E8F0",
                paddingBottom: 10,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  backgroundColor: "#0F172A",
                  color: palette.accent,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: 15,
                }}
              >
                {(branding.name?.[0] || "R").toUpperCase()}
              </div>
              <span style={{ fontSize: 17, fontWeight: 700, color: "#0F172A" }}>
                {dmSender}
              </span>
            </div>

            {frame >= dmReplyStart ? (
              <div
                style={{
                  alignSelf: "flex-end",
                  padding: "10px 16px",
                  borderRadius: "18px 18px 4px 18px",
                  backgroundColor: "#2563EB",
                  color: "#FFFFFF",
                  fontSize: 20,
                  fontWeight: 700,
                  scale: `${0.85 + dmSpring * 0.15}`,
                }}
              >
                {dmMessage}
              </div>
            ) : null}

            {frame >= linkStart ? (
              <div
                style={{
                  borderRadius: 16,
                  padding: "16px 18px",
                  background: `linear-gradient(135deg, ${palette.accent} 0%, #6366F1 100%)`,
                  color: "#FFFFFF",
                  scale: `${0.88 + linkSpring * 0.12}`,
                  boxShadow: "0 10px 24px rgba(37, 99, 235, 0.28)",
                }}
              >
                <div style={{ fontSize: 21, fontWeight: 800 }}>{linkTitle}</div>
                <div
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 14,
                    opacity: 0.92,
                    marginTop: 4,
                  }}
                >
                  {linkSub}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div
          style={{
            fontSize: lineFitted.fontSize,
            lineHeight: `${lineFitted.lineHeight}px`,
            fontWeight: 800,
            color: palette.textPrimary,
            textAlign: "center",
          }}
        >
          <RichText text={line} accentColor={palette.accent} />
        </div>

        {sub ? (
          <div style={{ fontSize: 26, fontWeight: 600, color: palette.accent }}>
            {sub}
          </div>
        ) : null}
      </div>
    );
  }

  if (style === "liquid-glass") {
    const t = frame / fps;
    return (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          fontFamily: INTER_FONT,
        }}
      >
        {sfxEnabled ? (
          <>
            <Sequence from={clickFrame} durationInFrames={8} layout="none">
              <Audio src={staticFile("library/sfx/click.wav")} volume={0.22} />
            </Sequence>
            <Sequence from={clickFrame + 2} durationInFrames={14} layout="none">
              <Audio src={staticFile("library/sfx/chime.wav")} volume={0.18} />
            </Sequence>
          </>
        ) : null}

        <div
          style={{
            position: "relative",
            width: "92%",
            height: Math.round(STAGE_HEIGHT * 0.72),
            borderRadius: 34,
            background:
              "linear-gradient(135deg, #1E1B4B 0%, #312E81 45%, #7C2D12 100%)",
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: "0 28px 72px rgba(0, 0, 0, 0.48)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 26,
            padding: "40px 36px",
            boxSizing: "border-box",
            overflow: "hidden",
          }}
        >
          {/* Ambient liquid gradient blobs */}
          <div
            style={{
              position: "absolute",
              left: 60 + Math.sin(t * 2.2) * 45,
              top: 40 + Math.cos(t * 1.8) * 30,
              width: 340,
              height: 340,
              borderRadius: "50%",
              backgroundColor: palette.accent,
              opacity: 0.58,
              filter: "blur(68px)",
            }}
          />
          <div
            style={{
              position: "absolute",
              right: 50 + Math.cos(t * 2.0) * 40,
              bottom: 30 + Math.sin(t * 1.7) * 28,
              width: 360,
              height: 360,
              borderRadius: "50%",
              backgroundColor: "#38BDF8",
              opacity: 0.52,
              filter: "blur(72px)",
            }}
          />

          <div
            style={{
              position: "relative",
              zIndex: 2,
              fontSize: 32,
              fontWeight: 700,
              color: "rgba(255,255,255,0.92)",
              letterSpacing: "-0.01em",
            }}
          >
            {handle}
          </div>

          <div
            style={{
              position: "relative",
              zIndex: 2,
              padding: "28px 68px",
              borderRadius: 999,
              background: isClicked
                ? "#FFFFFF"
                : "linear-gradient(135deg, rgba(255,255,255,0.34), rgba(255,255,255,0.14))",
              border: "2px solid rgba(255,255,255,0.72)",
              boxShadow:
                "0 24px 60px rgba(0,0,0,0.35), inset 0 2px 6px rgba(255,255,255,0.75)",
              backdropFilter: "blur(24px)",
              color: isClicked ? "#0F172A" : "#FFFFFF",
              fontSize: 48,
              fontWeight: 900,
              letterSpacing: "-0.02em",
              scale: `${btnScale}`,
            }}
          >
            {isClicked ? clickedText : buttonText}
          </div>

          <div
            style={{
              position: "relative",
              zIndex: 2,
              fontSize: 30,
              fontWeight: 700,
              color: "#FFFFFF",
              textAlign: "center",
              maxWidth: "90%",
            }}
          >
            <RichText text={line} accentColor="#FDE047" />
          </div>

          {sub ? (
            <div
              style={{
                position: "relative",
                zIndex: 2,
                fontSize: 22,
                fontWeight: 600,
                color: "rgba(255,255,255,0.8)",
              }}
            >
              {sub}
            </div>
          ) : null}
        </div>

        <CursorPointer
          x={cursorX}
          y={cursorY}
          clicking={frame >= clickFrame && frame <= clickFrame + 10}
          clickProgress={(frame - clickFrame) / 10}
          accent={palette.accent}
          opacity={interpolate(frame, [6, 10], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <>
          <Sequence from={clickFrame} durationInFrames={8} layout="none">
            <Audio src={staticFile("library/sfx/click.wav")} volume={0.22} />
          </Sequence>
          <Sequence from={clickFrame + 2} durationInFrames={14} layout="none">
            <Audio src={staticFile("library/sfx/chime.wav")} volume={0.18} />
          </Sequence>
        </>
      ) : null}

      <div
        style={{
          opacity,
          scale: `${0.92 + s * 0.08}`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 32,
          padding: "46px 38px",
          borderRadius: 32,
          backgroundColor: palette.card,
          border: `2px solid ${hexToRgba(palette.accent, 0.45)}`,
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.42), 0 0 80px ${hexToRgba(palette.accent, 0.12)}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          boxSizing: "border-box",
          fontFamily: INTER_FONT,
          overflow: "hidden",
        }}
      >
        {badge ? (
          <div
            style={{
              padding: "8px 22px",
              borderRadius: 999,
              backgroundColor: hexToRgba(palette.accent, 0.15),
              border: `1px solid ${hexToRgba(palette.accent, 0.45)}`,
              color: palette.accent,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {badge}
          </div>
        ) : null}

        {/* Big handle pill */}
        <div
          style={{
            padding: "16px 34px",
            borderRadius: 22,
            backgroundColor: hexToRgba(palette.accent, 0.14),
            border: `2px solid ${palette.accent}`,
            color: palette.textPrimary,
            fontSize: handleFontSize,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
          }}
        >
          {handle}
        </div>

        {/* One-line CTA */}
        <div
          style={{
            fontSize: lineFitted.fontSize,
            lineHeight: `${lineFitted.lineHeight}px`,
            fontWeight: 600,
            color: palette.textSecondary,
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          <RichText text={line} accentColor={palette.accent} />
        </div>

        {sub && subFitted ? (
          <div
            style={{
              fontSize: subFitted.fontSize,
              lineHeight: `${subFitted.lineHeight}px`,
              fontWeight: 500,
              color: palette.textMuted,
              textAlign: "center",
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {sub}
          </div>
        ) : null}

        {/* Interactive Follow CTA button */}
        <div
          style={{
            marginTop: 4,
            padding: "16px 40px",
            borderRadius: 999,
            backgroundColor: isClicked ? "#22C55E" : palette.accent,
            color: isClicked ? "#052E16" : palette.onAccent,
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: "-0.01em",
            boxShadow: `0 14px 36px ${hexToRgba(
              isClicked ? "#22C55E" : palette.accent,
              btnGlowAlpha,
            )}`,
            scale: `${btnScale}`,
          }}
        >
          {isClicked ? clickedText : buttonText}
        </div>

        {stamp ? (
          <StampBadge
            text={stamp}
            color="#EF4444"
            delayFrames={stampDelayFrames}
          />
        ) : null}
      </div>

      <CursorPointer
        x={cursorX}
        y={cursorY}
        clicking={frame >= clickFrame && frame <= clickFrame + 10}
        clickProgress={(frame - clickFrame) / 10}
        accent={palette.accent}
        opacity={interpolate(frame, [6, 10], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </div>
  );
};
