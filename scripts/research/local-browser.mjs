/**
 * Local product research with the Chrome / Edge already installed on this machine.
 *
 * Replaces the Jina reader (r.jina.ai), a cloud service, so script research stays local:
 * the browser loads the product's own pages, nothing else is contacted. For each URL it writes
 * dom.html, text.txt, hero.png and brief.json to the research folder and returns a text brief.
 *
 * Browser: $CHROME_PATH, else the usual Chrome / Edge / Chromium install paths.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium", // Ubuntu's Chromium is a snap
  "/usr/bin/microsoft-edge",
];

export function findBrowser(exists = fs.existsSync) {
  return CANDIDATES.find((p) => p && exists(p)) ?? null;
}

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  bull: "•",
  times: "×",
  rarr: "→",
  larr: "←",
};

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const cp =
        e[1] === "x" || e[1] === "X"
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const stripTags = (s) =>
  decodeEntities(s.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

function meta(html, key) {
  const re = new RegExp(
    `<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${key}["']`,
    "i",
  );
  const m = html.match(re);
  return m ? decodeEntities(m[1] ?? m[2] ?? "").trim() : "";
}

// Endings many owners share: country ones (acme.co.uk) and hosts that give every project a subdomain.
// shortcut: the common ones, not the whole Public Suffix List; add an ending here when a product uses it.
const SHARED_ENDING =
  /^(?:(?:co|com|net|org|gov|edu|ac|or|ne)\.[a-z]{2}|vercel\.app|netlify\.app|github\.io|gitlab\.io|pages\.dev|workers\.dev|web\.app|firebaseapp\.com|herokuapp\.com|onrender\.com|fly\.dev|webflow\.io|framer\.website|framer\.app|carrd\.co|notion\.site|wixsite\.com|myshopify\.com|blogspot\.com)$/;

/** Is `url` on the product's own site (its domain or any subdomain of it), judged by the page at `base`? */
export function sameSite(url, base) {
  try {
    const labels = new URL(base).hostname.replace(/^www\./, "").split(".");
    const shared = SHARED_ENDING.test(labels.slice(-2).join("."));
    const root = labels.slice(shared ? -3 : -2).join(".");
    const { hostname, protocol } = new URL(url);
    return (
      /^https?:$/.test(protocol) &&
      (hostname === root || hostname.endsWith(`.${root}`))
    );
  } catch {
    return false;
  }
}

/** Pure HTML → { title, description, themeColor, icons, headings, links, text }. Exported for tests. */
export function extractPage(html, baseUrl) {
  const title = stripTags(
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "",
  );
  const description = meta(html, "description") || meta(html, "og:description");
  const themeColor = meta(html, "theme-color");
  const abs = (href) => {
    try {
      return new URL(decodeEntities(href), baseUrl).href;
    } catch {
      return null;
    }
  };
  const icons = [
    ...[
      ...html.matchAll(
        /<link[^>]+rel=["'][^"']*(?:icon|mask-icon)[^"']*["'][^>]*>/gi,
      ),
    ].map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1]),
    meta(html, "og:image"),
  ]
    .filter(Boolean)
    .map(abs)
    .filter(Boolean);

  const body = html
    .replace(/<head[\s\S]*?<\/head>/i, " ")
    .replace(
      /<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi,
      " ",
    )
    .replace(/<!--[\s\S]*?-->/g, " ");
  const headings = [...body.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)]
    .map((m) => ({ level: Number(m[1]), text: stripTags(m[2]) }))
    .filter((h) => h.text);

  // Same-site links (URL without #fragment + link text), so research can follow docs, pricing, FAQ…
  // "Same site" includes subdomains of the product's domain (docs.example.com).
  const linkSeen = new Set();
  const links = [
    ...body.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi),
  ]
    .map((m) => {
      const url = abs(m[1]);
      return {
        url: url ? url.split("#")[0] : null,
        text: stripTags(m[2]).slice(0, 80),
      };
    })
    .filter((l) => {
      if (!l.url || !sameSite(l.url, baseUrl) || linkSeen.has(l.url))
        return false;
      linkSeen.add(l.url);
      return true;
    });

  const seen = new Set();
  const lines = decodeEntities(
    body
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(
        /<\/(p|div|li|h[1-6]|section|article|header|footer|tr|button|figcaption)>/gi,
        "\n",
      )
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => {
      if (l.length < 2 || seen.has(l)) return false;
      seen.add(l);
      return true;
    });
  return {
    title,
    description,
    themeColor,
    icons: [...new Set(icons)],
    headings,
    links,
    text: lines.join("\n"),
  };
}

/**
 * One headless browser run in a fresh, throwaway profile. Returns stdout ("" when the page
 * failed to load; Chrome still exits 0 then and prints "Page load failed" on stderr).
 */
async function browse(browser, url, extra, timeoutMs) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "reel-research-"));
  try {
    const { stdout, stderr } = await run(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--hide-scrollbars",
        "--mute-audio",
        `--user-data-dir=${profile}`,
        // Fixed wait, then dump: --virtual-time-budget never settles on pages with endless animations.
        "--timeout=8000",
        "--window-size=1440,900",
        ...extra,
        url,
      ],
      { maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, windowsHide: true },
    );
    const failed = String(stderr).match(/Page load failed: (\S+)/);
    if (failed)
      process.stderr.write(`[research]   load failed: ${failed[1]}\n`);
    return stdout;
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

// Network glitches differ by site: some drop HTTP/3 now and then (ERR_QUIC_PROTOCOL_ERROR), others
// reset plain HTTPS from headless browsers (ERR_CONNECTION_RESET) and only answer over HTTP/3.
// So: two normal tries, then one with QUIC off.
const ATTEMPTS = [[], [], ["--disable-quic"]];

/**
 * Load `url` in a local headless browser and return a brief of at most `maxChars` characters
 * ("" on failure). Artifacts go to `outDir` when given.
 */
export async function researchUrl(url, opts = {}) {
  return (await researchPage(url, opts)).brief;
}

/** Like researchUrl, but returns { brief, page } (page = extractPage output, null on failure). */
export async function researchPage(
  url,
  {
    label = "page",
    outDir = "",
    maxChars = 3000,
    timeoutMs = 45_000,
    screenshot = true,
  } = {},
) {
  const none = { brief: "", page: null };
  if (!url) return none;
  const browser = findBrowser();
  if (!browser) {
    process.stderr.write(
      "[research] WARN: no Chrome/Edge/Chromium found (set CHROME_PATH); skipping research\n",
    );
    return none;
  }
  process.stderr.write(
    `[research] Loading ${label} in local headless browser: ${url}\n`,
  );
  try {
    let html = "";
    let used = [];
    for (const extra of ATTEMPTS) {
      html = await browse(browser, url, [...extra, "--dump-dom"], timeoutMs);
      used = extra;
      if (html.length >= 200) break;
    }
    if (html.length < 200)
      throw new Error(`empty page after ${ATTEMPTS.length} attempts`);
    const page = extractPage(html, url);

    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, "dom.html"), html);
      fs.writeFileSync(path.join(outDir, "text.txt"), page.text);
      const shot = path.resolve(outDir, "hero.png");
      for (const extra of screenshot ? [used, ...ATTEMPTS] : []) {
        fs.rmSync(shot, { force: true });
        await browse(
          browser,
          url,
          [...extra, `--screenshot=${shot}`],
          timeoutMs,
        ).catch(() => "");
        if (fs.existsSync(shot) && fs.statSync(shot).size > 20_000) break;
      }
      if (screenshot && !fs.existsSync(shot))
        process.stderr.write("[research] WARN: hero screenshot failed\n");
      const { text, ...rest } = page;
      fs.writeFileSync(
        path.join(outDir, "brief.json"),
        JSON.stringify(
          {
            url,
            fetchedAt: new Date().toISOString(),
            browser: path.basename(browser),
            ...rest,
            textChars: text.length,
          },
          null,
          2,
        ),
      );
      process.stderr.write(`[research] Saved ${label} research to ${outDir}\n`);
    }

    const brief = [
      page.title && `Title: ${page.title}`,
      page.description && `Description: ${page.description}`,
      page.headings.length &&
        `Headings:\n${page.headings.map((h) => `${"#".repeat(h.level)} ${h.text}`).join("\n")}`,
      `Page text:\n${page.text}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    return { brief: brief.slice(0, maxChars).trim(), page };
  } catch (err) {
    process.stderr.write(
      `[research] WARN: Could not load ${url}: ${err.message}\n`,
    );
    return none;
  }
}
