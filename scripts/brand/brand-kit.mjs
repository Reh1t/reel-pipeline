#!/usr/bin/env node
/**
 * Brand kit for the product IN a video (not for this project): name, logo, colours and fonts,
 * gathered from the product's own website and/or files you give, into public/brands/<key>/.
 *
 *   node scripts/brand/brand-kit.mjs --name "Acme" --url https://acme.example
 *   node scripts/brand/brand-kit.mjs --project <slug>                  (uses the studio project's research)
 *   node scripts/brand/brand-kit.mjs --name "Acme" --logo icon.png --images out/recordings/*.png
 *
 * Overrides (win over anything found): --logo <svg|png>, --colors "#accent,#ink,#background",
 * --font "Heading Font[,Body Font]", --images <screens...> (app screens, screenshots),
 * --wordmark (the logo spells the product's name: cards show it alone).
 * --full-color (draw the logo in its own colours, e.g. an app icon; default is a one-colour mask).
 *
 * Writes brand.json, logo.svg or logo.png, and review.png: look at review.png before using the kit.
 * Only the product's own site is contacted (same domain and its subdomains). Use it for products you
 * make or may show; the kit stays in public/brands/, which git ignores except for the demo brands.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isStorePage } from "./store-page.mjs";
import {
  decodeEntities,
  findBrowser,
  researchPage,
  sameSite,
} from "../research/local-browser.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const PY =
  [
    path.join(ROOT, ".venv", "Scripts", "python.exe"),
    path.join(ROOT, ".venv", "bin", "python"),
  ].find((p) => fs.existsSync(p)) || "python";

/** Fonts the renderer ships (public/fonts). A brand font we don't have maps to the closest of these. */
export const BUNDLED_FONTS = [
  "Inter",
  "Plus Jakarta Sans",
  "Nunito",
  "Varela Round",
  "Instrument Serif",
  "JetBrains Mono",
];
const NOT_BRAND_FONTS =
  /^(inherit|initial|unset|sans-serif|serif|monospace|cursive|system-ui|ui-[\w-]+|-apple-system|blinkmacsystemfont|segoe ui( \w+)?|roboto|helvetica( neue)?|arial|noto \w+.*|apple color emoji|.*emoji|font ?awesome.*|material (icons|symbols).*|icomoon|var\(.*)$/i;

export const brandKey = (name) =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// ---- colours -------------------------------------------------------------------------------------
export function parseColor(raw) {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  let m = /^#([0-9a-f]{3,4})$/.exec(s);
  if (m)
    return m[1]
      .slice(0, 3)
      .split("")
      .map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s);
  if (m)
    return [m[1], m[2], m[3]].map((v) => Math.min(255, Math.round(Number(v))));
  return null;
}
export const toHex = (rgb) =>
  `#${rgb
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
export function hsl([r, g, b]) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const light = (max + min) / 2;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
  return { sat, light };
}
/** A colour that reads as a brand colour: not grey, not near white or black. */
export const isVivid = (hex) => {
  const c = parseColor(hex);
  if (!c) return false;
  const { sat, light } = hsl(c);
  return sat >= 0.28 && light >= 0.18 && light <= 0.82;
};
const dist = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

/** Colours a site declares: brand-named CSS variables first, then every colour by how often it's used. */
export function cssColors(css) {
  const named = [];
  for (const m of css.matchAll(
    /--([\w-]*(?:primary|brand|accent|main|highlight|cta)[\w-]*)\s*:\s*(#[0-9a-f]{3,8}\b|rgba?\([^)]*\))/gi,
  )) {
    const c = parseColor(m[2]);
    if (c) named.push({ hex: toHex(c), from: `--${m[1]}` });
  }
  const counts = new Map();
  for (const m of css.matchAll(
    /(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\))/gi,
  )) {
    const c = parseColor(m[1]);
    if (c) counts.set(toHex(c), (counts.get(toHex(c)) || 0) + 1);
  }
  const used = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([hex, n]) => ({ hex, n }));
  return { named, used };
}

/** Fonts a site uses, most used first, without system stacks and icon fonts. */
export function cssFonts(css, html = "") {
  const counts = new Map();
  const add = (name, w = 1) => {
    const n = decodeEntities(String(name)).replace(/["']/g, "").trim();
    if (n && !NOT_BRAND_FONTS.test(n) && n.length < 40)
      counts.set(n, (counts.get(n) || 0) + w);
  };
  for (const m of css.matchAll(/font-family\s*:\s*([^;}{]+)/gi))
    add(m[1].split(",")[0]);
  for (const m of html.matchAll(
    /fonts\.googleapis\.com\/css2?\?([^"'\s>]+)/gi,
  )) {
    for (const f of decodeEntities(m[1]).matchAll(/family=([^:&]+)/g))
      add(decodeURIComponent(f[1].replace(/\+/g, " ")), 3);
  }
  // Next.js and similar name their font classes after the family: __Inter_abc123 → Inter.
  for (const m of css.matchAll(
    /font-family\s*:\s*["']?__([A-Z][A-Za-z_]+?)_[0-9a-f]{4,}/g,
  ))
    add(m[1].replace(/_/g, " "), 2);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
}

/** The bundled font closest in feel to a brand font. */
export function closestFont(name) {
  const n = String(name || "");
  const exact = BUNDLED_FONTS.find((f) => f.toLowerCase() === n.toLowerCase());
  if (exact) return exact;
  if (/mono|code|consol|courier/i.test(n)) return "JetBrains Mono";
  if (
    /serif|garamond|playfair|georgia|times|merriweather|lora|libre baskerville|crimson|fraunces|dm serif|cormorant/i.test(
      n,
    ) &&
    !/sans/i.test(n)
  )
    return "Instrument Serif";
  if (
    /nunito|varela|quicksand|rounded|comfortaa|fredoka|baloo|poppins/i.test(n)
  )
    return "Nunito";
  if (
    /jakarta|manrope|outfit|sora|urbanist|general sans|satoshi|cabinet|clash/i.test(
      n,
    )
  )
    return "Plus Jakarta Sans";
  return "Inter";
}

// ---- logo ----------------------------------------------------------------------------------------
/** Logo candidates in the page, best first: inline SVG in the home link/header, logo images, icons. */
export function logoCandidates(html, baseUrl) {
  const abs = (href) => {
    try {
      return new URL(decodeEntities(href), baseUrl).href;
    } catch {
      return null;
    }
  };
  const out = [];
  const svgOk = (svg) =>
    !/<use\b/i.test(svg) && /<(path|polygon|circle|rect|ellipse)\b/i.test(svg);
  const home =
    /<a\b[^>]*href=["'](?:\/|\.\/|https?:\/\/[^"'/]+\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(home)) {
    const svg = /<svg\b[\s\S]*?<\/svg>/i.exec(m[1])?.[0];
    if (svg && svgOk(svg))
      out.push({ kind: "svg", svg, from: "inline SVG in the home link" });
    const img = /<img\b[^>]*src=["']([^"']+)["'][^>]*>/i.exec(m[1]);
    if (img)
      out.push({
        kind: "url",
        url: abs(img[1]),
        from: "image in the home link",
      });
  }
  for (const m of html.matchAll(
    /<svg\b[^>]*(?:class|id|aria-label)=["'][^"']*logo[^"']*["'][\s\S]*?<\/svg>/gi,
  )) {
    if (svgOk(m[0]))
      out.push({ kind: "svg", svg: m[0], from: "inline SVG marked logo" });
  }
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (/logo/i.test(m[0])) {
      const src = /src=["']([^"']+)["']/i.exec(m[0])?.[1];
      if (src)
        out.push({ kind: "url", url: abs(src), from: "image marked logo" });
    }
  }
  const links = [
    ...html.matchAll(/<link\b[^>]*rel=["']([^"']*)["'][^>]*>/gi),
  ].map((m) => ({
    rel: m[1].toLowerCase(),
    href: /href=["']([^"']+)["']/i.exec(m[0])?.[1],
    tag: m[0],
  }));
  const icon = (test, from) =>
    links
      .filter((l) => l.href && test(l))
      .forEach((l) => out.push({ kind: "url", url: abs(l.href), from }));
  icon(
    (l) =>
      l.rel.includes("mask-icon") ||
      (l.rel.includes("icon") && /\.svg(\?|$)/i.test(l.href)),
    "SVG site icon",
  );
  icon(
    (l) => l.rel.includes("apple-touch-icon"),
    "app icon (apple-touch-icon)",
  );
  icon(
    (l) => l.rel.includes("icon") && !/\.svg(\?|$)/i.test(l.href),
    "site icon",
  );
  const seen = new Set();
  return out.filter((c) => {
    const k = c.kind === "svg" ? c.svg.slice(0, 200) : c.url;
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function svgAspect(svg) {
  const vb =
    /viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(
      svg,
    );
  if (vb) return Math.round((Number(vb[1]) / Number(vb[2])) * 10000) / 10000;
  const w = /\bwidth=["']([\d.]+)/i.exec(svg);
  const h = /\bheight=["']([\d.]+)/i.exec(svg);
  return w && h ? Math.round((Number(w[1]) / Number(h[1])) * 10000) / 10000 : 1;
}
const svgFills = (svg) =>
  [
    ...svg.matchAll(
      /(?:fill|stroke|stop-color)\s*[=:]\s*["']?(#[0-9a-f]{3,8}|rgba?\([^)]*\))/gi,
    ),
  ]
    .map((m) => parseColor(m[1]))
    .filter(Boolean)
    .map(toHex);

async function fetchSameSite(url, base, { text = false } = {}) {
  if (!url) return null;
  if (url.startsWith("data:")) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url);
    if (!m) return null;
    const buf = m[2]
      ? Buffer.from(m[3], "base64")
      : Buffer.from(decodeURIComponent(m[3]));
    return { type: m[1], body: text ? buf.toString("utf8") : buf };
  }
  if (!sameSite(url, base)) return null;
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      redirect: "follow",
    });
    if (!r.ok) return null;
    const type = r.headers.get("content-type") || "";
    const body = text ? await r.text() : Buffer.from(await r.arrayBuffer());
    return body.length > 4 * 1024 * 1024 ? null : { type, body };
  } catch {
    return null;
  }
}

function py(...args) {
  const r = spawnSync(
    PY,
    ["-I", path.join(ROOT, "scripts", "brand", "pixels.py"), ...args],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (r.status !== 0)
    throw new Error(
      `pixels.py ${args[0]} failed: ${(r.stderr || "").trim().slice(-300)}`,
    );
  return JSON.parse(r.stdout);
}

/**
 * Logos already in the kit's folder: the one the previous brand.json named (with the source it first came from), or,
 * when it names none, a logo.svg / logo.png someone put there. `mine` is true when it was the user's own file, which
 * beats the page's guesses; a logo the page gave last time only comes after them.
 */
function savedLogo(dir) {
  let prev = null;
  try {
    prev = JSON.parse(fs.readFileSync(path.join(dir, "brand.json"), "utf8"));
  } catch {
    // no kit yet, or not JSON: only files put in the folder by hand count
  }
  if (typeof prev?.logo === "string") {
    const file = path.join(dir, path.basename(prev.logo));
    if (!fs.existsSync(file)) return { list: [], mine: false };
    const from = prev.sources?.logo || `the kit's saved ${path.basename(file)}`;
    const list = [{ kind: "file", file, from, keyed: prev.sources?.logoKeyed }];
    return { list, mine: /^your file/.test(from) };
  }
  const list = ["logo.svg", "logo.png"]
    .map((f) => path.join(dir, f))
    .filter((f) => fs.existsSync(f))
    .map((file) => ({
      kind: "file",
      file,
      from: `your file ${path.basename(file)}`,
    }));
  return { list, mine: true };
}

/** Save the first usable logo. SVGs are kept as they are; pictures are cut out (pixels.py logo). */
async function saveLogo(cands, base, dir, notes) {
  for (const c of cands) {
    let svg = c.kind === "svg" ? c.svg : null;
    let buf = null;
    if (c.kind === "file") {
      if (/\.svg$/i.test(c.file)) svg = fs.readFileSync(c.file, "utf8");
      else buf = fs.readFileSync(c.file);
    } else if (c.kind === "url") {
      const got = await fetchSameSite(c.url, base);
      if (!got) continue;
      if (/svg/i.test(got.type) || /\.svg(\?|$)/i.test(c.url))
        svg = got.body.toString("utf8");
      else if (/image\/(png|webp|jpe?g)|octet-stream/i.test(got.type))
        buf = got.body;
      else continue;
    }
    if (svg) {
      if (!/xmlns=/.test(svg))
        svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      svg = svg.replace(
        /\s(class|style|aria-[\w-]+|data-[\w-]+)=["'][^"']*["']/gi,
        "",
      );
      fs.writeFileSync(path.join(dir, "logo.svg"), svg);
      return {
        file: "logo.svg",
        aspect: svgAspect(svg),
        colors: svgFills(svg),
        from: c.from,
      };
    }
    if (buf) {
      const tmp = path.join(
        os.tmpdir(),
        `brand-logo-${process.pid}${path.extname(c.file || "") || ".png"}`,
      );
      fs.writeFileSync(tmp, buf);
      try {
        const r = py("logo", tmp, path.join(dir, "logo.png"));
        if (!r.ok) {
          notes.push(`${c.from}: ${r.why}`);
          continue;
        }
        return {
          file: "logo.png",
          aspect: r.aspect,
          colors: r.colors.filter((x) => x.share >= 0.05).map((x) => x.hex),
          keyed: c.keyed ?? r.keyed, // a reused logo.png was keyed on the run that saved it
          from: c.from,
        };
      } catch (err) {
        notes.push(`${c.from}: ${err.message}`);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
  }
  return null;
}

/**
 * Choose the kit's colours. Priority: your --colors, the site's brand variables and theme-color,
 * the logo's own colours, then what the site and screens use most. No vivid colour anywhere means a
 * monochrome brand: the accent is its ink.
 */
export function pickColors({
  given = [],
  named = [],
  theme = "",
  logo = [],
  used = [],
  screens = [],
}) {
  const pool = [
    ...given.map((hex) => ({ hex, from: "you" })),
    ...named.map((c) => ({ hex: c.hex, from: `site CSS ${c.from}` })),
    ...(theme ? [{ hex: theme, from: "site theme-color" }] : []),
    ...logo.map((hex) => ({ hex, from: "logo" })),
    ...used
      .slice(0, 30)
      .map((c) => ({ hex: c.hex, from: "site CSS (most used)" })),
    ...screens.map((c) => ({ hex: c.hex, from: "screens" })),
  ].filter((c) => parseColor(c.hex));
  const accent =
    given[0] && parseColor(given[0])
      ? { hex: toHex(parseColor(given[0])), from: "you" }
      : pool.find((c) => isVivid(c.hex));
  const light = (c) => hsl(parseColor(c.hex)).light;
  const ink = (given[1] && { hex: given[1], from: "you" }) ||
    pool.find((c) => light(c) < 0.2) || { hex: "#111111", from: "default" };
  const background = (given[2] && { hex: given[2], from: "you" }) ||
    screens.find((c) => light(c) > 0.9) || { hex: "#FFFFFF", from: "default" };
  const palette = [];
  for (const c of pool) {
    const rgb = parseColor(c.hex);
    if (
      palette.length < 6 &&
      !palette.some((p) => dist(parseColor(p), rgb) < 40)
    )
      palette.push(toHex(rgb));
  }
  const fmt = (c) => ({ hex: toHex(parseColor(c.hex)), from: c.from });
  return {
    accent: accent ? fmt(accent) : fmt(ink),
    ink: fmt(ink),
    background: fmt(background),
    palette,
    mono: !accent,
  };
}

/** The project's research screenshot of the product page, unless that page is a store listing (the store's colours). */
export function projectHero(dir, url) {
  const hero = path.join(dir, "research", "p1", "hero.png");
  return !isStorePage(url) && fs.existsSync(hero) ? [hero] : [];
}

/** Build the kit. Returns the brand.json object (also written to public/brands/<key>/brand.json). */
export async function makeBrandKit({
  name,
  url = "",
  dom = "",
  logo = "",
  colors = [],
  fonts = [],
  images = [],
  outDir = "",
  wordmark = false,
  fullColor = false,
}) {
  if (!name) throw new Error("--name is required (or --project <slug>)");
  const key = brandKey(name);
  const dir = outDir || path.join(ROOT, "public", "brands", key);
  fs.mkdirSync(dir, { recursive: true });
  const notes = [];
  let html = dom;
  // The site research is working material: out/, never public/ (which the renderer serves).
  const siteDir = path.join(ROOT, "out", "brands", key);
  if (isStorePage(url)) {
    notes.push(
      "the product URL is an app-store listing: its colours, fonts and logo are the store's, so none are taken from it. Give --logo and --colors, or the product's own website.",
    );
    url = "";
    html = "";
  }
  if (url && !html) {
    const r = await researchPage(url, {
      label: `${name} brand`,
      outDir: siteDir,
      screenshot: true,
    });
    if (r.page) html = fs.readFileSync(path.join(siteDir, "dom.html"), "utf8");
    else notes.push(`could not load ${url}`);
    if (fs.existsSync(path.join(siteDir, "hero.png")))
      images = [path.join(siteDir, "hero.png"), ...images];
  }

  // CSS: inline <style> plus the site's own stylesheets (a few, same domain only).
  let css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join("\n");
  css += `\n${[...html.matchAll(/\sstyle=["']([^"']*)["']/gi)].map((m) => m[1]).join(";\n")}`;
  const sheets = [
    ...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi),
  ]
    .map((m) => /href=["']([^"']+)["']/i.exec(m[0])?.[1])
    .filter(Boolean);
  for (const href of sheets.slice(0, 8)) {
    let u = null;
    try {
      u = new URL(decodeEntities(href), url).href;
    } catch {
      continue;
    }
    const got = await fetchSameSite(u, url, { text: true });
    if (got) css += `\n${got.body}`;
  }
  const theme =
    /<meta[^>]+name=["']theme-color["'][^>]*content=["']([^"']+)["']/i.exec(
      html,
    )?.[1] || "";

  const saved = savedLogo(dir);
  const cands = [
    ...(logo
      ? [{ kind: "file", file: logo, from: `your file ${path.basename(logo)}` }]
      : []),
    // a hand-made mark in the kit's folder beats a guess from the page
    ...(fs.existsSync(path.join(dir, "logo-mark.svg"))
      ? [
          {
            kind: "file",
            file: path.join(dir, "logo-mark.svg"),
            from: "your file logo-mark.svg",
          },
        ]
      : []),
    ...(saved.mine ? saved.list : []),
    ...(html ? logoCandidates(html, url) : []),
    ...(saved.mine ? [] : saved.list), // a logo the page gave last time: only if the page gives none now
  ];
  const mark = await saveLogo(cands, url, dir, notes);
  if (!mark)
    notes.push(
      "no usable logo found: the video will show the name's initial. Give one with --logo (SVG, or PNG with transparency).",
    );

  const existing = images.filter((f) => fs.existsSync(f));
  const screens = existing.length
    ? py("palette", ...existing).colors.map((c) => ({
        hex: c.hex,
        from: "screens",
      }))
    : [];
  const { named, used } = cssColors(css);
  const picked = pickColors({
    given: colors,
    named,
    theme: parseColor(theme) ? toHex(parseColor(theme)) : "",
    logo: mark?.colors || [],
    used,
    screens,
  });

  const found = fonts.length ? fonts : cssFonts(css, html);
  // Code fonts (SF Mono, Fira Code…) style code samples, not the brand's text.
  const text = found.filter((f) => closestFont(f) !== "JetBrains Mono");
  const heading = text[0] || found[0] || "";
  const body = text[1] || heading;
  const kit = {
    name,
    key,
    logo: mark ? `brands/${key}/${mark.file}` : null,
    logoAspect: mark?.aspect ?? null,
    // The logo already spells the name (a wordmark), so cards show it alone, without the typed name.
    ...(wordmark && mark ? { logoKind: "wordmark" } : {}),
    // A full-colour logo (an app icon, an illustration) is drawn as it is, not as a one-colour mask.
    ...(fullColor && mark ? { logoStyle: "color" } : {}),
    colors: picked,
    fonts: {
      heading: { name: heading || "(none found)", use: closestFont(heading) },
      body: { name: body || "(none found)", use: closestFont(body) },
      found: found.slice(0, 8),
    },
    sources: {
      url: url || null,
      logo: mark?.from || null,
      logoKeyed: Boolean(mark?.keyed),
      images: existing.map((f) => path.relative(ROOT, f)),
    },
    notes,
    madeAt: new Date().toISOString(),
    note: "Made by scripts/brand/brand-kit.mjs. Check review.png; edit this file to correct anything.",
  };
  fs.writeFileSync(
    path.join(dir, "brand.json"),
    `${JSON.stringify(kit, null, 2)}\n`,
  );
  try {
    reviewSheet(kit, dir);
  } catch (err) {
    notes.push(`review.png skipped: ${err.message}`);
  }
  return kit;
}

/** review.png: the logo on light and dark, the colours with where each came from, the fonts. */
function reviewSheet(kit, dir) {
  const chrome = findBrowser();
  if (!chrome) throw new Error("no Chrome/Edge found");
  const logoUrl = kit.logo
    ? pathToFileURL(path.join(ROOT, "public", kit.logo)).href
    : "";
  const swatch = (label, c) =>
    `<div class="sw"><i style="background:${c.hex}"></i><b>${label}</b><span>${c.hex}</span><em>${c.from}</em></div>`;
  const htmlDoc = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;width:1200px;height:760px;font:16px Inter,Segoe UI,sans-serif;background:#fff;color:#111}
    h1{font-size:30px;margin:28px 40px 6px} p{margin:0 40px 18px;color:#555}
    .logos{display:flex;gap:20px;margin:0 40px} .logos>div{flex:1;height:180px;display:flex;align-items:center;justify-content:center;border-radius:14px;border:1px solid #ddd}
    .logos img{max-width:70%;max-height:120px} .chk{background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px} .dark{background:#141414}
    .m{width:240px;height:120px;background:var(--c);-webkit-mask-image:url("${logoUrl}");-webkit-mask-size:contain;-webkit-mask-repeat:no-repeat;-webkit-mask-position:center}
    .row{display:flex;gap:16px;margin:22px 40px} .sw{flex:1;border:1px solid #ddd;border-radius:12px;padding:12px}
    .sw i{display:block;height:54px;border-radius:8px;margin-bottom:8px;border:1px solid #0001} .sw b,.sw span,.sw em{display:block} .sw em{color:#777;font-size:13px}
    .pal{display:flex;gap:8px;margin:0 40px} .pal i{width:60px;height:28px;border-radius:6px;border:1px solid #0001}
    .fonts{margin:20px 40px;color:#333}</style>
    <h1>${kit.name}: brand kit</h1><p>Check every item. Wrong? Edit public/brands/${kit.key}/brand.json, or re-run with --logo / --colors / --font.</p>
    <div class="logos">${kit.logo ? `<div class="chk"><img src="${logoUrl}"></div><div><div class="m" style="--c:${kit.colors.accent.hex}"></div></div><div class="dark"><div class="m" style="--c:#fff"></div></div>` : "<div>No logo found: the video shows the initial instead</div>"}</div>
    <div class="row">${swatch("Accent", kit.colors.accent)}${swatch("Ink", kit.colors.ink)}${swatch("Background", kit.colors.background)}</div>
    <div class="pal">${kit.colors.palette.map((h) => `<i style="background:${h}" title="${h}"></i>`).join("")}</div>
    <div class="fonts">Heading font: <b>${kit.fonts.heading.name}</b> → renders as ${kit.fonts.heading.use} · Body font: <b>${kit.fonts.body.name}</b> → ${kit.fonts.body.use}${kit.colors.mono ? " · Monochrome brand (no vivid colour found)" : ""}</div>`;
  const page = path.join(dir, ".review.html");
  fs.writeFileSync(page, htmlDoc);
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      "--window-size=1200,760",
      `--screenshot=${path.join(dir, "review.png")}`,
      pathToFileURL(page).href,
    ],
    { stdio: "ignore", timeout: 60_000 },
  );
  fs.rmSync(page, { force: true });
}

// ---- CLI -----------------------------------------------------------------------------------------
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const argv = process.argv.slice(2);
  const opts = { images: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--images")
      while (argv[i + 1] && !argv[i + 1].startsWith("--"))
        opts.images.push(argv[++i]);
    else if (a.startsWith("--"))
      opts[a.slice(2)] =
        argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
  }
  let { name, url = "", dom = "" } = opts;
  if (opts.project) {
    const { loadProject, projectDir } = await import("../studio/project.mjs");
    const { brandNameOf } = await import("../studio/compose.mjs");
    const p = loadProject(opts.project);
    const dir = projectDir(opts.project);
    name = name || brandNameOf(opts.project, dir);
    url = url || p.product?.url || "";
    const domFile = path.join(dir, "research", "p1", "dom.html");
    if (fs.existsSync(domFile)) dom = fs.readFileSync(domFile, "utf8");
    opts.images.unshift(...projectHero(dir, url));
  }
  if (!name) {
    console.log(
      fs
        .readFileSync(fileURLToPath(import.meta.url), "utf8")
        .split("*/")[0]
        .replace(/^#!.*\n\/\*\*\n?/, "")
        .replace(/^ \* ?/gm, ""),
    );
    process.exit(2);
  }
  const split = (v) =>
    typeof v === "string"
      ? v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  try {
    const kit = await makeBrandKit({
      name,
      url,
      dom,
      logo: typeof opts.logo === "string" ? opts.logo : "",
      colors: split(opts.colors),
      fonts: split(opts.font),
      images: opts.images,
      wordmark: Boolean(opts.wordmark),
      fullColor: Boolean(opts["full-color"]),
    });
    const dir = path.join("public", "brands", kit.key);
    console.log(`Brand kit for ${kit.name} -> ${dir}`);
    console.log(
      `  logo    ${kit.logo ? `${kit.logo} (${kit.sources.logo}${kit.sources.logoKeyed ? ", background removed" : ""})` : "none"}`,
    );
    console.log(
      `  accent  ${kit.colors.accent.hex} (${kit.colors.accent.from})${kit.colors.mono ? " - monochrome brand" : ""}`,
    );
    console.log(
      `  ink     ${kit.colors.ink.hex} · background ${kit.colors.background.hex}`,
    );
    console.log(
      `  fonts   ${kit.fonts.heading.name} -> ${kit.fonts.heading.use}; ${kit.fonts.body.name} -> ${kit.fonts.body.use}`,
    );
    for (const n of kit.notes) console.log(`  note    ${n}`);
    console.log(`Check ${path.join(dir, "review.png")} before using it.`);
  } catch (err) {
    console.error(`brand-kit: ${err.message}`);
    process.exit(1);
  }
}
