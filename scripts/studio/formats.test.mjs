import assert from "node:assert/strict";
import test from "node:test";
import {
  formatErrors,
  formatForLook,
  listFormats,
  loadFormat,
} from "./formats.mjs";

test("every shipped format is valid", () => {
  const ids = listFormats().map((f) => f.id);
  assert.ok(ids.includes("launch") && ids.includes("moment"));
  for (const id of ids) assert.deepEqual(formatErrors(loadFormat(id)), []);
});

test("a format with an unknown beat need is invalid", () => {
  const bad = {
    ...loadFormat("moment"),
    beats: [
      {
        id: "x",
        needs: "video",
        count: [1, 1],
        pick: "first",
        voice: { max_words: 5, lands: "during" },
      },
    ],
  };
  assert.match(formatErrors(bad).join("\n"), /beat x: needs/);
});

test("unknown format names the known ones", () => {
  assert.throws(() => loadFormat("nope"), /known: launch, moment/);
});

test("the game look maps to the moment format", () => {
  assert.equal(formatForLook("game"), "moment");
  assert.equal(formatForLook(""), "launch");
  assert.equal(formatForLook("metaphor"), "launch");
});
