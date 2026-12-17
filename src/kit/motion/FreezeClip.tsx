import React from "react";
import {
  AbsoluteFill,
  Freeze,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { freezeSegments } from "./overlayMath";
import { mix, prog } from "./time";
import { EASE } from "./tokens";

/**
 * A recorded clip that plays from `inFrame`, holds on `freezeAt` for `hold` frames (a slow push keeps the
 * still alive), then plays on to `outFrame`. All three are frames of the source clip. Its length in the
 * film is `freezeSegments(...).total`. Audio plays in the play and resume parts only.
 */
export const FreezeClip: React.FC<{
  /** Path under public/ (passed to staticFile) or a full URL. */
  readonly src: string;
  readonly inFrame: number;
  readonly freezeAt: number;
  readonly hold: number;
  readonly outFrame: number;
  /** Vertical anchor of the cover crop, 0 = top, 1 = bottom. */
  readonly anchorY?: number;
  /** Extra zoom reached by the end of the hold (0.06 = 6 %). */
  readonly push?: number;
  readonly volume?: number;
}> = ({
  src,
  inFrame,
  freezeAt,
  hold,
  outFrame,
  anchorY = 0.5,
  push = 0.06,
  volume = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // Source frames are used as composition frames (startFrom, segment lengths), which only holds at 30 fps.
  if (fps !== 30) {
    throw new Error(`FreezeClip needs a 30 fps composition (got ${fps})`);
  }
  const seg = freezeSegments({ inFrame, freezeAt, hold, outFrame });
  const url = /^https?:/.test(src) ? src : staticFile(src);
  // Push in over the hold, ease back out over the first 10 frames of the resume.
  const zoomIn =
    hold > 0
      ? prog(frame, seg.hold.from, seg.hold.durationInFrames, EASE.soft)
      : 0; // no hold, no push (prog would still ramp over its 1-frame minimum)
  const zoomOut = prog(frame, seg.resume.from, 10, EASE.inOut);
  const scale = 1 + push * mix(zoomOut, zoomIn, 0);
  const video = (startFrom: number, muted: boolean) => (
    <OffthreadVideo
      src={url}
      startFrom={startFrom}
      muted={muted}
      volume={volume}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        objectPosition: `50% ${anchorY * 100}%`,
      }}
    />
  );
  return (
    <AbsoluteFill
      style={{ transform: `scale(${scale})`, backgroundColor: "#000" }}
    >
      <Sequence
        from={seg.play.from}
        durationInFrames={seg.play.durationInFrames}
      >
        {video(seg.play.startFrom, false)}
      </Sequence>
      {hold > 0 ? (
        <Sequence
          from={seg.hold.from}
          durationInFrames={seg.hold.durationInFrames}
        >
          <Freeze frame={0}>{video(seg.hold.frame, true)}</Freeze>
        </Sequence>
      ) : null}
      <Sequence
        from={seg.resume.from}
        durationInFrames={seg.resume.durationInFrames}
      >
        {video(seg.resume.startFrom, false)}
      </Sequence>
    </AbsoluteFill>
  );
};
