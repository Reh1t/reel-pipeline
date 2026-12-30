import React from "react";
import {
  AbsoluteFill,
  type CalculateMetadataFunction,
  Audio,
  Sequence,
  Series,
  staticFile,
  useVideoConfig,
} from "remotion";
import { waitForFonts } from "../fonts";
import { Block } from "./blocks";
import { MusicBed } from "../kit/motion";
import {
  canvasFor,
  musicTrack,
  planFps,
  planTiming,
  voiceCues,
} from "./timing";
import type { Plan, PlanFilmProps } from "./types";
import { resolveWorlds } from "./world/world";

/** Renders plan.json directly: shots back to back (cuts), each shot's layers stacked in order
 * (a legacy layer is opaque: it hides the layers under it). */
export const PlanFilm: React.FC<PlanFilmProps> = (props) => {
  const { width, height, fps } = useVideoConfig();
  // world.cutaway layers state only their changes: made whole here, so each shot draws the full world
  const { plan, problems } = React.useMemo(
    () => resolveWorlds(props.plan),
    [props.plan],
  );
  React.useEffect(() => {
    for (const p of problems) console.warn(`PlanFilm: ${p}`);
  }, [problems]);
  const timing = planTiming(plan);
  const voice = voiceCues(plan);
  const music = musicTrack(plan);
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0B0C" }}>
      <Series>
        {plan.shots.map((shot, i) => {
          const { durationInFrames } = timing.shots[i];
          return (
            <Series.Sequence
              key={`${i}-${shot.id}`}
              name={`Shot ${shot.id}`}
              durationInFrames={durationInFrames}
            >
              {shot.layers.map((layer, j) => (
                <AbsoluteFill key={j}>
                  <Block
                    id={layer.block}
                    params={layer.params ?? {}}
                    asset={layer.asset ?? ""}
                    say={shot.say ?? ""}
                    words={shot.words}
                    durationInFrames={durationInFrames}
                    width={width}
                    height={height}
                    aspect={plan.format.aspect}
                  />
                </AbsoluteFill>
              ))}
            </Series.Sequence>
          );
        })}
      </Series>
      {voice.map((cue) => (
        <Sequence
          key={`voice-${cue.id}-${cue.from}`}
          name={`Voice ${cue.id}`}
          from={cue.from}
          durationInFrames={cue.durationInFrames}
          layout="none"
        >
          <Audio src={staticFile(cue.src)} />
        </Sequence>
      ))}
      {music ? (
        <MusicBed
          src={music}
          voice={voice.map((c) => ({
            frame: c.from,
            src: c.src,
            durationSec: c.durationInFrames / fps,
          }))}
        />
      ) : null}
    </AbsoluteFill>
  );
};

export const calculatePlanMetadata: CalculateMetadataFunction<
  PlanFilmProps
> = async ({ props }) => {
  await waitForFonts();
  return {
    durationInFrames: planTiming(props.plan).durationInFrames,
    fps: planFps(props.plan),
    ...canvasFor(props.plan.format.aspect),
  };
};

/** A small neutral plan (fictional "Acme"), so the composition opens in the studio without a project. */
export const DEFAULT_PLAN: Plan = {
  schemaVersion: 1,
  project: "acme-demo",
  format: { aspect: "9:16", fps: 30 },
  shots: [
    {
      id: "1",
      durSec: 3,
      say: "Fast, simple and safe.",
      layers: [
        { block: "bg.gradient" },
        { block: "type.kinetic", params: { text: "Fast, simple and *safe*." } },
      ],
    },
    {
      id: "2",
      durSec: 3,
      say: "Work from anywhere.",
      layers: [
        { block: "bg.solid", params: { color: "#1C1C1E" } },
        {
          block: "media.image",
          asset: "library/backgrounds/coastal-road.jpg",
        },
        {
          block: "type.kinetic",
          params: {
            text: "Work from anywhere.",
            color: "#FFFFFF",
            shadow: true,
          },
        },
      ],
    },
    {
      id: "3",
      durSec: 3,
      say: "Acme. Work that never waits.",
      layers: [
        {
          block: "legacy.end-card",
          params: {
            screen: {
              name: "Acme",
              tagline: "Work that never waits",
              cta: "Get started",
              tone: "mist",
            },
          },
        },
      ],
    },
  ],
};
