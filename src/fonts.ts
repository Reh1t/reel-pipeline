import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
});

const mono = loadJetBrainsMono("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

export const INTER_FONT = inter.fontFamily;
export const MONO_FONT = mono.fontFamily;

export const waitForFonts = async (): Promise<void> => {
  await Promise.all([inter.waitUntilDone(), mono.waitUntilDone()]);
};
