import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import {
  Backdrop,
  Button,
  Camera,
  Chip,
  Choices,
  Countdown,
  Counter,
  Cursor,
  DotTracker,
  EASE,
  KineticLine,
  LabelBox,
  Object3D,
  Phone,
  Place,
  Ring,
  Surface,
  ThemeProvider,
  TintFlash,
  Toggle,
  TypeField,
  UiCallout,
  bloom,
  pushUp,
  useFormat,
  zoomThrough,
} from "../kit/motion";

/**
 * A neutral sampler of every kit component, to check the kit renders (not a product video).
 *   npx remotion still MotionKitSampler out/kit-sampler.png --frame=40
 */
const Beat: React.FC<{ readonly children: React.ReactNode }> = ({
  children,
}) => (
  <AbsoluteFill
    style={{
      alignItems: "center",
      justifyContent: "center",
      gap: 48,
      flexDirection: "column",
    }}
  >
    {children}
  </AbsoluteFill>
);

const UiBeat: React.FC = () => {
  const { width, height } = useVideoConfig();
  const fmt = useFormat();
  return (
    <>
      <Beat>
        <Surface
          at={0}
          width={760}
          padding={48}
          style={{ display: "flex", flexDirection: "column", gap: fmt.s(32) }}
        >
          <TypeField
            text="Ship the launch video"
            at={8}
            placeholder="What's next?"
          />
          <div style={{ display: "flex", gap: fmt.s(16), flexWrap: "wrap" }}>
            <Chip label="Today" at={4} selectAt={30} />
            <Chip label="Focus" at={7} />
            <Chip label="Team" at={10} />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span style={{ fontSize: fmt.type.body, fontWeight: 600 }}>
              Remind me
            </span>
            <Toggle onAt={44} />
          </div>
          <Button label="Save" doneLabel="Saved ✓" pressAt={60} doneAt={64} />
        </Surface>
      </Beat>
      <Cursor
        path={[
          { frame: 20, x: width * 0.8, y: height * 0.75 },
          { frame: 30, x: width * 0.3, y: height * 0.49, tap: true },
          { frame: 44, x: width * 0.78, y: height * 0.56, tap: true },
          { frame: 60, x: width * 0.42, y: height * 0.63, tap: true },
        ]}
      />
    </>
  );
};

const QuizBeat: React.FC = () => {
  const fmt = useFormat();
  const [yes, no] = ["#1F9D55", "#D64545"];
  return (
    <>
      <Beat>
        <Countdown at={0} from={3} per={20} size={200} />
        <div
          style={{
            position: "relative",
            width: fmt.s(520),
            height: fmt.s(130),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Choices
            at={4}
            answer={0}
            revealAt={62}
            options={[
              { label: "Yes", color: yes },
              { label: "No", color: no },
            ]}
          />
          <UiCallout
            x={0}
            y={0}
            w={fmt.s(520)}
            h={fmt.s(130)}
            at={40}
            color="#FFFFFF"
          />
        </div>
        <LabelBox
          text="Will it land?"
          revealAt={62}
          revealText="Yes!"
          revealColor={yes}
        />
        <DotTracker
          count={5}
          label="ROUND 1/5"
          results={[{ at: 62, state: "hit" }]}
          hitColor={yes}
          missColor={no}
        />
      </Beat>
      <TintFlash at={62} color="#FFFFFF" />
    </>
  );
};

export const MotionKitSampler: React.FC = () => {
  return (
    <ThemeProvider theme={{}}>
      <AbsoluteFill>
        <Backdrop />
        <TransitionSeries>
          <TransitionSeries.Sequence durationInFrames={60}>
            <Beat>
              <KineticLine
                text="Ideas are easy. *Shipping* is hard."
                size="display"
                start={4}
              />
            </Beat>
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={pushUp()}
            timing={linearTiming({ durationInFrames: 16, easing: EASE.inOut })}
          />
          <TransitionSeries.Sequence durationInFrames={90}>
            <UiBeat />
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={bloom(42, 63)}
            timing={linearTiming({ durationInFrames: 18, easing: EASE.inOut })}
          />
          <TransitionSeries.Sequence durationInFrames={90}>
            <Camera
              keys={[
                { frame: 0, x: 0, y: 0, zoom: 1 },
                { frame: 40, x: 0, y: 0, zoom: 1 },
                { frame: 80, x: 0, y: 900, zoom: 1.6 },
              ]}
              drift={3}
            >
              <Place x={0} y={0}>
                <Ring value={0.72} at={4}>
                  <Counter to={72} start={4} suffix="%" size={120} />
                </Ring>
              </Place>
              <Place x={0} y={900}>
                <Phone width={360}>
                  <AbsoluteFill
                    style={{ alignItems: "center", justifyContent: "center" }}
                  >
                    <Toggle onAt={70} />
                  </AbsoluteFill>
                </Phone>
              </Place>
            </Camera>
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={pushUp()}
            timing={linearTiming({ durationInFrames: 16, easing: EASE.inOut })}
          />
          <TransitionSeries.Sequence durationInFrames={75}>
            <Beat>
              <Object3D
                src="library/models/padlock.glb"
                width={820}
                height={820}
                enterAt={2}
                idle={14}
                float={0.03}
                keys={[
                  { frame: 0, ry: -40 },
                  { frame: 50, ry: 10 },
                ]}
                tint={{ body: "#3B5BFD" }}
                parts={{
                  shackle: [
                    { frame: 0, y: 0.4 },
                    { frame: 24, y: 0.4 },
                    { frame: 36, y: 0 },
                  ],
                }}
              />
              <KineticLine
                text="Stays *on your phone.*"
                size="title"
                start={20}
              />
            </Beat>
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={zoomThrough()}
            timing={linearTiming({ durationInFrames: 18, easing: EASE.inOut })}
          />
          <TransitionSeries.Sequence durationInFrames={60}>
            <Beat>
              <Sequence layout="none">
                <KineticLine
                  text="One world. *No slides.*"
                  mode="mask"
                  accent="highlight"
                  size="hero"
                  start={2}
                />
              </Sequence>
            </Beat>
          </TransitionSeries.Sequence>
          <TransitionSeries.Transition
            presentation={pushUp()}
            timing={linearTiming({ durationInFrames: 16, easing: EASE.inOut })}
          />
          <TransitionSeries.Sequence durationInFrames={90}>
            <QuizBeat />
          </TransitionSeries.Sequence>
        </TransitionSeries>
      </AbsoluteFill>
    </ThemeProvider>
  );
};
