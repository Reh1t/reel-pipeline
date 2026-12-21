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
  assert.throws(() => loadFormat("nope"), /known: .*launch, moment/);
});

test("the game look maps to the moment format", () => {
  assert.equal(formatForLook("game"), "moment");
  assert.equal(formatForLook(""), "launch");
  assert.equal(formatForLook("metaphor"), "launch");
});

import { voiceProfile } from "./formats.mjs";
import { topLevel } from "./compose.mjs";

test("voice profiles: default changes nothing, commentator is set in data", () => {
  assert.deepEqual(voiceProfile("default"), {});
  assert.equal(voiceProfile("commentator").voiceTakes, 3);
  assert.throws(() => voiceProfile("nope"), /unknown voice profile "nope"/);
});

test("the moment format's profiles reach the video script; launch keeps today's", () => {
  const sb = { story: {}, scenes: [] };
  const launch = topLevel({ slug: "lumic-x-test" }, sb, "Lumic");
  assert.equal(launch.tts, "kokoro");
  assert.ok(launch.music, "launch keeps its music bed");
  const moment = topLevel({ slug: "lumic-x-test", look: "game" }, sb, "Lumic");
  assert.equal(moment.tts, voiceProfile("commentator").tts);
  assert.equal(
    moment.music,
    undefined,
    "evidence-first: the game's own sound, no music bed",
  );
  const own = topLevel(
    { slug: "lumic-x-test", look: "game", voice: "kokoro" },
    sb,
    "Lumic",
  );
  assert.equal(own.tts, "kokoro", "the user's own voice choice wins");
});

test("the video script names its story format (QA adds the format's targets)", () => {
  const sb = { story: {}, scenes: [] };
  assert.equal(
    topLevel({ slug: "lumic-x-test", look: "game" }, sb, "Lumic").storyFormat,
    "moment",
  );
  assert.equal(
    topLevel({ slug: "lumic-x-test" }, sb, "Lumic").storyFormat,
    undefined,
  );
});

import { buildSkeleton } from "./skeleton.mjs";

test("every format can be built from one ordinary recording", () => {
  // Six moments of one Lumic session, as the moments finder writes them.
  const ev = [1, 2, 3, 4, 5, 6].map((k) => ({
    id: `M${k}`,
    kind: "moment",
    file: "lumic.mp4",
    session: "s1",
    at: k * 4,
    peak_strength: k === 4 ? 0.9 : 0.5,
    shows: `moment ${k}`,
  }));
  for (const { id } of listFormats()) {
    const sk = buildSkeleton(loadFormat(id), ev, { seconds: 30 });
    assert.deepEqual(sk.missing, [], `${id} can't be built: ${sk.missing}`);
    if (id !== "launch") assert.ok(sk.scenes.length >= 3, id);
  }
});

import { endOverEvidence } from "./compose.mjs";

test("an evidence-ending format plays its last clip on behind the end card", () => {
  const scenes = () => [
    { type: "phone-screen", src: "build/footage/a.mp4", headline: "SIX" },
    { type: "end-card", name: "Lumic" },
  ];
  const m = scenes();
  endOverEvidence(m, loadFormat("moment"));
  assert.deepEqual(m[1].over, { src: "build/footage/a.mp4" });
  const l = scenes();
  endOverEvidence(l, loadFormat("launch"));
  assert.equal(l[1].over, undefined, "launch end cards are unchanged");
});

import { endCardPause, estSpeechSec } from "./compose.mjs";
import { beatWords } from "./copy.mjs";

test("a format's end card keeps to its beat's length; launch end cards keep their pause", () => {
  const ask = loadFormat("moment").beats.find((b) => b.id === "ask");
  const card = {
    type: "end-card",
    say: "Lumic. Free on Google Play.",
    pauseAfterSec: 2.6,
  };
  const pause = endCardPause(card, ask);
  assert.ok(estSpeechSec(card.say) + pause <= ask.dur_sec[1], `${pause}`);
  assert.ok(pause >= 0.2);
  assert.equal(endCardPause(card, undefined), 2.6, "no beat: unchanged");
  const launch = loadFormat("launch").beats.at(-1);
  assert.equal(endCardPause(card, launch), 2.6, "launch: unchanged");
});

test("an end card line at its beat's word limit still fits the beat's length", () => {
  const ask = loadFormat("moment").beats.find((b) => b.id === "ask");
  const say = "Lumic. Fast offline cricket. Free now. Go play."
    .split(" ")
    .slice(0, beatWords(ask))
    .join(" ");
  const card = { type: "end-card", say };
  const total = estSpeechSec(say) + endCardPause(card, ask);
  assert.ok(
    total <= ask.dur_sec[1] + 1e-9,
    `${beatWords(ask)} words: ${total} s`,
  );
});

import { keepToBeat } from "./compose.mjs";

test("the moment format's stakes clip keeps to its beat's length, so the first hit lands by 3 s", () => {
  const fmt = loadFormat("moment");
  const stakes = fmt.beats.find((b) => b.id === "stakes");
  // pipeline/timing.py: the first hit keeps at least 0.4 s of build-up after the stakes scene.
  assert.ok(stakes.dur_sec[1] + 0.4 <= 3.0, `${stakes.dur_sec}`);
  const clip = { type: "phone-screen", src: "build/footage/a.mp4" };
  keepToBeat(clip, stakes);
  assert.equal(clip.maxSec, stakes.dur_sec[1]);
  assert.equal(clip.pauseAfterSec, undefined, "only end cards get a tail");
  const launch = { type: "phone-screen" };
  keepToBeat(launch, loadFormat("launch").beats[0]);
  assert.equal(launch.maxSec, undefined, "launch: unchanged");
});
