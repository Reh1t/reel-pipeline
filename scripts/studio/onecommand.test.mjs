import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { approvedNow } from "./review.mjs";
import { storyboardHash } from "./storyboard.mjs";

test("start builds only once the storyboard as it is now is approved", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "start-"));
  const sb = { scenes: [{ id: 1, say: "Hello." }] };
  fs.writeFileSync(path.join(dir, "storyboard.json"), JSON.stringify(sb));
  assert.equal(approvedNow(dir), false, "no approval yet");
  const approve = (hash) =>
    fs.writeFileSync(path.join(dir, "approval.json"), JSON.stringify({ hash }));
  approve("old");
  assert.equal(approvedNow(dir), false, "an approval of another storyboard");
  approve(storyboardHash(sb));
  assert.equal(approvedNow(dir), true);
});
