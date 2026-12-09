import { Video } from "@remotion/media";
import React from "react";
import { Img, staticFile } from "remotion";

export function resolvePublicOrUrl(rawSrc: string): string {
  const trimmed = rawSrc.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return staticFile(trimmed.replace(/^\/+/, ""));
}

/**
 * Reusable full-bleed looping AI video / image layer with clean aspect framing.
 */
export const MediaBackdrop: React.FC<{
  readonly videoSrc?: string;
  readonly imageSrc?: string;
  readonly opacity?: number;
  readonly scale?: number;
  readonly translateX?: number;
  readonly translateY?: number;
  readonly fit?: "cover" | "contain";
}> = ({
  videoSrc,
  imageSrc,
  opacity = 1,
  scale = 1.02,
  translateX = 0,
  translateY = 0,
  fit = "cover",
}) => {
  const baseStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    opacity,
    transform: `scale(${scale}) translate(${translateX}px, ${translateY}px)`,
    pointerEvents: "none",
  };

  if (videoSrc && videoSrc.trim()) {
    return (
      <Video
        src={resolvePublicOrUrl(videoSrc)}
        muted
        loop
        objectFit={fit}
        style={baseStyle}
      />
    );
  }
  if (imageSrc && imageSrc.trim()) {
    return (
      <Img
        src={resolvePublicOrUrl(imageSrc)}
        style={{ ...baseStyle, objectFit: fit }}
      />
    );
  }
  return null;
};
