import { continueRender, delayRender, staticFile } from "remotion";
import { FONT_FACES } from "./fontManifest";

/**
 * Fonts load from public/fonts/ (vendored by scripts/fonts/vendor-fonts.mjs, SIL Open Font License),
 * never from the network, so a render works offline. The files and family names are the same ones
 * @remotion/google-fonts used, so output is unchanged.
 */
const ready: Promise<void>[] = [];

if (typeof document !== "undefined" && typeof FontFace !== "undefined") {
  for (const f of FONT_FACES) {
    const handle = delayRender(
      `Loading font ${f.family} ${f.weight} ${f.style}`,
    );
    const face = new FontFace(
      f.family,
      `url(${staticFile(f.file)}) format('woff2')`,
      {
        weight: f.weight,
        style: f.style,
        unicodeRange: f.unicodeRange,
      },
    );
    ready.push(
      face
        .load()
        .then((loaded) => {
          document.fonts.add(loaded);
        })
        .catch((err: unknown) => {
          console.error(`Font ${f.file} failed to load`, err);
        })
        .finally(() => continueRender(handle)),
    );
  }
}

export const INTER_FONT = "Inter";
export const DISPLAY_FONT = `Plus Jakarta Sans, ${INTER_FONT}`;
export const ROUNDED_FONT = "Varela Round, Nunito, sans-serif";
export const NUNITO_FONT = "Nunito, Varela Round, sans-serif";
export const MONO_FONT = "JetBrains Mono";
export const SERIF_FONT = "Instrument Serif";

export const waitForFonts = async (): Promise<void> => {
  await Promise.all(ready);
};
