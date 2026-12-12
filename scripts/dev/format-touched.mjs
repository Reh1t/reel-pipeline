#!/usr/bin/env node
/**
 * Claude Code PostToolUse hook: format the one file an agent just edited, with the same tool CI checks it with.
 * Reads the hook payload (JSON) on stdin. Never fails the edit: formatting problems surface in `/verify` and CI.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

/** Which formatter owns a repo-relative path (mirrors the format/ruff globs in package.json and CI). */
export function formatterFor(rel) {
  const p = rel.split(path.sep).join("/");
  if (/^src\/.*\.(ts|tsx)$/.test(p) || /^scripts\/.*\.mjs$/.test(p)) {
    return ["npx", ["prettier", "--write", p]];
  }
  if (/^(studio_api|tests)\/.*\.py$/.test(p)) {
    return ["uv", ["run", "--extra", "dev", "ruff", "format", p]];
  }
  return null;
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const file = JSON.parse(raw || "{}")?.tool_input?.file_path;
  if (!file) return;
  const rel = path.relative(ROOT, path.resolve(file));
  if (rel.startsWith("..")) return; // outside this repo
  const cmd = formatterFor(rel);
  if (!cmd) return;
  spawnSync(cmd[0], cmd[1], {
    cwd: ROOT,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch(() => {}); // a formatter hiccup must never block an edit
}
