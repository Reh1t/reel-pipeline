/**
 * A studio project: one video, from the user's three inputs to an approved storyboard.
 *
 *   out/projects/<slug>/            (under out/, so third-party research never enters git)
 *     project.json                  intake: product (url / info), idea, reference (url / file)
 *     research/index.json           sources P1…Pn (+ U1 = the user's own product info) and the reference
 *     research/p1 … pN/             product pages: dom.html, text.txt, brief.json (+ hero.png for p1)
 *     research/reference/           reference video breakdown + reference.json (style only)
 *     storyboard.json               findings + story + scenes (what the user approves)
 *     feedback.json                 the user's change requests for the next draft
 *     approval.json                 { approvedAt, hash } — valid only while the storyboard is unchanged
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isStorePage } from "../brand/store-page.mjs";
import { researchPage } from "../research/local-browser.mjs";
import { storyboardHash } from "./storyboard.mjs";

const run = promisify(execFile);
export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const PROJECTS =
  process.env.STUDIO_PROJECTS_DIR || path.join(ROOT, "out", "projects");
const PY = fs.existsSync(path.join(ROOT, ".venv", "Scripts", "python.exe"))
  ? path.join(ROOT, ".venv", "Scripts", "python.exe")
  : path.join(ROOT, ".venv", "bin", "python");

export const projectDir = (slug) => path.join(PROJECTS, slug);
export const readJSON = (p, fallback = null) =>
  fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fallback;
/** Write to a temp file, then rename over the target: a crash mid-write never leaves a half-written file. */
export const writeJSON = (p, v) => {
  const text = `${JSON.stringify(v, null, 2)}\n`;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, p);
};

export function slugify(s) {
  return (
    String(s || "")
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0]
      .replace(/\.[a-z]{2,}$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "video"
  );
}

/** Step 1 — intake. Only the product (URL or info) is required. */
export function createProject({
  product,
  info = "",
  idea = "",
  reference = "",
  name = "",
  brand = "",
  voice = "",
  footage = "",
  stores = [],
  format = "",
  seconds = 0,
  footageVolume = 0,
  storyFormat = "",
}) {
  if (!product && !info)
    throw new Error(
      "Give the product: a website URL (--product) or a description (--info).",
    );
  product = String(product || "").trim();
  // "acme.com" or "acme.com/pricing", as people type a site; "Acme" and "A notes app." stay text.
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(product))
    product = `https://${product}`;
  const isUrl = /^https?:\/\//i.test(product);
  const slug = slugify(
    name ||
      (isUrl ? product : (product || info).split(/\s+/).slice(0, 3).join(" ")),
  );
  const dir = projectDir(slug);
  if (fs.existsSync(path.join(dir, "project.json")))
    throw new Error(
      `Project "${slug}" already exists (${dir}). Continue with "research ${slug}" and "draft ${slug}", or start again with another --name.`,
    );
  // reference.py runs in ROOT, so a relative path starts there.
  if (
    reference &&
    !/^https?:\/\//.test(reference) &&
    !fs.existsSync(path.resolve(ROOT, reference))
  )
    throw new Error(
      `No reference video at ${path.resolve(ROOT, reference)}. Check the path, or leave out --reference.`,
    );
  const project = {
    slug,
    createdAt: new Date().toISOString(),
    product: {
      url: isUrl ? product : "",
      info: isUrl ? info : [product, info].filter(Boolean).join("\n"),
    },
    idea,
    reference: reference || "",
    ...(brand ? { brand } : {}),
    ...(voice ? { voice } : {}),
    ...(footage ? { footage } : {}),
    ...(stores.length ? { stores } : {}),
    ...(format ? { format } : {}),
    ...(seconds ? { seconds } : {}),
    ...(footageVolume ? { footageVolume } : {}),
    ...(storyFormat ? { storyFormat } : {}),
  };
  writeJSON(path.join(dir, "project.json"), project);
  return project;
}

export function loadProject(slug) {
  const p = readJSON(path.join(projectDir(slug), "project.json"));
  if (!p)
    throw new Error(
      `No project "${slug}". Create it with: node scripts/studio.mjs new --product <url>`,
    );
  return p;
}

// Whole words at the start of a subdomain or path part: "/press", "/privacy-policy", "status.acme.com",
// never "/compression" or "/designing".
const SKIP =
  /(?:^|[/.])(?:privacy|terms|cookies?|legal|log[-_]?in|sign[-_]?in|register|sign[-_]?up|careers|jobs|status|press(?:room|kit)?|investors?)(?![a-z0-9])|\/blog\/.|\/course\/|\.(png|jpe?g|svg|pdf|zip|xml|md)$/i;
const WANT = [
  [/feature|product|how-it-works|platform|solution/i, 4],
  [/docs?\/?$|documentation|getting-started|quickstart|introduction/i, 4],
  [/about/i, 3],
  [/faq|questions/i, 3],
  [/pricing|plans/i, 3],
  [/use-?cases|customers|case-stud/i, 2],
  [/security|trust/i, 2],
  [/\/docs?\/./i, 1.5], // docs sub-pages usually explain one feature each (branches, sync…)
  [/changelog|release/i, 1],
];

/** A link's subdomain and path, without the site's own name: acmepress.io is not a press page. */
const pageOf = (url) => {
  const { hostname, pathname } = new URL(url);
  return `${hostname.split(".").slice(0, -2).join(".")}${pathname}`;
};

/** Pick up to `max` same-site pages worth reading after the home page. Exported for tests. */
export function pickPages(links, homeUrl, max = 4) {
  // A store listing links to the store's own pages (gift cards, help), never the product's.
  if (isStorePage(homeUrl)) return [];
  const home = homeUrl.replace(/\/$/, "");
  return links
    .filter(
      (l) => l.url.replace(/\/$/, "") !== home && !SKIP.test(pageOf(l.url)),
    )
    .map((l) => {
      // Link text counts only when it's a short nav label ("About", "Docs"), not a sentence that
      // merely contains the word ("Read about access keys.").
      const navText = l.text.split(/\s+/).length <= 3 ? l.text : "";
      const hay = `${pageOf(l.url)} ${navText}`;
      const score = WANT.reduce(
        (acc, [re, w]) => (re.test(hay) ? Math.max(acc, w) : acc),
        0,
      );
      const depth = new URL(l.url).pathname.split("/").filter(Boolean).length;
      return { ...l, score: score - Math.max(0, depth - 2) * 0.5 };
    })
    .filter((l) => l.score > 0)
    .sort((a, b) => b.score - a.score)
    .filter((l, i, all) => {
      // Same page twice ("pricing" vs "pricing/", "?ref=nav"): keep the first.
      const key = (u) => {
        const x = new URL(u);
        return `${x.hostname}${x.pathname.replace(/\/$/, "")}`;
      };
      return all.findIndex((o) => key(o.url) === key(l.url)) === i;
    })
    .slice(0, max);
}

/** Step 2 — research: product pages (local browser) + the reference video (style only). */
export async function research(
  slug,
  { maxPages = 4, skipReference = false } = {},
) {
  const project = loadProject(slug);
  const dir = path.join(projectDir(slug), "research");
  fs.mkdirSync(dir, { recursive: true });
  const sources = [];

  if (project.product.url) {
    const home = await researchPage(project.product.url, {
      label: "home page",
      outDir: path.join(dir, "p1"),
      maxChars: 6000,
    });
    if (!home.page)
      throw new Error(
        `Could not load ${project.product.url} in the local browser.`,
      );
    sources.push({
      id: "P1",
      kind: "page",
      url: project.product.url,
      title: home.page.title,
      dir: "p1",
    });
    const extra = pickPages(home.page.links, project.product.url, maxPages);
    for (const [i, l] of extra.entries()) {
      const id = `P${i + 2}`;
      const r = await researchPage(l.url, {
        label: l.text || l.url,
        outDir: path.join(dir, id.toLowerCase()),
        screenshot: false,
      });
      if (r.page)
        sources.push({
          id,
          kind: "page",
          url: l.url,
          title: r.page.title || l.text,
          dir: id.toLowerCase(),
        });
    }
  }
  if (project.product.info) {
    fs.writeFileSync(
      path.join(dir, "user-info.txt"),
      project.product.info,
      "utf8",
    );
    sources.push({
      id: "U1",
      kind: "user",
      url: "",
      title: "Product info you gave",
      file: "user-info.txt",
    });
  }

  let reference = null;
  if (project.reference && !skipReference) {
    const refDir = path.join(dir, "reference");
    process.stderr.write(
      `[research] Analyzing the reference video: ${project.reference}\n`,
    );
    try {
      await run(
        PY,
        [
          path.join(ROOT, "scripts", "research", "reference.py"),
          project.reference,
          refDir,
        ],
        {
          cwd: ROOT,
          maxBuffer: 32 * 1024 * 1024,
          timeout: 20 * 60_000,
          windowsHide: true,
        },
      );
      reference = "reference/reference.json";
    } catch (err) {
      process.stderr.write(
        `[research] WARN: reference analysis failed: ${String(err.stderr || err.message).slice(-400)}\n`,
      );
    }
  }
  const index = { researchedAt: new Date().toISOString(), sources, reference };
  writeJSON(path.join(dir, "index.json"), index);
  return index;
}

/** { P1: text, P2: text, U1: text } for claim checking and for the writer. */
export function loadSources(slug) {
  const dir = path.join(projectDir(slug), "research");
  const index = readJSON(path.join(dir, "index.json"), { sources: [] });
  const out = {};
  for (const s of index.sources) {
    const f =
      s.kind === "user"
        ? path.join(dir, s.file)
        : path.join(dir, s.dir, "text.txt");
    if (fs.existsSync(f)) out[s.id] = fs.readFileSync(f, "utf8");
  }
  return out;
}

/** The person's brief for `studio write`, as a source: what they wrote is theirs to say. */
export function loadBrief(slug) {
  const b = readJSON(path.join(projectDir(slug), "write", "brief.json"));
  if (!b) return {};
  const pasted = (b.sources || []).filter((s) => /\s/.test(s.trim())); // not a link or a file name
  return { B1: [b.brief, b.cta, ...(b.must_say || []), ...pasted].join("\n") };
}

/**
 * The project's own footage of the product (screen recordings, screenshots), listed in a JSON file
 * named by project.json "footage": { "items": [{ "id": "F1", "file": "out/…/home.png", "shows": "…", "session"?: "…",
 * "startAtSec"?: 16, "textAt"?: "middle" }] }. Several items may be moments of one recording (same file, own start).
 * The writer may only build product shots from these items; files are copied into public/ by compose.
 */
export function loadFootage(slug) {
  const project = loadProject(slug);
  if (!project.footage) return [];
  const list = readJSON(path.resolve(ROOT, project.footage), {});
  return (list.items || [])
    .filter((x) => x && x.id && x.file && x.shows)
    .map((x) => ({ ...footageItem(x), abs: path.resolve(ROOT, x.file) }));
}

const KINDS = ["moment", "screen", "fact", "quote", "metric"];
const num = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;

export const isBox = (b) =>
  Array.isArray(b) &&
  b.length === 4 &&
  b.every((v) => typeof v === "number" && v >= 0 && v <= 1);

const textBoxes = (list) =>
  Array.isArray(list)
    ? list
        .filter((n) => n && n.text !== undefined && isBox(n.box))
        .map((n) => ({ text: String(n.text), box: n.box }))
    : undefined;

/** One footage/evidence list item, cleaned: unknown or malformed fields are dropped. */
export function footageItem(x) {
  const extra = {
    kind: KINDS.includes(x.kind) ? x.kind : undefined,
    // From the moments finder (scripts/evidence/moments.py): the moment ends, peaks (the hit) and how strong it is.
    end: num(x.end),
    peak: num(x.peak),
    peak_strength: num(x.peak_strength),
    numbers: Array.isArray(x.numbers) ? x.numbers.map(String) : undefined,
    // Where each number sits on screen: box [x, y, w, h] as fractions of the frame (OCR).
    numbers_at: textBoxes(x.numbers_at),
    // Every line of the screen's own text, same boxes: full-screen headlines keep off it.
    text_at: textBoxes(x.text_at),
    // What the close-ups frame: where the action is before the peak, and the text the peak changed.
    action_at: isBox(x.action_at) ? x.action_at : undefined,
    result_at: isBox(x.result_at) ? x.result_at : undefined,
  };
  return {
    ...{
      id: String(x.id),
      file: String(x.file),
      shows: String(x.shows),
      // Items with the same session are one continuous recording (one match, one run).
      ...(x.session ? { session: String(x.session) } : {}),
      // A moment inside a longer recording: the clip starts here (seconds).
      ...(Number(x.startAtSec) >= 0 &&
      x.startAtSec !== null &&
      x.startAtSec !== ""
        ? { startAtSec: Number(x.startAtSec) }
        : {}),
      // Where full-screen text goes, clear of the recording's HUD: "top" | "middle" | "bottom" | 0..1.
      ...(["top", "middle", "bottom"].includes(x.textAt) ||
      (typeof x.textAt === "number" && x.textAt >= 0 && x.textAt <= 1)
        ? { textAt: x.textAt }
        : {}),
    },
    ...Object.fromEntries(
      Object.entries(extra).filter(([, v]) => v !== undefined),
    ),
  };
}

/** A footage item as evidence for the skeleton: a kind (stills are screens) and a start time. */
export const toEvidence = (f) => ({
  ...f,
  kind:
    f.kind || (/\.(png|jpe?g|webp)$/i.test(f.file || "") ? "screen" : "moment"),
  at: f.startAtSec ?? 0,
});

export function loadReference(slug) {
  const dir = path.join(projectDir(slug), "research");
  const index = readJSON(path.join(dir, "index.json"), {});
  const ref = index.reference
    ? readJSON(path.join(dir, index.reference))
    : null;
  if (!ref) return null;
  // Per-shot brightness gives the reference's light/dark rhythm (style.mjs).
  const summary = readJSON(
    path.join(dir, path.dirname(index.reference), "summary.json"),
  );
  return summary?.shots
    ? {
        ...ref,
        shots: summary.shots.map((s) => ({
          dur: s.dur,
          luma: s.luma,
          motion: s.motion,
        })),
      }
    : ref;
}

/** Where a project stands: which steps are done, and whether the approval still holds. */
export function status(slug) {
  const dir = projectDir(slug);
  const sb = readJSON(path.join(dir, "storyboard.json"));
  const approval = readJSON(path.join(dir, "approval.json"));
  const approved = Boolean(
    sb && approval && approval.hash === storyboardHash(sb),
  );
  return {
    intake: fs.existsSync(path.join(dir, "project.json")),
    research: fs.existsSync(path.join(dir, "research", "index.json")),
    storyboard: Boolean(sb),
    screens: Boolean(
      sb?.scenes?.length &&
      sb.scenes.every((s) => s.screen || s.scene === "new" || s.fit === "new"),
    ),
    previews: fs.existsSync(path.join(dir, "previews", "index.json")),
    approved,
    approvalStale: Boolean(sb && approval && !approved),
    videoScript: fs.existsSync(path.join(dir, "video.json")),
  };
}
