// NollaFrame charcoal kit: SVG sources + PNG exports (Chrome headless). node brand/make-kit.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { findBrowser } from "../scripts/research/local-browser.mjs";

const OUT = path.resolve("brand");
const C = { ink: "#111111", charcoal: "#2B2B2B", graphite: "#4A4A4A", ash: "#8A8A8A", mist: "#EDEDED", paper: "#FFFFFF", night: "#141414" };
const TOP = "M 20 74 L 29.5 36 C 32.2 25.2 41.5 20 53 20 L 85 20";
const BOT = "M 100 46 L 90.5 84 C 87.8 94.8 78.5 100 67 100 L 35 100";
const font = fs.readFileSync("public/fonts/Nunito-normal-font").toString("base64");
const FONT_CSS = `@font-face{font-family:NF;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:200 1000}`;

const mark = (color, x, y, size, sw = 12) =>
  `<g transform="translate(${x} ${y}) scale(${size / 120})" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="${TOP}"/><path d="${BOT}"/></g>`;
const word = (color, x, y, px) =>
  `<text x="${x}" y="${y}" fill="${color}" font-family="NF, Nunito, 'Varela Round', 'Arial Rounded MT Bold', sans-serif" font-size="${px}" font-weight="800" letter-spacing="${-px * 0.02}">NollaFrame</text>`;
const svg = (w, h, body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>${FONT_CSS}</style>${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ""}${body}</svg>`;

// Profile photo: the mark fits the circle crop every platform applies (mark reaches ~53/60 of its box radius).
const pfp = (bg, fg) => svg(1080, 1080, mark(fg, 540 - 340, 540 - 340, 680), bg);
// Profile photo with the wordmark under the mark, both inside the circle crop.
const wordCentered = (color, y, px) =>
  `<text x="540" y="${y}" text-anchor="middle" fill="${color}" font-family="NF, Nunito, 'Varela Round', 'Arial Rounded MT Bold', sans-serif" font-size="${px}" font-weight="800" letter-spacing="${-px * 0.02}">NollaFrame</text>`;
const pfpWord = (bg, fg) => svg(1080, 1080, mark(fg, 540 - 180, 262, 360) + wordCentered(fg, 776, 118), bg);
const files = {
  "pfp-wordmark-light.svg": pfpWord(C.paper, C.ink),
  "pfp-wordmark-dark.svg": pfpWord(C.night, C.paper),
  "nollaframe-mark-ink.svg": svg(120, 120, mark(C.ink, 0, 0, 120)),
  "nollaframe-mark-white.svg": svg(120, 120, mark(C.paper, 0, 0, 120)),
  "nollaframe-mark-16px.svg": svg(16, 16, mark(C.ink, 0, 0, 16, 13.5)),
  "nollaframe-lockup-light.svg": svg(840, 200, mark(C.ink, 40, 40, 120) + word(C.ink, 188, 128, 76), C.paper),
  "nollaframe-lockup-ink.svg": svg(840, 200, mark(C.ink, 40, 40, 120) + word(C.ink, 188, 128, 76)),
  "nollaframe-lockup-dark.svg": svg(840, 200, mark(C.paper, 40, 40, 120) + word(C.paper, 188, 128, 76), C.night),
  "pfp-light.svg": pfp(C.paper, C.ink),
  "pfp-dark.svg": pfp(C.night, C.paper),
  // X header 1500x500: the left ~400px sits under the avatar on desktop, so the lockup is centred-right.
  "x-header.svg": svg(1500, 500, mark(C.ink, 700, 190, 120) + word(C.ink, 848, 278, 76) +
    `<text x="704" y="360" fill="${C.graphite}" font-family="NF, Nunito, sans-serif" font-size="30" font-weight="600">Local launch videos. Open source. $0.</text>`, C.paper),
  "app-icon.svg": svg(512, 512, `<rect x="0" y="0" width="512" height="512" rx="112" fill="${C.paper}"/>` + mark(C.ink, 106, 106, 300), null),
};
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), body);

const chrome = findBrowser();
for (const name of Object.keys(files)) {
  const m = /width="(\d+)" height="(\d+)"/.exec(files[name]);
  let [w, h] = [Number(m[1]), Number(m[2])];
  const scale = w < 200 ? 512 / w : 1;
  const html = path.join(OUT, "_tmp.html");
  fs.writeFileSync(html, `<html><body style="margin:0;background:transparent"><img src="${name}" width="${w * scale}" height="${h * scale}"></body></html>`);
  // the <img> path doesn't load @font-face data URIs in all Chrome builds; inline the svg instead
  fs.writeFileSync(html, `<html><body style="margin:0;background:transparent"><div style="width:${w * scale}px;height:${h * scale}px">${files[name].replace(/width="\d+" height="\d+"/, `width="${w * scale}" height="${h * scale}"`)}</div></body></html>`);
  execFileSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000", `--window-size=${w * scale},${h * scale}`, `--screenshot=${path.join(OUT, name.replace(".svg", ".png"))}`, html], { stdio: "ignore" });
  fs.rmSync(html);
}
fs.writeFileSync(path.join(OUT, "tokens.json"), JSON.stringify({ name: "NollaFrame", colors: C, mark: { viewBox: "0 0 120 120", paths: [TOP, BOT], strokeWidth: 12 }, wordmark: { font: "Nunito", weight: 800, letterSpacingEm: -0.02 } }, null, 2));
console.log("ok", Object.keys(files).length);
