import assert from "node:assert/strict";
import test from "node:test";
import { loadFormat } from "./formats.mjs";
import {
  buildSkeleton,
  mergeFill,
  missingPeaks,
  skeletonText,
} from "./skeleton.mjs";

const MOMENT = loadFormat("moment");
const ev = [
  { id: "M9", kind: "moment", session: "group", at: 2, shows: "Group game" },
  { id: "M1", kind: "moment", session: "final", at: 11, shows: "Need 9 off 6" },
  {
    id: "M2",
    kind: "moment",
    session: "final",
    at: 16,
    peak_strength: 0.6,
    shows: "SIX",
  },
  {
    id: "M3",
    kind: "moment",
    session: "final",
    at: 23.5,
    peak_strength: 0.9,
    shows: "Winning SIX",
  },
];

test("one match becomes stakes → action → result call + follow → ask", () => {
  const sk = buildSkeleton(MOMENT, ev, {});
  assert.equal(sk.session, "final");
  assert.deepEqual(sk.missing, []);
  assert.deepEqual(
    sk.scenes.map((s) => s.beat),
    ["stakes", "action", "result", "result", "ask"],
  );
  assert.deepEqual(
    sk.scenes.map((s) => s.footage),
    ["M1", "M2", "M3", "M3", ""],
  );
  assert.deepEqual(
    sk.scenes.map((s) => s.part),
    [undefined, undefined, "call", "follow", undefined],
  );
  assert.deepEqual(
    sk.scenes.map((s) => s.scene),
    [
      "phone-screen",
      "phone-screen",
      "phone-screen",
      "phone-screen",
      "end-card",
    ],
  );
});

test("buildSkeleton reports missing beats", () => {
  const sk = buildSkeleton(MOMENT, [ev[1]], {});
  assert.match(sk.missing.join("\n"), /beat result: needs a moment/);
  assert.ok(sk.scenes.every((s) => s.footage === "" || s.footage === "M1"));
});

test("the launch format has no skeleton", () => {
  assert.deepEqual(buildSkeleton(loadFormat("launch"), ev, {}).scenes, []);
});

test("mergeFill keeps the skeleton's structure", () => {
  const sk = buildSkeleton(MOMENT, ev, {}).scenes;
  const written = {
    story: { core: "x" },
    scenes: [
      { id: 1, scene: "end-card", footage: "", say: "a" },
      { id: 2, scene: "phone-screen", footage: "M9", say: "b" },
      { id: 3, scene: "phone-screen", footage: "M9", say: "c" },
      { id: 4, scene: "phone-screen", footage: "M2", say: "d" },
      { id: 5, scene: "phone-screen", footage: "M1", say: "e" },
      { id: 6, scene: "end-card", say: "extra" },
    ],
  };
  const out = mergeFill(sk, written);
  assert.equal(out.scenes.length, sk.length);
  assert.deepEqual(
    out.scenes.map((s) => s.scene),
    sk.map((s) => s.scene),
  );
  assert.deepEqual(
    out.scenes.map((s) => s.footage || ""),
    sk.map((s) => s.footage),
  );
  assert.deepEqual(
    out.scenes.map((s) => s.say),
    ["a", "b", "c", "d", "e"],
  );
  assert.deepEqual(out.story, { core: "x" });
  assert.deepEqual(
    out.scenes.map((s) => s.id),
    [1, 2, 3, 4, 5],
  );
});

test("the slot text tells the writer what each slot holds", () => {
  const t = skeletonText(buildSkeleton(MOMENT, ev, {}).scenes, ev);
  assert.match(t, /do not add, remove or reorder/);
  assert.match(t, /M3.*1–2 word result call/);
});

import { footageProblems } from "./storyboard.mjs";

test("a result's follow-up may stay on its call's clip; other repeats are still caught", () => {
  const footage = [{ id: "M3", shows: "Winning SIX" }];
  const sb = (part) => ({
    scenes: [
      { id: 1, scene: "phone-screen", footage: "M3", part: "call" },
      {
        id: 2,
        scene: "phone-screen",
        footage: "M3",
        ...(part ? { part } : {}),
      },
    ],
  });
  assert.deepEqual(footageProblems(sb("follow"), footage), []);
  assert.match(footageProblems(sb(), footage)[0], /already shown in scene 1/);
});

import { storyBlockers } from "./storyboard.mjs";
import { brandRequest } from "./draft.mjs";

test("story problems are approval blockers in a structured format, not in launch", () => {
  const sb = {
    scenes: [
      { id: 1, scene: "end-card", say: "Play now" },
      { id: 2, scene: "phone-screen", footage: "M1", say: "Need nine off six" },
    ],
  };
  assert.ok(storyBlockers(sb, ev, MOMENT, { seconds: 20 }).length > 0);
  assert.deepEqual(
    storyBlockers(sb, ev, loadFormat("launch"), { seconds: 20 }),
    [],
  );
});

test("logo and colour requests are recognised", () => {
  assert.equal(brandRequest("use the proper game logo"), true);
  assert.equal(brandRequest("the colours are wrong"), true);
  assert.equal(brandRequest("shorter line in scene 2"), false);
});

import { slotProblems } from "./skeleton.mjs";

test("a slot's line keeps to its word limit; a result call is one or two words", () => {
  const sk = buildSkeleton(MOMENT, ev, {}).scenes;
  const sb = mergeFill(sk, {
    scenes: sk.map((s) => ({
      say:
        s.part === "call"
          ? "Second ball. Another six. Back to back."
          : "Short line.",
    })),
  });
  const out = slotProblems(sb, MOMENT);
  assert.equal(out.length, 1);
  assert.match(out[0], /^scene 3: the result call is 1-2 words/);
});

import { footageItem, toEvidence } from "./project.mjs";

test("old footage lists load as moments", () => {
  assert.deepEqual(
    toEvidence({
      id: "F1",
      file: "a.mp4",
      shows: "x",
      startAtSec: 16,
      session: "s",
    }),
    {
      id: "F1",
      file: "a.mp4",
      shows: "x",
      startAtSec: 16,
      session: "s",
      kind: "moment",
      at: 16,
    },
  );
  assert.equal(
    toEvidence({ id: "S", file: "home.png", shows: "x" }).kind,
    "screen",
  );
  assert.equal(toEvidence({ id: "F", file: "a.mp4", shows: "x" }).at, 0);
});

test("evidence fields from the moments finder survive loading; junk is dropped", () => {
  const it = footageItem({
    id: "M1",
    file: "a.mp4",
    shows: "SIX",
    startAtSec: 15.9,
    end: 19.5,
    peak: 17.4,
    peak_strength: 0.8,
    numbers: ["163/5"],
    numbers_at: [
      { text: "163/5", box: [0.1, 0.05, 0.2, 0.04] },
      { text: "9", box: [0.1, 2, 0.2, 0.04] },
    ],
    text_at: [
      { text: "YOU WON!", box: [0.2, 0.45, 0.6, 0.08] },
      { text: "bad", box: [0.2] },
    ],
    kind: "moment",
  });
  assert.equal(it.peak, 17.4);
  assert.equal(it.end, 19.5);
  assert.equal(it.peak_strength, 0.8);
  assert.deepEqual(it.numbers, ["163/5"]);
  // Boxes outside the frame (fractions 0..1) are dropped.
  assert.deepEqual(it.numbers_at, [
    { text: "163/5", box: [0.1, 0.05, 0.2, 0.04] },
  ]);
  assert.deepEqual(it.text_at, [
    { text: "YOU WON!", box: [0.2, 0.45, 0.6, 0.08] },
  ]);
  const bad = footageItem({
    id: "M2",
    file: "a.mp4",
    shows: "x",
    peak: "soon",
    kind: "video",
  });
  assert.equal(bad.peak, undefined);
  assert.equal(bad.kind, undefined);
});

import { calloutFor, footageFields } from "./compose.mjs";

test("a line that says a number OCR read on screen gets a callout on that number", () => {
  const item = {
    numbers_at: [
      { text: "169/5", box: [0.1, 0.05, 0.3, 0.04] },
      { text: "175", box: [0.6, 0.05, 0.2, 0.04] },
    ],
  };
  assert.deepEqual(calloutFor("Lumic needs 175 to win", item), {
    box: [0.6, 0.05, 0.2, 0.04],
  });
  // A score's runs match "169/5"; spelled numbers count too.
  assert.deepEqual(calloutFor("169 for five", item), {
    box: [0.1, 0.05, 0.3, 0.04],
  });
  assert.deepEqual(
    calloutFor("nine off six", {
      numbers_at: [{ text: "9", box: [0, 0, 0.1, 0.1] }],
    }),
    { box: [0, 0, 0.1, 0.1] },
  );
  assert.equal(calloutFor("nine off six", item), undefined);
  assert.equal(calloutFor("175 to win", {}), undefined);
  // Overs read as "18.4" are not a "four"; the pronoun "one" is not a 1.
  const overs = { numbers_at: [{ text: "18.4", box: [0, 0, 0.1, 0.1] }] };
  assert.equal(calloutFor("Four! Over the ropes", overs), undefined);
  assert.deepEqual(calloutFor("18.4 overs gone", overs), {
    box: [0, 0, 0.1, 0.1],
  });
  const ball = { numbers_at: [{ text: "1", box: [0, 0, 0.1, 0.1] }] };
  assert.equal(calloutFor("No one saw that coming", ball), undefined);
});

test("a moment's peak and end reach the video script for voice timing", () => {
  assert.deepEqual(footageFields({ startAtSec: 15.9, peak: 17.4, end: 19.5 }), {
    startAtSec: 15.9,
    peakAtSec: 17.4,
    momentEndSec: 19.5,
  });
  assert.deepEqual(footageFields({ startAtSec: 3 }), { startAtSec: 3 });
});

import { footageFitProblems } from "./storyboard.mjs";

test("the fit check leaves one-word result calls alone, and still checks other lines", () => {
  const footage = [
    { id: "M2", shows: "First SIX" },
    { id: "M3", shows: "Winning SIX, match won" },
  ];
  const sims = { 1: { M2: 0.9, M3: 0.5 }, 2: { M2: 0.9, M3: 0.5 } };
  const sb = {
    scenes: [
      {
        id: 1,
        scene: "phone-screen",
        footage: "M3",
        part: "call",
        say: "Six.",
      },
      { id: 2, scene: "phone-screen", footage: "M3", say: "Another one." },
    ],
  };
  const out = footageFitProblems(sb, footage, sims);
  assert.equal(out.length, 1);
  assert.match(out[0], /^scene 2:/);
});

import { evidenceHeadlineProblems } from "./compose.mjs";

test("a headline over a clip says what the clip or the line says, not a slogan", () => {
  const footage = [
    {
      id: "M2",
      shows:
        "First ball of the last over: inside-out over cover, SIX. Now 163/5",
    },
  ];
  const sb = (headline) => ({
    scenes: [
      {
        id: 2,
        scene: "phone-screen",
        footage: "M2",
        say: "Perfect timing. Smash it for six!",
        screen: { headline },
      },
    ],
  });
  assert.match(
    evidenceHeadlineProblems(
      sb("Win World Cricket Tournaments"),
      footage,
    )[0][0],
    /'headline' .*doesn't say what this clip shows/,
  );
  assert.deepEqual(
    evidenceHeadlineProblems(sb("Inside-out for SIX"), footage)[0],
    [],
  );
  assert.deepEqual(
    evidenceHeadlineProblems(sb("Perfect timing"), footage)[0],
    [],
  );
  assert.deepEqual(evidenceHeadlineProblems(sb("163/5"), footage)[0], []);
});

import { systemPrompt } from "./draft.mjs";

test("the writer's rule 7 asks for the 40% share only in free-form formats", () => {
  assert.match(
    systemPrompt(loadFormat("launch")),
    /at least 40% of the narration/,
  );
  const beats = systemPrompt(MOMENT);
  assert.doesNotMatch(beats, /40%/);
  assert.match(beats, /7\. Core promise:/);
});

test("missingPeaks warns when on-peak scenes show footage without a peak time", () => {
  const sb = buildSkeleton(MOMENT, ev).scenes;
  const onPeak = sb.filter((s) => s.lands === "on-peak" && s.footage);
  assert.ok(onPeak.length);
  const noPeaks = ev.map((e) => ({ ...e }));
  const [warn] = missingPeaks(sb, noPeaks, MOMENT);
  assert.match(warn, /scripts\/evidence\/moments\.py/);
  assert.ok(warn.includes(onPeak[0].footage));
  const withPeaks = ev.map((e) => ({ ...e, peak: 1 }));
  assert.deepEqual(missingPeaks(sb, withPeaks, MOMENT), []);
  // Launch (free-form, no beats) never warns.
  assert.deepEqual(
    missingPeaks([{ beat: "", footage: "M1" }], noPeaks, loadFormat("launch")),
    [],
  );
});

test("an end card's line fits its beat's length (dur_sec), not only its word limit", () => {
  const sk = buildSkeleton(MOMENT, ev, {}).scenes;
  const ask = sk.find((s) => s.beat === "ask");
  assert.equal(
    ask.max_words,
    5,
    "2.3 s (2.5 s less the 0.2 s tail) at 2.5 words a second",
  );
  const sb = mergeFill(sk, {
    scenes: sk.map((s) => ({
      say:
        s.beat === "ask"
          ? "Lumic. Fast offline cricket. Free on Google Play."
          : "Short line.",
    })),
  });
  const out = slotProblems(sb, MOMENT);
  assert.equal(out.length, 1);
  assert.match(out[0], /the ask line is at most 5 words; it has 8/);
});

import { textSlot } from "./compose.mjs";

test("a full-screen headline moves off the footage's own text, and keeps its place without text boxes", () => {
  const banner = { text: "YOU WON!", box: [0.2, 0.45, 0.6, 0.08] };
  const score = { text: "Acme 169/5", box: [0.2, 0.14, 0.4, 0.05] };
  // No text-box data: today's placement is kept (the item's textAt, or none at all).
  assert.equal(textSlot({ textAt: 0.49 }), 0.49);
  assert.equal(textSlot({}), undefined);
  // The wanted spot is free: it stays.
  assert.equal(textSlot({ textAt: "middle", text_at: [score] }), "middle");
  // A banner in the middle: the headline goes to the free band (top is taken by the score).
  assert.equal(textSlot({ textAt: 0.49, text_at: [banner, score] }), "bottom");
  // Only number boxes read: they count as text too.
  assert.equal(textSlot({ numbers_at: [score] }), "middle");
  // Nowhere is free: the band that hides least of it.
  const full = [
    { text: "a", box: [0, 0.1, 1, 0.1] },
    { text: "b", box: [0, 0.45, 0.2, 0.1] },
    { text: "c", box: [0, 0.8, 1, 0.1] },
  ];
  assert.equal(textSlot({ text_at: full }), "middle");
  // The camera pushes in around focus: text just below the top band at rest lands in it at 1.6x.
  const near = [{ text: "x", box: [0.1, 0.25, 0.8, 0.03] }];
  assert.equal(textSlot({ text_at: near }), "top");
  assert.equal(
    textSlot({ text_at: near }, { x: 0.5, y: 0.6, scale: 1.6 }),
    "middle",
  );
  // The band's shade runs to the frame's edge: text in the outer strip is under it too.
  const edgeTop = [{ text: "Acme 169/5", box: [0.05, 0.01, 0.4, 0.04] }];
  assert.equal(textSlot({ text_at: edgeTop }), "middle");
  const edgeBottom = [{ text: "TAP TO CONTINUE", box: [0.2, 0.95, 0.6, 0.04] }];
  assert.equal(textSlot({ textAt: "bottom", text_at: edgeBottom }), "top");
});

test("the trailer format: 3D hook and brand, payoff on its peak, features from footage", () => {
  const TRAILER = loadFormat("trailer");
  const clips = [
    { id: "A1", kind: "moment", shows: "Need 6 off the last ball" },
    { id: "A2", kind: "moment", peak_strength: 0.4, shows: "A four" },
    {
      id: "A3",
      kind: "moment",
      peak_strength: 0.9,
      shows: "Back-to-back sixes",
    },
    { id: "A4", kind: "moment", shows: "Pick a stadium" },
    { id: "A5", kind: "moment", shows: "Change the bat" },
  ];
  const sk = buildSkeleton(TRAILER, clips, {});
  assert.deepEqual(sk.missing, []);
  assert.deepEqual(
    sk.scenes.map((s) => [s.beat, s.scene, s.footage]),
    [
      ["hook", "object-3d", ""],
      ["stakes", "phone-screen", "A1"],
      ["payoff", "phone-screen", "A3"],
      ["brand", "object-3d", ""],
      ["feature", "phone-screen", "A4"],
      ["feature", "phone-screen", "A5"],
      ["ask", "end-card", ""],
    ],
  );
  assert.equal(sk.scenes[2].lands, "on-peak");
});

import { coverBoxes } from "./compose.mjs";

test("boxes on a recording follow the crop when it covers a 9:16 frame", () => {
  const at = (box, aspect) =>
    coverBoxes({ text_at: [{ text: "6", box }] }, aspect).text_at[0].box;
  const near = (a, b) =>
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${a} vs ${b}`));
  // 720x1418 is taller than 9:16: 1080 wide it is 2127 high, so 103.5 px go at the top and at the bottom.
  near(at([0.2, 0.1, 0.3, 0.05], 720 / 1418), [0.2, 0.0569, 0.3, 0.0554]);
  // 3:4 is wider: the sides go.
  near(at([0.4, 0.1, 0.2, 0.05], 3 / 4), [0.3667, 0.1, 0.2667, 0.05]);
  near(at([0.4, 0.1, 0.2, 0.05], 9 / 16), [0.4, 0.1, 0.2, 0.05]);
  // Partly cropped: cut at the edge. Cropped away: gone, so nothing outlines or avoids it.
  near(at([0.2, 0, 0.3, 0.1], 720 / 1418), [0.2, 0, 0.3, 0.0569]);
  const gone = { numbers_at: [{ text: "6", box: [0.2, 0, 0.3, 0.04] }] };
  assert.deepEqual(coverBoxes(gone, 720 / 1418).numbers_at, []);
  // Size unknown (no ffprobe, an unreadable file): as they were.
  assert.deepEqual(coverBoxes(gone, undefined), gone);
});

import { closeUp, closeUpsFor } from "./compose.mjs";

test("gameplay close-ups: the action, then what the hit changed; a spoken number; never on a follow-up", () => {
  // What shows at a zoom: from o * (1 - 1/s), 1/s wide. The box is inside it, and it never leaves the frame.
  for (const box of [
    [0.64, 0.17, 0.14, 0.02],
    [0, 0.9, 0.1, 0.1],
    [0.22, 0.12, 0.56, 0.3],
  ]) {
    const { x, y, scale } = closeUp(box);
    assert.ok(scale > 1.4 && scale <= 1.6, String(scale));
    for (const [o, from, size] of [
      [x, box[0], box[2]],
      [y, box[1], box[3]],
    ]) {
      const start = o * (1 - 1 / scale);
      assert.ok(o >= 0 && o <= 1 && start <= from + 1e-9);
      assert.ok(from + size <= start + 1 / scale + 1e-9);
    }
  }
  assert.equal(closeUp([0, 0, 1, 1]).scale, 1);

  const item = footageItem({
    id: "A",
    file: "a.mp4",
    shows: "a six",
    peak: 16.4,
    action_at: [0.1, 0.375, 0.625, 0.625],
    result_at: [0.2, 0.3, 0.6, 0.12],
  });
  const hit = { fullScreen: true, lands: "on-peak" };
  const times = (scene, it = item) =>
    closeUpsFor(scene, it).map((c) => c.atSec);
  assert.deepEqual(times(hit), [0, 16.9]);
  assert.deepEqual(times({ ...hit, continues: true }), []);
  assert.deepEqual(times({ ...hit, fullScreen: undefined }), []);
  const line = { fullScreen: true, lands: "during", startAtSec: 11 };
  assert.deepEqual(times(line), []);
  assert.deepEqual(
    times({ ...line, callout: { box: [0.6, 0.2, 0.1, 0.02] } }),
    [11.5],
  );
  // Lists made before close-ups have no boxes; a malformed box is dropped.
  assert.deepEqual(times(hit, { peak: 16.4 }), []);
  assert.equal(footageItem({ action_at: [2, 0, 1, 1] }).action_at, undefined);
});

import { markGameplay } from "./compose.mjs";

test("the brand mark keeps off the headline and off the score a close-up brings under it", () => {
  const brand = { logo: "brands/lumic/logo.png" };
  const spot = (scene, item) => {
    const s = { fullScreen: true, textAt: 0.49, ...scene };
    markGameplay([s], brand, [item]);
    return s.brandAt;
  };
  assert.equal(spot({}), 0.145);
  assert.equal(spot({ textAt: "top" }), 0.3);
  // The score is clear of the mark at rest, and under it once the camera is close.
  const score = { text_at: [{ text: "157/5", box: [0.22, 0.11, 0.17, 0.03] }] };
  assert.equal(spot({}, score), 0.145);
  const closeUps = [{ atSec: 0, x: 0.5, y: 0, scale: 1.6 }];
  assert.notEqual(spot({ closeUps }, score), 0.145);
});

test("on the hit, a number is outlined only when its line is about it", () => {
  const line = (...texts) => ({
    numbers_at: texts.map((text) => ({ text, box: [0.6, 0.2, 0.1, 0.02] })),
  });
  assert.equal(calloutFor("Six!", line("9", "6"), "on-peak"), undefined);
  assert.ok(calloutFor("Nine off six!", line("9", "6"), "during"));
  assert.ok(calloutFor("Three tasks done!", line("3"), "on-peak"));
  assert.ok(calloutFor("169 for 5!", line("169/5"), "on-peak"));
});
