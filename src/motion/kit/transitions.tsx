import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import type {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { clamp } from "./time";

/**
 * Scene-to-scene transitions for <TransitionSeries>, beyond the built-in fade / slide / wipe / iris.
 * Rule: a transition must *mean* something (the next idea grows out of this one). If it means
 * nothing, use the camera instead of a transition, or a hard cut on the beat.
 *
 *   <TransitionSeries.Transition presentation={zoomThrough()} timing={linearTiming({ durationInFrames: 18, easing: EASE.inOut })} />
 */

type Empty = Record<string, never>;

/** Push through the current scene into the next (zoom + blur): "going deeper". */
const ZoomThrough: React.FC<
  TransitionPresentationComponentProps<{ amount: number }>
> = ({
  children,
  presentationDirection,
  presentationProgress: p,
  passedProps,
}) => {
  const a = passedProps.amount;
  const style: React.CSSProperties =
    presentationDirection === "exiting"
      ? {
          transform: `scale(${1 + p * a})`,
          opacity: interpolate(p, [0.4, 1], [1, 0], clamp),
          filter: `blur(${p * 18}px)`,
        }
      : {
          transform: `scale(${1 - (1 - p) * 0.25})`,
          opacity: interpolate(p, [0, 0.5], [0, 1], clamp),
          filter: `blur(${(1 - p) * 14}px)`,
        };
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};
export const zoomThrough = (
  amount = 1.4,
): TransitionPresentation<{ amount: number }> => ({
  component: ZoomThrough,
  props: { amount },
});

/** Cross-dissolve through blur: soft, for mood or time passing. */
const BlurDissolve: React.FC<TransitionPresentationComponentProps<Empty>> = ({
  children,
  presentationDirection,
  presentationProgress: p,
}) => {
  const style: React.CSSProperties =
    presentationDirection === "exiting"
      ? { opacity: 1 - p, filter: `blur(${p * 24}px)` }
      : { opacity: p, filter: `blur(${(1 - p) * 24}px)` };
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};
export const blurDissolve = (): TransitionPresentation<Empty> => ({
  component: BlurDissolve,
  props: {},
});

/** The next scene is pushed up from below while this one leaves upward, with a parallax lag: "next". */
const PushUp: React.FC<TransitionPresentationComponentProps<Empty>> = ({
  children,
  presentationDirection,
  presentationProgress: p,
}) => {
  const style: React.CSSProperties =
    presentationDirection === "exiting"
      ? {
          transform: `translateY(${-p * 35}%) scale(${1 - p * 0.06})`,
          opacity: 1 - p * 0.6,
        }
      : { transform: `translateY(${(1 - p) * 100}%)` };
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};
export const pushUp = (): TransitionPresentation<Empty> => ({
  component: PushUp,
  props: {},
});

/** The next scene grows out of a point (an element of this scene: a button, a dot) as a circle. */
const Bloom: React.FC<
  TransitionPresentationComponentProps<{ x: number; y: number }>
> = ({
  children,
  presentationDirection,
  presentationProgress: p,
  passedProps,
}) => {
  if (presentationDirection === "exiting")
    return <AbsoluteFill>{children}</AbsoluteFill>;
  const r = interpolate(p, [0, 1], [0, 150]);
  return (
    <AbsoluteFill
      style={{
        clipPath: `circle(${r}% at ${passedProps.x}% ${passedProps.y}%)`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
/** x / y in % of the frame: where the next scene grows from (put it on the thing that was just tapped). */
export const bloom = (
  x = 50,
  y = 50,
): TransitionPresentation<{ x: number; y: number }> => ({
  component: Bloom,
  props: { x, y },
});
