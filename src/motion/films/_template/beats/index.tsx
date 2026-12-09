import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import {
  beatWords,
  Button,
  Counter,
  Cursor,
  KineticLine,
  Surface,
  useFormat,
  wordFrame,
  type LaidBeat,
} from "../../../../kit/motion";

/**
 * One component per beat. Each receives its laid-out beat: `beat.voice.words` are the word
 * timings (relative to the line), `beat.voice.frame` is where the line starts inside the beat.
 * Cue visuals on the words with wordFrame(): what the voice names appears as it is said.
 * TODO: replace the placeholder text with the treatment's on-screen text (from the script).
 */
export type BeatProps = { readonly beat: LaidBeat };

/** The beat's word timings, relative to the beat. */
const useWords = (beat: LaidBeat) => beatWords(beat, useVideoConfig().fps);

const Centre: React.FC<{ readonly children: React.ReactNode }> = ({
  children,
}) => (
  <AbsoluteFill
    style={{
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "column",
      gap: 40,
    }}
  >
    {children}
  </AbsoluteFill>
);

export const Hook: React.FC<BeatProps> = ({ beat }) => (
  <Centre>
    <KineticLine
      text="TODO hook line with one *accent* word."
      words={useWords(beat)}
      size="display"
      start={4}
      exitAt={beat.durationInFrames - 8}
    />
  </Centre>
);

export const Action: React.FC<BeatProps> = ({ beat }) => {
  const { fps, width, height } = useVideoConfig();
  const fmt = useFormat();
  const tap = wordFrame(useWords(beat), "TODO-verb", fps, 24);
  return (
    <>
      <Centre>
        <Surface
          at={0}
          width={760}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: fmt.s(28),
            alignItems: "stretch",
          }}
        >
          <span style={{ fontSize: fmt.type.title, fontWeight: 700 }}>
            TODO the thing
          </span>
          <Button
            label="TODO action"
            doneLabel="TODO done ✓"
            pressAt={tap}
            doneAt={tap + 4}
          />
        </Surface>
      </Centre>
      <Cursor
        path={[
          { frame: tap - 14, x: width * 0.78, y: height * 0.72 },
          { frame: tap, x: width * 0.5, y: height * 0.53, tap: true },
        ]}
      />
    </>
  );
};

export const Proof: React.FC<BeatProps> = ({ beat }) => {
  const fmt = useFormat();
  return (
    <Centre>
      <Counter
        to={0 /* TODO a real, sourced number */}
        start={6}
        size={fmt.type.hero * 1.6}
      />
      <KineticLine
        text="TODO what the number means"
        words={useWords(beat)}
        size="title"
        start={14}
      />
    </Centre>
  );
};

export const Close: React.FC<BeatProps> = ({ beat }) => (
  <Centre>
    <KineticLine
      text="TODO *Product*"
      words={useWords(beat)}
      size="hero"
      mode="mask"
      start={4}
    />
    <Button label="TODO call to action" pressAt={beat.durationInFrames - 30} />
  </Centre>
);

export const SCENES: Record<string, React.FC<BeatProps>> = {
  hook: Hook,
  action: Action,
  proof: Proof,
  close: Close,
};
