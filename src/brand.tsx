/**
 * Product brand used by the cloud-os scenes (script.brand). Every field is optional: without a
 * brand the scenes keep the HeyClicky look the gold master was rendered with, so the gold replica
 * gate (scripts/qa/compare.py) stays exact.
 */
import React, { createContext, useContext } from "react";
import { staticFile } from "remotion";
import { ClickySmileMark } from "./components/CloudMascot";

export type Brand = {
  /** Product name, e.g. "SpaceFS" (Dock label, default sticker name tag). */
  name?: string;
  /** Single-colour SVG mark under public/ (rendered as a mask, so any colour works). */
  logo?: string;
  /** Logo width / height. Default 1.18. */
  logoAspect?: number;
  /** Name-tag sticker text. Default: name in lower case. */
  stickerTag?: string;
  /** Tech-card sticker: [small line, big line]. */
  techCard?: [string, string];
  /** Dock icon background (CSS). */
  dockBg?: string;
  /** UI accent for pills, cursors, selections, tabs and sliders (default: the template blue). */
  uiAccent?: string;
};

function mix(hex: string, to: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(to);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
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

export const BrandProvider: React.FC<{ readonly brand?: Brand; readonly children: React.ReactNode }> = ({
  brand,
  children,
}) => <BrandContext.Provider value={brand ?? {}}>{children}</BrandContext.Provider>;

export const useBrand = (): Brand => useContext(BrandContext);

/**
 * The product mark. `size` is the width of the HeyClicky smile it replaces (whose height is
 * size / 2); a brand logo gets height size * 0.6 and its own aspect.
 */
export const BrandMark: React.FC<{
  readonly size?: number;
  readonly color?: string;
  readonly strokeWidth?: number;
}> = ({ size = 104, color = "#FFFFFF", strokeWidth }) => {
  const brand = useBrand();
  const h = Math.round(size * 0.6);
  if (!brand.logo && brand.name) {
    // A product with a name but no logo file gets its initial, never another product's mark.
    return (
      <div
        aria-label={`${brand.name} mark`}
        style={{
          height: h,
          minWidth: h,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color,
          fontWeight: 800,
          fontSize: Math.round(h * 1.05),
          lineHeight: 1,
          letterSpacing: "-0.04em",
        }}
      >
        {brand.name.trim().charAt(0).toUpperCase()}
      </div>
    );
  }
  if (!brand.logo) return <ClickySmileMark size={size} color={color} strokeWidth={strokeWidth} />;
  const w = Math.round(h * (brand.logoAspect ?? 1.18));
  const url = `url("${staticFile(brand.logo)}")`;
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
