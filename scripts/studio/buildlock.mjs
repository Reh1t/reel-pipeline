/**
 * One build at a time on this machine. Every build shares public/build/ (voice takes, music, the resolved
 * script Remotion renders) and one GPU, so a second build would overwrite the first one's files mid-render.
 * make.mjs, `studio build` and `studio qa` hold this lock; the HTTP and MCP servers build through them.
 * shortcut: a second build fails fast instead of queueing; add a queue if batch builds ever need one.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The machine-wide lock file (out/ is never published). */
export const BUILD_LOCK = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "out",
  ".build.lock",
);

const HELD = "REEL_BUILD_LOCK"; // set for child processes, so make.mjs under `studio build` doesn't lock twice

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM"; // exists, owned by someone else
  }
}

/** Take the lock at `file` (stale locks of dead processes are taken over), or throw who holds it. */
export function acquire(file = BUILD_LOCK) {
  if (process.env[HELD]) return () => {};
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let tries = 0; tries < 3; tries++) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: "wx" });
      process.env[HELD] = file;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        delete process.env[HELD];
        let owner = "";
        try {
          owner = fs.readFileSync(file, "utf8");
        } catch {
          return; // already gone
        }
        if (owner === String(process.pid)) fs.rmSync(file, { force: true });
      };
      process.on("exit", release);
      return release;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      let text;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch (e) {
        if (e.code === "ENOENT") continue; // the other build just finished: try again
        throw e;
      }
      const pid = Number(text);
      // An empty lock may be one another process has just made and not yet written: held, unless it is old.
      const fresh = !text && Date.now() - fs.statSync(file).mtimeMs < 5000;
      if (fresh || (pid && alive(pid)))
        throw new Error(
          `another build is running (process ${pid}); wait for it to finish, then try again`,
        );
      // left by a crashed build: rename first, so of two builds taking it over only one wins
      const stale = `${file}.${process.pid}.stale`;
      try {
        fs.renameSync(file, stale);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
        continue;
      }
      fs.rmSync(stale, { force: true });
    }
  }
  throw new Error(`could not take the build lock ${file}`);
}
