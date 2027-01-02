import React from "react";
import { Img } from "remotion";
import { INTER_FONT } from "../../fonts";
import {
  CONTENT_WIDTH,
  HEADER_HEIGHT,
  HEADER_TOP,
  hexToRgba,
  type ResolvedPalette,
  SAFE_SIDE,
} from "../../theme";
import type { BrandingConfig, HeaderStyle } from "../../types";
import { resolvePublicOrUrl } from "./MediaBackdrop";

export const BrandingHeader: React.FC<{
  readonly branding: BrandingConfig;
  readonly palette: ResolvedPalette;
  readonly sceneIndex: number;
  readonly totalScenes: number;
  readonly headerStyle?: HeaderStyle;
}> = ({
  branding,
  palette,
  sceneIndex,
  totalScenes,
  headerStyle = "default",
}) => {
  const initial = (branding.name?.trim()[0] || "R").toUpperCase();
  const isGlass = headerStyle === "glass-tag";

  return (
    <div
      style={{
        position: "absolute",
        top: HEADER_TOP,
        left: SAFE_SIDE,
        width: CONTENT_WIDTH,
        height: HEADER_HEIGHT,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        fontFamily: INTER_FONT,
        zIndex: 10,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          minWidth: 0,
        }}
      >
        {/* Creator identity pill from branding.json */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            minWidth: 0,
            flex: isGlass ? "0 1 auto" : 1,
            padding: isGlass ? "6px 18px 6px 8px" : undefined,
            borderRadius: isGlass ? 999 : undefined,
            backgroundColor: isGlass
              ? palette.isLight
                ? "rgba(255, 255, 255, 0.72)"
                : "rgba(15, 23, 42, 0.56)"
              : undefined,
            border: isGlass ? `1px solid ${palette.borderStrong}` : undefined,
            backdropFilter: isGlass ? "blur(18px)" : undefined,
          }}
        >
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: isGlass ? "50%" : 14,
              backgroundColor: hexToRgba(palette.accent, 0.15),
              border: `1.5px solid ${hexToRgba(palette.accent, 0.45)}`,
              color: palette.accent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              fontWeight: 800,
              flexShrink: 0,
              overflow: "hidden",
            }}
          >
            {branding.avatar ? (
              <Img
                src={resolvePublicOrUrl(branding.avatar)}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              initial
            )}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
            }}
          >
            <div
              style={{
                fontSize: 23,
                fontWeight: 700,
                color: palette.textPrimary,
                lineHeight: 1.15,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {branding.name}
            </div>
            <div
              style={{
                fontSize: 17,
                fontWeight: 500,
                color: palette.textSecondary,
                lineHeight: 1.2,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {branding.title}
            </div>
          </div>
        </div>

        {/* Handle badge */}
        <div
          style={{
            padding: "8px 16px",
            borderRadius: 999,
            backgroundColor: palette.card,
            border: `1px solid ${palette.borderStrong}`,
            color: palette.accent,
            fontSize: 18,
            fontWeight: 600,
            flexShrink: 0,
            maxWidth: 320,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {branding.handle}
        </div>
      </div>

      {/* Scene progress segments */}
      <div
        style={{
          display: "flex",
          gap: 8,
          width: "100%",
          height: 5,
        }}
      >
        {Array.from({ length: Math.max(1, totalScenes) }).map((_, i) => {
          const isActive = i === sceneIndex;
          const isPast = i < sceneIndex;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 999,
                backgroundColor: isActive
                  ? palette.accent
                  : isPast
                    ? hexToRgba(palette.accent, 0.45)
                    : palette.isLight
                      ? "rgba(15, 23, 42, 0.14)"
                      : "rgba(255, 255, 255, 0.14)",
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
