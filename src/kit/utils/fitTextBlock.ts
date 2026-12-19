import { fitText, measureText } from "@remotion/layout-utils";

export type FitWrappedOptions = {
  text: string;
  fontFamily: string;
  fontWeight?: string | number;
  maxWidth: number;
  maxHeight: number;
  maxFontSize: number;
  minFontSize: number;
  lineHeightRatio?: number;
  letterSpacing?: string;
};

export type FitWrappedResult = {
  fontSize: number;
  lineHeight: number;
  lineCount: number;
};

function countWrappedLines(
  text: string,
  fontFamily: string,
  fontSize: number,
  fontWeight: string | number,
  maxWidth: number,
  letterSpacing?: string,
): number {
  const paragraphs = text.split("\n");
  let totalLines = 0;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      totalLines += 1;
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      const width = measureText({
        text: candidate,
        fontFamily,
        fontSize,
        fontWeight: String(fontWeight),
        letterSpacing,
      }).width;

      if (width <= maxWidth) {
        currentLine = candidate;
      } else if (!currentLine) {
        // Single long token exceeds maxWidth; estimate wrapped lines
        const wordWidth = measureText({
          text: word,
          fontFamily,
          fontSize,
          fontWeight: String(fontWeight),
          letterSpacing,
        }).width;
        totalLines += Math.max(1, Math.ceil(wordWidth / Math.max(1, maxWidth)));
        currentLine = "";
      } else {
        totalLines += 1;
        const wordWidth = measureText({
          text: word,
          fontFamily,
          fontSize,
          fontWeight: String(fontWeight),
          letterSpacing,
        }).width;
        if (wordWidth > maxWidth) {
          totalLines += Math.max(
            0,
            Math.ceil(wordWidth / Math.max(1, maxWidth)) - 1,
          );
          currentLine = "";
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      totalLines += 1;
    }
  }

  return Math.max(1, totalLines);
}

/** Headline words for word-by-word layout; with 3+ words the last two are one token so the last line is never a single word. */
export function headlineWords(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 3) return words;
  return [...words.slice(0, -2), `${words.at(-2)}\u00a0${words.at(-1)}`];
}

export function fitWrappedText(options: FitWrappedOptions): FitWrappedResult {
  const {
    text,
    fontFamily,
    fontWeight = "600",
    maxWidth,
    maxHeight,
    maxFontSize,
    minFontSize,
    lineHeightRatio = 1.2,
    letterSpacing,
  } = options;

  const clean = text.trim() || " ";
  const floorSize = Math.max(14, minFontSize);

  for (let size = maxFontSize; size >= floorSize; size -= 2) {
    const lineCount = countWrappedLines(
      clean,
      fontFamily,
      size,
      fontWeight,
      maxWidth,
      letterSpacing,
    );
    const lineHeight = Math.round(size * lineHeightRatio);
    if (lineCount * lineHeight <= maxHeight) {
      return { fontSize: size, lineHeight, lineCount };
    }
  }

  // Fallback shrink below minFontSize if extremely long text
  for (let size = floorSize - 2; size >= 14; size -= 2) {
    const lineCount = countWrappedLines(
      clean,
      fontFamily,
      size,
      fontWeight,
      maxWidth,
      letterSpacing,
    );
    const lineHeight = Math.round(size * lineHeightRatio);
    if (lineCount * lineHeight <= maxHeight) {
      return { fontSize: size, lineHeight, lineCount };
    }
  }

  return {
    fontSize: 14,
    lineHeight: Math.round(14 * lineHeightRatio),
    lineCount: countWrappedLines(
      clean,
      fontFamily,
      14,
      fontWeight,
      maxWidth,
      letterSpacing,
    ),
  };
}

export function fitSingleLineFontSize(options: {
  text: string;
  fontFamily: string;
  fontWeight?: string | number;
  maxWidth: number;
  maxFontSize: number;
  minFontSize: number;
  letterSpacing?: string;
}): number {
  const {
    text,
    fontFamily,
    fontWeight = "700",
    maxWidth,
    maxFontSize,
    minFontSize,
    letterSpacing,
  } = options;

  const clean = text.trim() || " ";
  const { fontSize } = fitText({
    text: clean,
    withinWidth: maxWidth,
    fontFamily,
    fontWeight: String(fontWeight),
    letterSpacing,
  });

  return Math.max(minFontSize, Math.min(maxFontSize, Math.floor(fontSize)));
}

export function fitMonospaceLinesFontSize(options: {
  lines: string[];
  fontFamily: string;
  fontWeight?: string | number;
  maxWidth: number;
  maxHeight: number;
  maxFontSize: number;
  minFontSize: number;
  lineHeightRatio?: number;
  rowPaddingY?: number;
}): { fontSize: number; lineHeight: number } {
  const {
    lines,
    fontFamily,
    fontWeight = "500",
    maxWidth,
    maxHeight,
    maxFontSize,
    minFontSize,
    lineHeightRatio = 1.4,
    rowPaddingY = 0,
  } = options;

  const safeLines = lines.length > 0 ? lines : [" "];

  for (let size = maxFontSize; size >= Math.max(12, minFontSize); size -= 1) {
    const lineHeight = Math.round(size * lineHeightRatio);
    let totalVisualLines = 0;

    for (const line of safeLines) {
      const w = measureText({
        text: line || " ",
        fontFamily,
        fontSize: size,
        fontWeight: String(fontWeight),
      }).width;
      const wrapped = Math.max(1, Math.ceil(w / Math.max(1, maxWidth)));
      totalVisualLines += wrapped;
    }

    const totalHeight =
      totalVisualLines * lineHeight + safeLines.length * rowPaddingY;

    if (totalHeight <= maxHeight) {
      return { fontSize: size, lineHeight };
    }
  }

  return {
    fontSize: 13,
    lineHeight: Math.round(13 * lineHeightRatio),
  };
}
