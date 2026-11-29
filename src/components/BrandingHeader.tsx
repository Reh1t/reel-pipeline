import React from "react";
import { INTER_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  HEADER_HEIGHT,
  HEADER_TOP,
  hexToRgba,
  SAFE_SIDE,
  THEME,
} from "../theme";
import type { BrandingConfig } from "../types";

export const BrandingHeader: React.FC<{
  readonly branding: BrandingConfig;
  readonly accent: string;
  readonly sceneIndex: number;
  readonly totalScenes: number;
}> = ({ branding, accent, sceneIndex, totalScenes }) => {
  const initial = (branding.name?.trim()[0] || "R").toUpperCase();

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
            flex: 1,
          }}
        >
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 14,
              backgroundColor: hexToRgba(accent, 0.14),
              border: `1.5px solid ${hexToRgba(accent, 0.45)}`,
              color: accent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {initial}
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
                color: THEME.textPrimary,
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
                color: THEME.textSecondary,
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
            backgroundColor: THEME.surface,
            border: `1px solid ${THEME.borderStrong}`,
            color: accent,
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
                  ? accent
                  : isPast
                    ? hexToRgba(accent, 0.45)
                    : "rgba(255, 255, 255, 0.12)",
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
