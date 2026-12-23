/**
 * Product brand used by the cloud-os scenes (script.brand). Every field is optional: without a
 * brand the scenes show the fictional demo brand "Acme" (a plain "A" stroke mark, a glass-orb
 * mascot). A real product's look (its mark, its mascot) comes only from its own script, so no
 * product's artwork lives in tracked code.
 */
import React, { createContext, useContext } from "react";
import { Img, staticFile } from "remotion";

/** A mark drawn as round-capped strokes (no fill), e.g. a monoline logo. */
export type BrandStrokeMark = {
  /** SVG viewBox of the paths, e.g. "0 0 120 60". The mark is `size` wide and as tall as the viewBox ratio. */
  viewBox: string;
  /** Stroke paths in viewBox units. */
  paths: string[];
  /** Stroke width in viewBox units when the caller doesn't set one. Default 8.8. */
  strokeWidth?: number;
};

/**
 * A mascot character drawn from data: a gradient-filled silhouette (palette colours) with a rim
 * and soft glow, plus optional highlight, blinking eyes, mouth and paws. Without one the scenes
 * show a plain glass orb.
 */
export type BrandMascot = {
  /** Default "0 0 220 160". */
  viewBox?: string;
  /** Height / width. Default 0.72. */
  aspect?: number;
  /** Silhouette path (filled with the palette gradient). */
  body: string;
  /** Specular highlight ellipse [cx, cy, rx, ry]. */
  highlight?: [number, number, number, number];
  /** Eye stroke paths (white); they blink by squashing around eyePivot. */
  eyes?: string[];
  /** Blink pivot [x, y]. Default: viewBox centre. */
  eyePivot?: [number, number];
  /** Mouth stroke path. */
  mouth?: string;
  /** Paw ellipses [cx, cy, rx, ry], shown where a scene asks for paws. */
  paws?: [number, number, number, number][];
};

export type Brand = {
  /** Product name, e.g. "SpaceFS" (Dock label, default sticker name tag, initial mark). */
  name?: string;
  /** Other names of this brand (nicknames, the studio, the author). The storyboard writer may not
   *  reuse them for another product unless that product's research has them. Not rendered. */
  aliases?: string[];
  /** Single-colour SVG mark under public/ (rendered as a mask, so any colour works). */
  logo?: string;
  /** Logo width / height. Default 1.18. */
  logoAspect?: number;
  /** Stroke-drawn mark, used when there is no logo file. */
  mark?: BrandStrokeMark;
  /** Mascot character for mascot-orb, spatial-desktop and customizer-split. Default: glass orb. */
  mascot?: BrandMascot;
  /** Name-tag sticker text. Default: name in lower case. */
  stickerTag?: string;
  /** Tech-card sticker: [small line, big line]. */
  techCard?: [string, string];
  /** Dock icon background (CSS). */
  dockBg?: string;
  /** UI accent for pills, cursors, selections, tabs and sliders (default: the template blue). */
  uiAccent?: string;
  /** Opt-in brand colours for the light scenes (tone "brand"): text and background. */
  ink?: string;
  paper?: string;
  /** "wordmark": the logo already spells the name, so cards show it alone instead of mark + typed name. */
  logoKind?: "mark" | "wordmark";
  /** "color": draw the logo file in its own colours (app icons, illustrations) instead of as a one-colour mask. */
  logoStyle?: "mask" | "color";
};

/** The demo brand's name, used wherever a scene needs a product name and the script gives none. */
export const DEMO_BRAND_NAME = "Acme";

/** The demo brand's mark: a plain stroke "A". */
export const DEMO_STROKE_MARK: BrandStrokeMark = {
  viewBox: "0 0 120 60",
  paths: ["M 38 52 L 60 8 L 82 52", "M 47 36 L 73 36"],
  strokeWidth: 8.8,
};

function mix(hex: string, to: string, t: number): string {
  const p = (h: string) =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(to);
  return `#${a
    .map((v, i) =>
      Math.round(v + (b[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** CSS variables --ui-50..--ui-700 from brand.uiAccent; empty (template blues) without one. */
export function uiAccentVars(brand?: Brand): React.CSSProperties {
  const c = brand?.uiAccent;
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return {};
  return {
    "--ui-700": mix(c, "#000000", 0.28),
    "--ui-600": mix(c, "#000000", 0.14),
    "--ui-500": c,
    "--ui-400": mix(c, "#FFFFFF", 0.22),
    "--ui-300": mix(c, "#FFFFFF", 0.45),
    "--ui-50": mix(c, "#FFFFFF", 0.92),
  } as React.CSSProperties;
}

const BrandContext = createContext<Brand>({});

export const BrandProvider: React.FC<{
  readonly brand?: Brand;
  readonly children: React.ReactNode;
}> = ({ brand, children }) => (
  <BrandContext.Provider value={brand ?? {}}>{children}</BrandContext.Provider>
);

export const useBrand = (): Brand => useContext(BrandContext);

/** viewBox width / height of a stroke mark. */
export function viewBoxSize(viewBox: string): [number, number] {
  const [, , w, h] = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return [w || 120, h || 60];
}

/** A stroke mark drawn `size` wide (height from its viewBox). */
export const StrokeMark: React.FC<{
  readonly mark: BrandStrokeMark;
  readonly size?: number;
  readonly height?: number;
  readonly color?: string;
  readonly strokeWidth?: number;
  readonly label?: string;
}> = ({ mark, size = 104, height, color = "#FFFFFF", strokeWidth, label }) => {
  const [vbW, vbH] = viewBoxSize(mark.viewBox);
  return (
    <svg
      width={size}
      height={height ?? Math.round((size * vbH) / vbW)}
      viewBox={mark.viewBox}
      fill="none"
      aria-label={label ?? "brand mark"}
    >
      {mark.paths.map((d) => (
        <path
          key={d}
          d={d}
          stroke={color}
          strokeWidth={strokeWidth ?? mark.strokeWidth ?? 8.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
};

/** The brand's stroke mark, or the demo "A" when the brand has neither a mark nor a name. */
export function strokeMarkOf(brand: Brand): BrandStrokeMark | null {
  if (brand.mark?.paths?.length) return brand.mark;
  return brand.name?.trim() ? null : DEMO_STROKE_MARK;
}

/**
 * The product mark. `size` is the width of a 2:1 stroke mark (whose height is size / 2); a brand
 * logo gets height size * 0.6 and its own aspect. Order: logo file, stroke mark, the name's
 * initial, then the demo "A".
 */
export const BrandMark: React.FC<{
  readonly size?: number;
  readonly color?: string;
  readonly strokeWidth?: number;
}> = ({ size = 104, color = "#FFFFFF", strokeWidth }) => {
  const brand = useBrand();
  const h = Math.round(size * 0.6);
  if (!brand.logo) {
    const stroke = strokeMarkOf(brand);
    if (stroke) {
      return (
        <StrokeMark
          mark={stroke}
          size={size}
          color={color}
          strokeWidth={strokeWidth}
          label={`${brand.name ?? DEMO_BRAND_NAME} mark`}
        />
      );
    }
  }
  if (!brand.logo && brand.name) {
    // A product with a name but no logo file gets its initial, never another product's mark.
    // The outlined tile makes it read as a mark instead of a stray letter beside the name.
    const tile = Math.round(h * 1.2);
    return (
      <div
        aria-label={`${brand.name} mark`}
        style={{
          width: tile,
          height: tile,
          flexShrink: 0,
          boxSizing: "border-box",
          border: `${Math.max(2, Math.round(h * 0.07))}px solid ${color}`,
          borderRadius: "28%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color,
          fontWeight: 800,
          fontSize: Math.round(h * 0.74),
          lineHeight: 1,
        }}
      >
        {brand.name.trim().charAt(0).toUpperCase()}
      </div>
    );
  }
  const w = Math.round(h * (brand.logoAspect ?? 1.18));
  if (brand.logoStyle === "color" && brand.logo) {
    // A picture logo needs more room than a flat mark to read: 1.6x the mark's height.
    const ch = Math.round(h * 1.6);
    return (
      <Img
        aria-label={`${brand.name ?? "brand"} mark`}
        src={staticFile(brand.logo)}
        style={{
          width: Math.round(ch * (brand.logoAspect ?? 1)),
          height: ch,
          objectFit: "contain",
        }}
      />
    );
  }
  const url = `url("${staticFile(brand.logo ?? "")}")`;
  return (
    <div
      aria-label={`${brand.name ?? "brand"} mark`}
      style={{
        width: w,
        height: h,
        backgroundColor: color,
        WebkitMaskImage: url,
        maskImage: url,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
      }}
    />
  );
};
