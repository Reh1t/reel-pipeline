import React from "react";
import { AbsoluteFill } from "remotion";
import { DISPLAY_FONT } from "../fonts";
import { Object3D } from "../kit/motion/Object3D";
import { preset3d } from "../kit/motion/presets3d";
import { useFormat } from "../kit/motion/theme";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { Object3DSceneData } from "../types";

/** One 3D model in motion (a character, a prop, a trophy) with an optional headline above it. */
export const Object3DScene: React.FC<{
  readonly scene: Object3DSceneData;
  readonly palette: ResolvedPalette;
}> = ({ scene, palette }) => {
  const D = useSceneDurationInFrames();
  const { vertical, safe, s } = useFormat();
  const motion = preset3d(scene.motion ?? "spin", D, scene);
  return (
    <AbsoluteFill
      style={{
        background: palette.background,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Object3D
        src={scene.src}
        width={vertical ? 1080 : 1300}
        height={vertical ? 1300 : 900}
        size={scene.headline ? 1.8 : 2.2}
        elevation={8}
        exposure={1.1}
        // the headline gets the top of the frame; the model sits under it
        style={{ marginTop: scene.headline ? s(260) : 0 }}
        {...motion}
      />
      {scene.headline ? (
        <div
          style={{
            position: "absolute",
            top: safe.top,
            left: safe.left,
            right: safe.right,
            textAlign: "center",
            fontFamily: DISPLAY_FONT,
            fontWeight: 800,
            fontSize: s(vertical ? 96 : 84),
            lineHeight: 1.05,
            color: palette.textPrimary,
          }}
        >
          {scene.headline}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
