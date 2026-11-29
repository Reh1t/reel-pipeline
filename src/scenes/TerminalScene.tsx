import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { TerminalSceneData } from "../types";
import { fitMonospaceLinesFontSize } from "../utils/fitTextBlock";

function normalizeOutput(output: TerminalSceneData["output"]): string[] {
  if (!output) return [];
  if (Array.isArray(output)) {
    return output.flatMap((item) => String(item).split("\n"));
  }
  return String(output).split("\n");
}

export const TerminalScene: React.FC<{
  readonly scene: TerminalSceneData;
  readonly accent: string;
}> = ({ scene, accent }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const commands = useMemo(() => {
    if (scene.commands && scene.commands.length > 0) return scene.commands;
    if (scene.lines && scene.lines.length > 0) return scene.lines;
    if (scene.command) return [scene.command];
    return ["echo 'ready'"];
  }, [scene.commands, scene.lines, scene.command]);

  const outputLines = useMemo(
    () => normalizeOutput(scene.output),
    [scene.output],
  );

  const prefixedCommands = useMemo(
    () => commands.map((cmd) => `$ ${cmd}`),
    [commands],
  );

  const allLines = useMemo(
    () => [...prefixedCommands, ...outputLines, "$ "],
    [prefixedCommands, outputLines],
  );

  const cardInnerWidth = CONTENT_WIDTH - 72;
  const cardBodyMaxHeight = STAGE_HEIGHT - 164;

  const fitted = useMemo(
    () =>
      fitMonospaceLinesFontSize({
        lines: allLines,
        fontFamily: MONO_FONT,
        fontWeight: "500",
        maxWidth: cardInnerWidth,
        maxHeight: cardBodyMaxHeight,
        maxFontSize: 30,
        minFontSize: 14,
        lineHeightRatio: 1.45,
        rowPaddingY: 10,
      }),
    [allLines, cardInnerWidth, cardBodyMaxHeight],
  );

  // Typing budget: finish typing commands by ~50% of active audio (min 18 frames, max 60 frames)
  const speechFrames = Math.max(24, durationInFrames - Math.round(0.3 * fps));
  const hasOutput = outputLines.length > 0;
  const typingEndFrame = hasOutput
    ? Math.max(18, Math.min(Math.round(speechFrames * 0.52), 65))
    : Math.max(18, Math.min(Math.round(speechFrames * 0.72), 80));

  const totalCommandChars = useMemo(
    () => commands.reduce((acc, c) => acc + c.length, 0),
    [commands],
  );

  const typedCharsBudget = Math.floor(
    interpolate(frame, [4, typingEndFrame], [0, totalCommandChars], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

  const typingFinished = frame >= typingEndFrame;
  const cursorVisible = Math.floor(frame / 8) % 2 === 0;

  const outputStartFrame = typingEndFrame + 3;
  const outputSpan = Math.max(
    8,
    Math.min(outputLines.length * 5, Math.round(speechFrames * 0.35)),
  );
  const visibleOutputCount = typingFinished
    ? Math.floor(
        interpolate(
          frame,
          [outputStartFrame, outputStartFrame + outputSpan],
          [0, outputLines.length],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        ),
      )
    : 0;

  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cardTranslateY = interpolate(frame, [0, 12], [28, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // Compute partially typed command lines
  let remainingChars = typedCharsBudget;
  let activeCmdIndex = commands.length - 1;
  const renderedCommands = commands.map((cmd, idx) => {
    if (remainingChars <= 0 && idx > 0) {
      return { visible: false, text: "", isActive: false };
    }
    const take = Math.min(cmd.length, Math.max(0, remainingChars));
    const isActive = !typingFinished && remainingChars <= cmd.length;
    if (isActive) {
      activeCmdIndex = idx;
    }
    remainingChars -= cmd.length;
    return {
      visible: true,
      text: cmd.slice(0, take),
      isActive,
    };
  });

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          opacity: cardOpacity,
          translate: `0px ${cardTranslateY}px`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 24,
          backgroundColor: "#0B0F18",
          border: `1.5px solid ${hexToRgba(accent, 0.32)}`,
          borderRadius: 24,
          boxShadow: `0 24px 60px rgba(0, 0, 0, 0.55), 0 0 40px ${hexToRgba(accent, 0.08)}`,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Window title bar */}
        <div
          style={{
            height: 60,
            padding: "0 24px",
            backgroundColor: THEME.surfaceElevated,
            borderBottom: `1px solid ${THEME.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: "50%",
                backgroundColor: "#EF4444",
              }}
            />
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: "50%",
                backgroundColor: "#F59E0B",
              }}
            />
            <div
              style={{
                width: 14,
                height: 14,
                borderRadius: "50%",
                backgroundColor: "#22C55E",
              }}
            />
          </div>
          <div
            style={{
              fontFamily: INTER_FONT,
              fontSize: 20,
              fontWeight: 600,
              color: THEME.textSecondary,
              maxWidth: 520,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {scene.title ?? "terminal"}
          </div>
          <div style={{ width: 52 }} />
        </div>

        {/* Terminal body */}
        <div
          style={{
            padding: "28px 32px",
            fontFamily: MONO_FONT,
            fontSize: fitted.fontSize,
            lineHeight: `${fitted.lineHeight}px`,
            fontWeight: 500,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            overflow: "hidden",
          }}
        >
          {renderedCommands.map((cmd, idx) => {
            if (!cmd.visible) return null;
            const showCursorHere =
              !typingFinished &&
              (cmd.isActive || (idx === activeCmdIndex && typedCharsBudget === 0));

            return (
              <div
                key={`cmd-${idx}`}
                style={{
                  color: THEME.textPrimary,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                <span style={{ color: accent, fontWeight: 700 }}>$ </span>
                <span>{cmd.text}</span>
                {showCursorHere ? (
                  <span
                    style={{
                      display: "inline-block",
                      width: Math.max(10, Math.round(fitted.fontSize * 0.55)),
                      height: Math.round(fitted.fontSize * 1.05),
                      backgroundColor: cursorVisible ? accent : "transparent",
                      verticalAlign: "text-bottom",
                      marginLeft: 3,
                      borderRadius: 2,
                    }}
                  />
                ) : null}
              </div>
            );
          })}

          {outputLines.slice(0, visibleOutputCount).map((line, idx) => (
            <div
              key={`out-${idx}`}
              style={{
                color: THEME.textSecondary,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {line || " "}
            </div>
          ))}

          {typingFinished ? (
            <div style={{ color: THEME.textPrimary, marginTop: 4 }}>
              <span style={{ color: accent, fontWeight: 700 }}>$ </span>
              <span
                style={{
                  display: "inline-block",
                  width: Math.max(10, Math.round(fitted.fontSize * 0.55)),
                  height: Math.round(fitted.fontSize * 1.05),
                  backgroundColor: cursorVisible ? accent : "transparent",
                  verticalAlign: "text-bottom",
                  borderRadius: 2,
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
