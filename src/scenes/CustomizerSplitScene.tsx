import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  Img,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  MascotBody,
  type MascotPaletteId,
  computePopScale,
  PuffPalHead,
  type PuffPalId,
} from "../kit/components/Mascot";
import {
  DotGridCanvas,
  MacOSMenuBar,
  PointerCursor,
} from "../kit/components/MacOSChrome";
import {
  MediaBackdrop,
  resolvePublicOrUrl,
} from "../kit/components/MediaBackdrop";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { CustomizerSplitSceneData } from "../types";

const MASCOT_VARIANTS: readonly { id: MascotPaletteId; label: string }[] = [
  { id: "sky", label: "Sky" },
  { id: "peaches", label: "Peaches" },
  { id: "meadow", label: "Meadow" },
  { id: "sunbeam", label: "Sunbeam" },
  { id: "twilight", label: "Twilight" },
  { id: "apricot", label: "Apricot" },
  { id: "petal", label: "Petal" },
  { id: "bluebell", label: "Bluebell" },
  { id: "sherbet", label: "Sherbet" },
  { id: "moonbeam", label: "Moonbeam" },
];

const PUFF_PALS: readonly { id: PuffPalId; label: string }[] = [
  { id: "blue", label: "Blue" },
  { id: "sunny", label: "Sunny" },
  { id: "sprout", label: "Sprout" },
  { id: "poppy", label: "Poppy" },
  { id: "ember", label: "Ember" },
  { id: "peppy", label: "Peppy" },
  { id: "indie", label: "Indie" },
  { id: "coco", label: "Coco" },
];

/** A product avatar: the scene's previewImage in a circle, hue-rotated. */
const Avatar: React.FC<{
  readonly src: string;
  readonly size: number;
  readonly hue?: number;
  readonly ring?: boolean;
}> = ({ src, size, hue = 0, ring = false }) => (
  <Img
    src={resolvePublicOrUrl(src)}
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      objectFit: "cover",
      filter: hue ? `hue-rotate(${hue}deg)` : undefined,
      border: ring ? "3px solid #0B0D12" : undefined,
      boxSizing: "border-box",
    }}
  />
);

export const CustomizerSplitScene: React.FC<{
  readonly scene: CustomizerSplitSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const isPortrait = height > width;
  const switchFrame = Math.round(durationInFrames * 0.36);
  const isPuffPals = frame >= switchFrame;

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 180 },
  });

  // Mouse cursor clicks the second tab (`Puff Pals`)
  const cursorT = interpolate(frame, [4, switchFrame], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const clickCompress =
    frame >= switchFrame - 2 && frame <= switchFrame + 3 ? 0.85 : 1.0;

  const packSlide = spring({
    frame: Math.max(0, frame - switchFrame),
    fps,
    config: { damping: 15, stiffness: 200 },
  });

  // Right panel staggered kinetic words + bouncy cartoon heads
  const row1Head0 = computePopScale(frame, fps, 6);
  const row1Head1 = computePopScale(frame, fps, 10);
  const row1Head2 = computePopScale(frame, fps, 14);
  const row2Heads: readonly { pal: PuffPalId; scale: number }[] = [
    {
      pal: "sunny",
      scale: computePopScale(frame, fps, Math.round(durationInFrames * 0.34)),
    },
    {
      pal: "ember",
      scale: computePopScale(frame, fps, Math.round(durationInFrames * 0.39)),
    },
    {
      pal: "peppy",
      scale: computePopScale(frame, fps, Math.round(durationInFrames * 0.44)),
    },
    {
      pal: "indie",
      scale: computePopScale(frame, fps, Math.round(durationInFrames * 0.49)),
    },
    {
      pal: "coco",
      scale: computePopScale(frame, fps, Math.round(durationInFrames * 0.54)),
    },
  ];

  const row3Opacity = interpolate(
    frame,
    [Math.round(durationInFrames * 0.55), Math.round(durationInFrames * 0.72)],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const stageScale = Math.min(width / 1920, height / 1080);

  // Product avatars (scene.packTiles + previewImage) replace the built-in mascots and heads.
  const avatarSrc =
    scene.packTiles || scene.headHues ? scene.previewImage : undefined;
  const fromTiles =
    avatarSrc && scene.packTiles ? scene.packTiles.from.slice(0, 8) : null;
  const toTiles =
    avatarSrc && scene.packTiles ? scene.packTiles.to.slice(0, 8) : null;
  const headHues = avatarSrc && scene.headHues?.length ? scene.headHues : null;
  const headHue = (i: number) => (headHues ? headHues[i % headHues.length] : 0);

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence from={6} durationInFrames={14} layout="none">
            <Sfx src={"library/sfx/droplet-pop.wav"} volume={0.68} />
          </Sequence>
          <Sequence
            from={Math.max(0, switchFrame)}
            durationInFrames={14}
            layout="none"
          >
            <Sfx src={"library/sfx/ui-tick.wav"} volume={0.76} />
          </Sequence>
          <Sequence
            from={Math.round(durationInFrames * 0.4)}
            durationInFrames={14}
            layout="none"
          >
            <Sfx src={"library/sfx/droplet-pop.wav"} volume={0.7} />
          </Sequence>
        </>
      ) : null}

      <div
        style={{
          width: "100%",
          height: "100%",
          padding: isPortrait ? "44px 36px" : "46px 52px",
          boxSizing: "border-box",
          display: "grid",
          gridTemplateColumns: isPortrait ? "1fr" : "1fr 1fr",
          gridTemplateRows: isPortrait ? "1fr 1fr" : "1fr",
          gap: isPortrait ? 28 : 40,
          transform: `scale(${interpolate(enterSpring, [0, 1], [0.97, 1])})`,
        }}
      >
        {/* LEFT HALF: Interactive Obsidian Customizer over Sky Desktop peek */}
        <div
          style={{
            position: "relative",
            borderRadius: 28,
            overflow: "hidden",
            background:
              "linear-gradient(180deg, #60A5FA 0%, #BAE6FD 55%, #EFF6FF 100%)",
            border: "1px solid rgba(15,23,42,0.12)",
            boxShadow: "0 28px 70px rgba(15,23,42,0.16)",
          }}
        >
          <MediaBackdrop imageSrc={scene.wallpaperImage} scale={1.04} />
          <MacOSMenuBar lightText timeText="Mon Jun 10 9:41 AM" />

          {/* Obsidian preferences window */}
          <div
            style={{
              position: "absolute",
              inset: "48px 26px 46px 26px",
              borderRadius: 22,
              backgroundColor: "#0A0C10",
              border: "1px solid rgba(255,255,255,0.12)",
              boxShadow: "0 30px 70px rgba(0,0,0,0.45)",
              display: "grid",
              gridTemplateColumns: "230px 1fr",
              overflow: "hidden",
              color: "#F8FAFC",
              fontFamily: INTER_FONT,
            }}
          >
            {/* Sidebar with live character preview circle */}
            <div
              style={{
                backgroundColor: "#111319",
                borderRight: "1px solid rgba(255,255,255,0.08)",
                padding: "24px 18px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 18,
              }}
            >
              <div
                style={{
                  alignSelf: "flex-start",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#64748B",
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                {scene.previewTitle || "Live Preview"}
              </div>
              <div
                style={{
                  width: 142,
                  height: 142,
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle at 50% 35%, #1E293B 0%, #090D16 100%)",
                  border: "2.5px solid var(--ui-400, #60A5FA)",
                  boxShadow:
                    "0 0 28px color-mix(in srgb, var(--ui-400, #60A5FA) 28%, transparent)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {scene.previewImage ? (
                  <Img
                    src={resolvePublicOrUrl(scene.previewImage)}
                    style={{
                      width: 134,
                      height: 134,
                      borderRadius: "50%",
                      objectFit: "cover",
                      transform: `scale(${isPuffPals ? interpolate(packSlide, [0, 1], [0.82, 1.04]) : 1})`,
                    }}
                  />
                ) : isPuffPals ? (
                  <div
                    style={{
                      transform: `scale(${interpolate(packSlide, [0, 1], [0.75, 1])})`,
                    }}
                  >
                    <PuffPalHead pal="blue" size={102} />
                  </div>
                ) : (
                  <MascotBody
                    width={118}
                    variant="sky"
                    frame={frame}
                    showPaws={false}
                  />
                )}
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, color: "#E2E8F0" }}>
                {scene.previewLabels
                  ? scene.previewLabels[isPuffPals ? 1 : 0]
                  : isPuffPals
                    ? "Blue"
                    : "Sky"}
              </div>
              <div
                style={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  marginTop: 8,
                }}
              >
                {(scene.navItems?.length
                  ? scene.navItems
                  : ["Appearance", "Context Rules", "Shortcuts", "Voice"]
                ).map((nav, i) => (
                  <div
                    key={nav}
                    style={{
                      padding: "9px 12px",
                      borderRadius: 10,
                      backgroundColor:
                        i === 0
                          ? "color-mix(in srgb, var(--ui-500, #3B82F6) 18%, transparent)"
                          : "transparent",
                      color: i === 0 ? "var(--ui-400, #60A5FA)" : "#94A3B8",
                      fontSize: 13.5,
                      fontWeight: i === 0 ? 600 : 500,
                    }}
                  >
                    {nav}
                  </div>
                ))}
              </div>
            </div>

            {/* Right Pack Switcher Grid */}
            <div
              style={{
                position: "relative",
                padding: "22px 24px",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  color: "#E2E8F0",
                  marginBottom: 14,
                }}
              >
                {scene.leftTitle || "Character packs"}
              </div>

              {/* Pack Category Tabs */}
              <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
                <div
                  style={{
                    padding: "8px 16px",
                    borderRadius: 999,
                    backgroundColor: !isPuffPals
                      ? "color-mix(in srgb, var(--ui-500, #3B82F6) 22%, transparent)"
                      : "#171A22",
                    border: `1.5px solid ${!isPuffPals ? "var(--ui-400, #60A5FA)" : "rgba(255,255,255,0.1)"}`,
                    color: !isPuffPals ? "#FFFFFF" : "#94A3B8",
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  {scene.packFrom || "Orbs"}
                </div>
                <div
                  style={{
                    padding: "8px 16px",
                    borderRadius: 999,
                    backgroundColor: isPuffPals
                      ? "color-mix(in srgb, var(--ui-500, #3B82F6) 22%, transparent)"
                      : "#171A22",
                    border: `1.5px solid ${isPuffPals ? "var(--ui-400, #60A5FA)" : "rgba(255,255,255,0.1)"}`,
                    color: isPuffPals ? "#FFFFFF" : "#94A3B8",
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  {scene.packTo || "Puff Pals"}
                </div>
              </div>

              {/* Character grid swapping the mascot pack -> Puff Pals */}
              {!isPuffPals ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, 1fr)",
                    gap: 12,
                  }}
                >
                  {fromTiles && avatarSrc
                    ? fromTiles.map((c, idx) => (
                        <div
                          key={c.label}
                          style={{
                            borderRadius: 14,
                            padding: "12px 8px",
                            backgroundColor: "#14171F",
                            border:
                              idx === 0
                                ? "1.5px solid var(--ui-400, #60A5FA)"
                                : "1px solid rgba(255,255,255,0.08)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <Avatar src={avatarSrc} size={56} hue={c.hue} />
                          <span style={{ fontSize: 11.5, color: "#CBD5E1" }}>
                            {c.label}
                          </span>
                        </div>
                      ))
                    : MASCOT_VARIANTS.slice(0, 8).map((c, idx) => (
                        <div
                          key={c.id}
                          style={{
                            borderRadius: 14,
                            padding: "12px 8px",
                            backgroundColor: "#14171F",
                            border:
                              idx === 0
                                ? "1.5px solid var(--ui-400, #60A5FA)"
                                : "1px solid rgba(255,255,255,0.08)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <MascotBody
                            width={62}
                            variant={c.id}
                            frame={frame}
                            showPaws={false}
                          />
                          <span style={{ fontSize: 11.5, color: "#CBD5E1" }}>
                            {c.label}
                          </span>
                        </div>
                      ))}
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                    transform: `translateY(${interpolate(packSlide, [0, 1], [18, 0])}px)`,
                    opacity: interpolate(packSlide, [0, 1], [0.2, 1]),
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4, 1fr)",
                      gap: 12,
                    }}
                  >
                    {toTiles && avatarSrc
                      ? toTiles.map((p, idx) => (
                          <div
                            key={p.label}
                            style={{
                              borderRadius: 14,
                              padding: "10px 8px",
                              backgroundColor: "#14171F",
                              border:
                                idx === 0
                                  ? "1.5px solid var(--ui-400, #60A5FA)"
                                  : "1px solid rgba(255,255,255,0.08)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <Avatar src={avatarSrc} size={56} hue={p.hue} />
                            <span style={{ fontSize: 11.5, color: "#CBD5E1" }}>
                              {p.label}
                            </span>
                          </div>
                        ))
                      : PUFF_PALS.map((p, idx) => (
                          <div
                            key={p.id}
                            style={{
                              borderRadius: 14,
                              padding: "10px 8px",
                              backgroundColor: "#14171F",
                              border:
                                idx === 0
                                  ? "1.5px solid var(--ui-400, #60A5FA)"
                                  : "1px solid rgba(255,255,255,0.08)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            <PuffPalHead pal={p.id} size={58} />
                            <span style={{ fontSize: 11.5, color: "#CBD5E1" }}>
                              {p.label}
                            </span>
                          </div>
                        ))}
                  </div>
                  {/* Hair customization strip sliding cleanly in */}
                  <div
                    style={{
                      padding: "10px 14px",
                      borderRadius: 12,
                      backgroundColor: "#14171F",
                      border: "1px solid rgba(255,255,255,0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12.5,
                        color: "#94A3B8",
                        fontWeight: 600,
                      }}
                    >
                      {scene.stripLabel ?? "Hair"}
                    </span>
                    <div style={{ display: "flex", gap: 8 }}>
                      {(
                        scene.stripColors ?? [
                          "#FACC15",
                          "#FB923C",
                          "#EC4899",
                          "#3B82F6",
                          "#1E293B",
                        ]
                      ).map((clr, idx) => (
                        <div
                          key={clr}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            backgroundColor: clr,
                            border:
                              idx === 0
                                ? "2px solid #FFFFFF"
                                : "1px solid rgba(255,255,255,0.2)",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Mouse clicking `Puff Pals` tab */}
              <PointerCursor
                variant="macos"
                x={interpolate(cursorT, [0, 1], [110, 215])}
                y={interpolate(cursorT, [0, 1], [150, 74])}
                scale={clickCompress}
              />
            </div>
          </div>
        </div>

        {/* RIGHT HALF: Dark Polka-Dot Kinetic Text + Bouncing Mascot Heads */}
        <div
          style={{
            borderRadius: 28,
            overflow: "hidden",
            border: "1px solid rgba(15,23,42,0.12)",
            boxShadow: "0 28px 70px rgba(15,23,42,0.18)",
          }}
        >
          <DotGridCanvas dark dotStep={28}>
            <div
              style={{
                width: "100%",
                height: "100%",
                padding: "44px 48px",
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 22,
                fontFamily: DISPLAY_FONT,
                color: "#FFFFFF",
              }}
            >
              {/* Row 1: `Create` + 3 staggered cartoon character heads */}
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <span
                  style={{
                    fontSize: Math.round(74 * Math.max(0.75, stageScale)),
                    fontWeight: 500,
                    letterSpacing: "-0.048em",
                    lineHeight: 1.0,
                  }}
                >
                  {scene.headlineTop}
                </span>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <div style={{ transform: `scale(${row1Head0})` }}>
                    {avatarSrc && headHues ? (
                      <Avatar src={avatarSrc} size={76} hue={headHue(0)} ring />
                    ) : (
                      <PuffPalHead pal="blue" size={76} />
                    )}
                  </div>
                  <div
                    style={{ transform: `scale(${row1Head1})`, marginLeft: -8 }}
                  >
                    {avatarSrc && headHues ? (
                      <Avatar src={avatarSrc} size={76} hue={headHue(1)} ring />
                    ) : (
                      <PuffPalHead pal="poppy" size={76} />
                    )}
                  </div>
                  <div
                    style={{ transform: `scale(${row1Head2})`, marginLeft: -8 }}
                  >
                    {avatarSrc && headHues ? (
                      <Avatar src={avatarSrc} size={76} hue={headHue(2)} ring />
                    ) : (
                      <PuffPalHead pal="sprout" size={76} />
                    )}
                  </div>
                </div>
              </div>

              {/* Row 2: 5 bouncing cartoon heads + `your` */}
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center" }}>
                  {row2Heads.map((item, idx) => (
                    <div
                      key={item.pal}
                      style={{
                        transform: `scale(${item.scale})`,
                        marginLeft: idx === 0 ? 0 : -10,
                      }}
                    >
                      {avatarSrc && headHues ? (
                        <Avatar
                          src={avatarSrc}
                          size={66}
                          hue={headHue(3 + idx)}
                          ring
                        />
                      ) : (
                        <PuffPalHead pal={item.pal} size={66} />
                      )}
                    </div>
                  ))}
                </div>
                <span
                  style={{
                    fontSize: Math.round(74 * Math.max(0.75, stageScale)),
                    fontWeight: 500,
                    letterSpacing: "-0.048em",
                    lineHeight: 1.0,
                  }}
                >
                  {scene.headlineMid}
                </span>
              </div>

              {/* Row 3: headlineBottom */}
              <div
                style={{
                  opacity: row3Opacity,
                  transform: `translateY(${(1 - row3Opacity) * 18}px)`,
                  fontSize: Math.round(82 * Math.max(0.75, stageScale)),
                  fontWeight: 500,
                  letterSpacing: "-0.048em",
                  lineHeight: 1.02,
                  color: "#F8FAFC",
                }}
              >
                {scene.headlineBottom}
              </div>
            </div>
          </DotGridCanvas>
        </div>
      </div>
    </DotGridCanvas>
  );
};
