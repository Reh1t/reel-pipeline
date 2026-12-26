import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { acquire } from "./buildlock.mjs";
import { builtCopy, staleBuild } from "./builtcopy.mjs";

test("QA measures a project only while the shared build is still its own", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proj-"));
  const shared = path.join(dir, "shared.json");
  assert.match(staleBuild(dir, shared), /no build/);
  fs.mkdirSync(path.join(dir, "qa"));
  fs.writeFileSync(builtCopy(dir), '{"scenes":["a"]}');
  fs.writeFileSync(shared, '{"scenes":["a"]}');
  assert.equal(staleBuild(dir, shared), "");
  fs.writeFileSync(shared, '{"scenes":["b"]}'); // another project was built
  assert.match(staleBuild(dir, shared), /another video was built/);
});

const tmpLock = () =>
  path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lock-")), ".build.lock");

test("a second build is refused while the first holds the lock", () => {
  const file = tmpLock();
  fs.writeFileSync(file, String(process.ppid)); // a live process that isn't us
  assert.throws(() => acquire(file), /another build is running/);
});

test("a lock left by a dead process is taken over and released", () => {
  const file = tmpLock();
  const dead = spawnSync(process.execPath, ["-e", "0"]).pid;
  fs.writeFileSync(file, String(dead));
  const release = acquire(file);
  assert.equal(fs.readFileSync(file, "utf8"), String(process.pid));
  release();
  assert.equal(fs.existsSync(file), false);
});

test("a child of the holder does not lock again", () => {
  const file = tmpLock();
  const release = acquire(file);
  const child = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { acquire } from ${JSON.stringify(new URL("./buildlock.mjs", import.meta.url).href)}; acquire(${JSON.stringify(file)});`,
    ],
    { encoding: "utf8" },
  );
  release();
  assert.equal(child.status, 0, child.stderr);
});
