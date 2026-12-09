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
import type { TerminalSceneData } from "../types";
import { fitMonospaceLinesFontSize } from "../kit/utils/fitTextBlock";

function normalizeOutput(output: TerminalSceneData["output"]): string[] {
  if (!output) return [];
  if (Array.isArray(output)) {
    return output.flatMap((item) => String(item).split("\n"));
  }
  return String(output).split("\n");
}

export const TerminalScene: React.FC<{
  readonly scene: TerminalSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const { commands, outputLines } = useMemo(() => {
    const explicitOutput = normalizeOutput(scene.output);
    if (scene.commands && scene.commands.length > 0) {
      return { commands: scene.commands, outputLines: explicitOutput };
    }
    if (scene.command) {
      return { commands: [scene.command], outputLines: explicitOutput };
    }
    if (scene.lines && scene.lines.length > 0) {
      const hasPromptPrefix = scene.lines.some((l) =>
        l.trimStart().startsWith("$ "),
      );
      if (hasPromptPrefix && explicitOutput.length === 0) {
        const cmds: string[] = [];
        const outs: string[] = [];
        for (const line of scene.lines) {
          const trimmedStart = line.trimStart();
          if (trimmedStart.startsWith("$ ")) {
            cmds.push(trimmedStart.slice(2));
          } else {
            outs.push(line);
          }
        }
        return {
          commands: cmds.length > 0 ? cmds : ["echo 'ready'"],
          outputLines: outs,
        };
      }
      return { commands: scene.lines, outputLines: explicitOutput };
    }
    return { commands: ["echo 'ready'"], outputLines: explicitOutput };
  }, [scene.commands, scene.command, scene.lines, scene.output]);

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

  const speechFrames = Math.max(24, durationInFrames - Math.round(0.3 * fps));
  const hasOutput = outputLines.length > 0;
  const typingEndFrame = hasOutput
    ? Math.max(16, Math.min(Math.round(speechFrames * 0.45), 52))
    : Math.max(18, Math.min(Math.round(speechFrames * 0.68), 72));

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
  const cursorVisible = Math.floor(frame / 7) % 2 === 0;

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

  const cardOpacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cardTranslateY = interpolate(frame, [0, 10], [28, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  // Periodic soft mechanical keystrokes during typing + pop when output starts
  const keyTickFrames = useMemo(() => {
    const ticks: number[] = [];
    for (let f = 4; f < typingEndFrame; f += 5) {
      ticks.push(f);
    }
    return ticks;
  }, [typingEndFrame]);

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

  // Always render terminal card in crisp dark terminal colors for authentic look
  const termBg = palette.isLight ? "#0F172A" : palette.card;
  const termHeader = palette.isLight ? "#1E293B" : palette.cardElevated;
  const termText = "#F8FAFC";
  const termOutputText = "#CBD5E1";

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
      {sfxEnabled
        ? keyTickFrames.map((f) => (
            <Sequence
              key={`key-${f}`}
              from={f}
              durationInFrames={4}
              layout="none"
            >
              <Audio src={staticFile("library/sfx/key.wav")} volume={0.14} />
            </Sequence>
          ))
        : null}
      {sfxEnabled && hasOutput ? (
        <Sequence from={outputStartFrame} durationInFrames={8} layout="none">
          <Audio src={staticFile("library/sfx/pop.wav")} volume={0.18} />
        </Sequence>
      ) : null}

      <div
        style={{
          opacity: cardOpacity,
          translate: `0px ${cardTranslateY}px`,
          width: "92%",
          maxHeight: STAGE_HEIGHT - 24,
          backgroundColor: termBg,
          border: `1.5px solid ${hexToRgba(palette.accent, 0.4)}`,
          borderRadius: 24,
          boxShadow: `0 24px 60px rgba(0, 0, 0, 0.48), 0 0 40px ${hexToRgba(palette.accent, 0.1)}`,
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
            backgroundColor: termHeader,
            borderBottom: "1px solid rgba(255,255,255,0.1)",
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
              color: "#94A3B8",
              maxWidth: 460,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {scene.title ?? "terminal"}
          </div>
          {scene.pasteBadge ? (
            <div
              style={{
                padding: "4px 10px",
                borderRadius: 8,
                backgroundColor: hexToRgba(palette.accent, 0.2),
                color: palette.accent,
                fontFamily: MONO_FONT,
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {scene.pasteBadge}
            </div>
          ) : (
            <div style={{ width: 52 }} />
          )}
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
              (cmd.isActive ||
                (idx === activeCmdIndex && typedCharsBudget === 0));

            return (
              <div
                key={`cmd-${idx}`}
                style={{
                  color: termText,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                <span style={{ color: palette.accent, fontWeight: 700 }}>
                  ${" "}
                </span>
                <span>{cmd.text}</span>
                {showCursorHere ? (
                  <span
                    style={{
                      display: "inline-block",
                      width: Math.max(10, Math.round(fitted.fontSize * 0.55)),
                      height: Math.round(fitted.fontSize * 1.05),
                      backgroundColor: cursorVisible
                        ? palette.accent
                        : "transparent",
                      verticalAlign: "text-bottom",
                      marginLeft: 3,
                      borderRadius: 2,
                    }}
                  />
                ) : null}
              </div>
            );
          })}

          {outputLines.slice(0, visibleOutputCount).map((line, idx) => {
            const hasCheck = line.includes("✔") || line.includes("✓");
            const pctMatch = line.match(/(\d{1,3})%/);
            const targetPct = pctMatch
              ? Math.min(100, Math.max(0, Number.parseInt(pctMatch[1], 10)))
              : null;
            const lineRevealFrame =
              outputStartFrame +
              Math.round((idx / Math.max(1, outputLines.length)) * outputSpan);
            const pctProgress =
              targetPct !== null
                ? interpolate(
                    frame,
                    [lineRevealFrame, lineRevealFrame + 16],
                    [0, 1],
                    {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                      easing: Easing.out(Easing.cubic),
                    },
                  )
                : 1;
            const animatedPct =
              targetPct !== null ? Math.round(targetPct * pctProgress) : null;
            const renderedLine =
              pctMatch && animatedPct !== null
                ? line.replace(/\d{1,3}%/, `${animatedPct}%`)
                : line;

            return (
              <div
                key={`out-${idx}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  color: hasCheck ? "#86EFAC" : termOutputText,
                }}
              >
                <span
                  style={{
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  {renderedLine || " "}
                </span>
                {animatedPct !== null ? (
                  <div
                    style={{
                      width: 110,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: "rgba(255,255,255,0.12)",
                      overflow: "hidden",
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: `${animatedPct}%`,
                        height: "100%",
                        borderRadius: 999,
                        backgroundColor:
                          animatedPct >= 100 ? "#22C55E" : palette.accent,
                      }}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}

          {typingFinished ? (
            <div style={{ color: termText, marginTop: 4 }}>
              <span style={{ color: palette.accent, fontWeight: 700 }}>$ </span>
              <span
                style={{
                  display: "inline-block",
                  width: Math.max(10, Math.round(fitted.fontSize * 0.55)),
                  height: Math.round(fitted.fontSize * 1.05),
                  backgroundColor: cursorVisible
                    ? palette.accent
                    : "transparent",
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
