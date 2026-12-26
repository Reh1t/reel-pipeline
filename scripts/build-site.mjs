#!/usr/bin/env node
/**
 * Build the public web page (site/) into dist/site/, ready for GitHub Pages.
 * Usage: node scripts/build-site.mjs <media-dir>
 * The example videos are not in git: get them with `gh release download site-media-v1 --dir <media-dir>`.
 * Fails if the page points to a file that isn't there.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist", "site");

const media = process.argv[2];
if (!media) {
  console.error("Usage: node scripts/build-site.mjs <media-dir>");
  process.exit(1);
}

const copy = (from, to) =>
  fs.cpSync(from, path.join(OUT, to), { recursive: true });
const styles = fs
  .readdirSync(path.join(ROOT, "site"))
  .filter((f) => f.endsWith(".css"));
for (const f of ["index.html", "sitemap.xml", ...styles])
  copy(path.join(ROOT, "site", f), f);
copy(path.join(ROOT, "public", "fonts"), "fonts");
copy(path.join(ROOT, "brand"), "brand");
copy(path.resolve(media), "media");
for (const kind of ["objects", "backgrounds", "sfx", "music"])
  copy(path.join(ROOT, "public", "library", kind), `library/${kind}`);

await build({
  entryPoints: [path.join(ROOT, "site", "studio.tsx")],
  outfile: path.join(OUT, "studio.js"),
  bundle: true,
  minify: true,
  format: "esm",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
});

const page = ["index.html", ...styles]
  .map((f) => fs.readFileSync(path.join(OUT, f), "utf8"))
  .join("\n");
const missing = [
  ...page.matchAll(/(?:src|href|poster)="([^"#:]+)"|url\("([^"]+)"\)/g),
]
  .map((m) => m[1] ?? m[2])
  .filter((file) => !fs.existsSync(path.join(OUT, file)));
if (missing.length) {
  console.error(`The page points to missing files: ${missing.join(", ")}`);
  process.exit(1);
}
// A version in the address, so a browser never pairs the new page with an old cached file.
const html = path.join(OUT, "index.html");
fs.writeFileSync(
  html,
  fs
    .readFileSync(html, "utf8")
    .replace(/([\w-]+\.css|\.\/studio\.js)"/g, (_, file) => {
      const data = fs.readFileSync(path.join(OUT, file));
      const hash = crypto.createHash("sha256").update(data).digest("hex");
      return `${file}?v=${hash.slice(0, 8)}"`;
    }),
);
console.log(`Built ${OUT}`);
