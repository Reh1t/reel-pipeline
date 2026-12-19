// Headline wrap (src/kit/utils/fitTextBlock.ts): never leave one word alone on the last line (#128).
import { test } from "node:test";
import assert from "node:assert/strict";
import { headlineWords } from "../../src/kit/utils/fitTextBlock.ts";

test("three or more words: the last two stay together", () => {
  assert.deepEqual(headlineWords("Need nine off six balls?"), [
    "Need",
    "nine",
    "off",
    "six\u00a0balls?",
  ]);
  assert.deepEqual(headlineWords("  Ship  it now "), ["Ship", "it\u00a0now"]);
});

test("one or two words are left as they are", () => {
  assert.deepEqual(headlineWords("Lumic ships"), ["Lumic", "ships"]);
  assert.deepEqual(headlineWords("Acme"), ["Acme"]);
  assert.deepEqual(headlineWords("   "), []);
});
