import { loadFont as loadInstrumentSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadNunito } from "@remotion/google-fonts/Nunito";
import { loadFont as loadPlusJakartaSans } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadVarelaRound } from "@remotion/google-fonts/VarelaRound";

const inter = loadInter("normal", {
  weights: ["300", "400", "500", "600", "700", "800"],
  subsets: ["latin"],
});

const jakarta = loadPlusJakartaSans("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
});

const nunito = loadNunito("normal", {
  weights: ["600", "700", "800"],
  subsets: ["latin"],
});

const varela = loadVarelaRound("normal", {
  weights: ["400"],
  subsets: ["latin"],
});

const mono = loadJetBrainsMono("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const serifItalic = loadInstrumentSerif("italic", {
  weights: ["400"],
  subsets: ["latin"],
});

export const INTER_FONT = inter.fontFamily;
export const DISPLAY_FONT = `${jakarta.fontFamily}, ${inter.fontFamily}`;
export const ROUNDED_FONT = `${varela.fontFamily}, ${nunito.fontFamily}, sans-serif`;
export const NUNITO_FONT = `${nunito.fontFamily}, ${varela.fontFamily}, sans-serif`;
export const MONO_FONT = mono.fontFamily;
export const SERIF_FONT = serifItalic.fontFamily;

export const waitForFonts = async (): Promise<void> => {
  await Promise.all([
    inter.waitUntilDone(),
    jakarta.waitUntilDone(),
    nunito.waitUntilDone(),
    varela.waitUntilDone(),
    mono.waitUntilDone(),
    serifItalic.waitUntilDone(),
  ]);
};
