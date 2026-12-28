// The 2D character rig (src/plan/char2d/rig.ts): pose tweens, skeleton, param validation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  blinking,
  DOODLE,
  EXPRESSIONS,
  POSES,
  TWEEN_SEC,
  charParams,
  crowdSlots,
  easeOutBack,
  poseAt,
  robeHem,
  skeleton,
} from "../../src/plan/char2d/rig.ts";

test("the pose list holds the poses the plan blocks promise", () => {
  for (const p of [
    "stand",
    "walk",
    "point",
    "think",
    "wave",
    "sit",
    "shrug",
    "celebrate",
    "sad",
    "talk",
    "yawn",
  ])
    assert.ok(POSES.includes(p), p);
  assert.deepEqual(
    [...EXPRESSIONS],
    ["neutral", "happy", "sad", "surprised", "angry", "yawn"],
  );
});

test("ease starts at 0, ends at 1 and overshoots a little on the way", () => {
  assert.equal(easeOutBack(0), 0);
  assert.ok(Math.abs(easeOutBack(1) - 1) < 1e-9);
  const peak = Math.max(...[0.6, 0.7, 0.8, 0.9].map(easeOutBack));
  assert.ok(peak > 1 && peak < 1.15, `peak ${peak}`);
});

test("no keys: the base pose; a key tweens from the previous pose over TWEEN_SEC", () => {
  const stand = poseAt("stand", [], 1).angles;
  const point = poseAt("point", [], 5).angles;
  const keys = [{ at: 1, pose: "point" }];
  assert.deepEqual(poseAt("stand", keys, 0.5).angles, stand);
  assert.equal(poseAt("stand", keys, 1).weight, 0);
  assert.deepEqual(poseAt("stand", keys, 1).angles, stand);
  const mid = poseAt("stand", keys, 1 + TWEEN_SEC / 2);
  assert.ok(mid.weight > 0 && mid.weight < 1.15);
  assert.ok(mid.angles[2] > stand[2] && mid.angles[2] < point[2] + 15); // the arm is on its way up
  assert.deepEqual(poseAt("stand", keys, 1 + TWEEN_SEC).angles, point);
  assert.equal(poseAt("stand", keys, 3).pose, "point");
});

test("several keys: each starts from the one before it", () => {
  const keys = [
    { at: 1, pose: "point" },
    { at: 2, pose: "shrug" },
  ];
  const r = poseAt("stand", keys, 2);
  assert.equal(r.pose, "shrug");
  assert.deepEqual(r.angles, poseAt("point", [], 2).angles);
});

test("cycles move: walk and wave change over time, stand does not", () => {
  const at = (p, t) => poseAt(p, [], t).angles;
  assert.notDeepEqual(at("walk", 0.2), at("walk", 0.7));
  assert.notDeepEqual(at("wave", 0.1), at("wave", 0.3));
  assert.deepEqual(at("stand", 0.1), at("stand", 0.9));
});

test("skeleton: feet on the ground, head on top, sitting is lower than standing", () => {
  for (const p of POSES) {
    const s = skeleton(poseAt(p, [], 0.3).angles, 25);
    const low = Math.max(s.footF.y, s.footB.y, s.kneeF.y, s.kneeB.y);
    assert.ok(low <= 1e-9 && low > -15, `${p} stands on y=0 (lowest ${low})`);
    assert.ok(s.head.y < s.neck.y && s.neck.y < s.hip.y, `${p} is upright`);
  }
  const stand = skeleton(poseAt("stand", [], 0).angles, 25);
  const sit = skeleton(poseAt("sit", [], 0).angles, 25);
  assert.ok(stand.head.y < -160 && stand.head.y > -200, `${stand.head.y}`);
  assert.ok(sit.hip.y > stand.hip.y + 40);
  assert.throws(() => skeleton([0, 0], 25), /11 angles/);
});

test("params: unknown values fall back, numbers clamp, keys are cleaned and sorted", () => {
  const c = charParams({
    pose: "dab",
    expression: "smug",
    facing: "up",
    x: 9,
    scale: -1,
    talking: "yes",
    headwear: "crown",
    poses: [
      { at: 3, pose: "wave" },
      { at: 1, pose: "point" },
      { at: 2, pose: "fly" },
      { at: "4", pose: "sit" },
      null,
      { at: -1, pose: "sad" },
    ],
  });
  assert.equal(c.pose, "stand");
  assert.equal(c.expression, "neutral");
  assert.equal(c.facing, "right");
  assert.equal(c.x, 1.5);
  assert.equal(c.scale, 0.05);
  assert.equal(c.talking, false);
  assert.equal(c.headwear, "none");
  assert.deepEqual(c.poses, [
    { at: 0, pose: "sad" },
    { at: 1, pose: "point" },
    { at: 3, pose: "wave" },
  ]);
  assert.deepEqual(charParams({}).poses, []);
  assert.equal(charParams({ poses: "walk" }).poses.length, 0);
});

test("blocks.json: the three character blocks, defaults that pass validation unchanged", () => {
  const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
  for (const id of ["char.stickman", "char.doodle", "char.silhouette"]) {
    const b = blocks.find((x) => x.id === id);
    assert.ok(b, id);
    const c = charParams(b.params);
    for (const [k, v] of Object.entries(b.params))
      assert.deepEqual(c[k], v, `${id}.${k}`);
  }
  // a missing param and a bad one fall back to the same value as blocks.json gives
  const stick = blocks.find((x) => x.id === "char.stickman").params;
  const empty = charParams({});
  for (const [k, v] of Object.entries(stick))
    assert.deepEqual(empty[k], v, `charParams({}).${k}`);
  const sil = blocks.find((x) => x.id === "char.silhouette").params;
  assert.ok(!("expression" in sil), "silhouettes have no face");
});

test("blink: never on frame 0 whatever the seed, 3 frames in every 110", () => {
  for (let x = -0.5; x <= 1.5; x += 0.01)
    assert.equal(blinking(0, Math.round(x * 997)), false, `x ${x}`);
  for (const seed of [0, 7, -70, 1495]) {
    const shut = [...Array(110).keys()].filter((f) => blinking(f, seed));
    assert.equal(shut.length, 3, `seed ${seed}`);
  }
});

test("crowd: every figure once, back rows first and smaller, rows centred", () => {
  const slots = crowdSlots(15, 3);
  assert.equal(slots.length, 15);
  assert.deepEqual(
    slots.map((s) => s.i).sort((a, b) => a - b),
    [...Array(15).keys()],
  );
  assert.deepEqual(
    slots.map((s) => s.row),
    [2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
  );
  const front = slots.filter((s) => s.row === 0).map((s) => s.x);
  assert.deepEqual(front, [-0.5, -0.25, 0, 0.25, 0.5]);
  assert.deepEqual(crowdSlots(1, 3), [
    { i: 0, row: 0, x: 0, depth: 1, rise: 0 },
  ]);
  assert.deepEqual(crowdSlots(-4, 2), []);
  assert.equal(crowdSlots(10_000, 2).length, 400); // capped
  for (const [n, rows] of [
    [4, 2],
    [6, 3],
    [5, 2],
    [15, 3],
  ]) {
    const all = crowdSlots(n, rows);
    assert.ok(
      all.every((s) => Math.abs(s.x) <= 0.5),
      `${n}/${rows} inside the crowd's width`,
    );
    for (const r of new Set(all.map((s) => s.row))) {
      const xs = all.filter((s) => s.row === r).map((s) => s.x);
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      assert.ok(Math.abs(mean) < 1e-9, `${n}/${rows} row ${r} is centred`);
    }
  }
  assert.deepEqual(
    crowdSlots(4, 2).map((s) => s.x),
    [-0.25, 0.25, -0.5, 0.5],
  ); // the back row stands in the gaps
});

test("blocks.json: the scene blocks are listed with defaults", () => {
  const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
  for (const id of "prop.icon bg.sky bg.paper fx.doodle fx.bubble char.crowd".split(
    " ",
  ))
    assert.ok(blocks.find((b) => b.id === id)?.params, id);
});

test("skeleton body proportions: shorter limbs and torso give a big-headed figure", () => {
  const a = poseAt("stand", [], 0).angles;
  const plain = skeleton(a, 25);
  const { headR, body } = DOODLE; // the values the char.doodle look draws with
  const doodle = skeleton(a, headR, 0, body);
  assert.ok(doodle.hip.y > plain.hip.y, "the hip sits lower on short legs");
  const ratio = (2 * headR) / -(doodle.head.y - headR);
  assert.ok(ratio > 0.3 && ratio < 0.45, `head is ${ratio} of the figure`);
  // no body: the stand pose's joints are where the rig put them before proportions existed
  const near = (v, want) => Math.abs(v - want) < 1e-6;
  assert.ok(near(plain.hip.y, -91.314246) && near(plain.neck.y, -149.314246));
  assert.ok(near(plain.head.y, -177.314246) && near(plain.handF.x, 19.215766));
});
test("crowd: each back row stands high enough that its heads clear the row in front", () => {
  // head top and radius from the rig for the stickman and the doodle (the biggest head). This tests the nominal
  // clearance: the ±6% height jitter and the highlight's 1.08 can shrink it for one pair, where the half-column
  // stagger of odd rows keeps the back head visible
  const stand = poseAt("stand", [], 0).angles;
  const looks = [
    { r: 25, body: undefined },
    { r: DOODLE.headR, body: DOODLE.body },
  ];
  for (const { r, body } of looks) {
    const H = -(skeleton(stand, r, 0, body).head.y - r);
    for (const rows of [2, 3, 4]) {
      const slots = crowdSlots(rows * 5, rows);
      for (let row = 1; row < rows; row++) {
        const back = slots.find((s) => s.row === row);
        const front = slots.find((s) => s.row === row - 1);
        const top = (s) => s.rise + H * s.depth;
        const clear = top(back) - top(front);
        assert.ok(
          clear >= 1.2 * r * back.depth,
          `head ${r}, ${rows} rows, row ${row}: ${clear}`,
        );
      }
    }
  }
  assert.equal(crowdSlots(5, 1)[0].rise, 0);
});

test("crowd ink follows the background: grays only, the highlight stands out by value on light and dark", async () => {
  const { crowdInk, crowdFill, isDark } =
    await import("../../src/plan/char2d/rig.ts");
  const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
  const p = blocks.find((b) => b.id === "char.crowd").params;
  assert.equal(p.on, "light");
  assert.equal(p.color, "", "empty: the colour for the background");
  assert.equal(p.highlightColor, "");
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (h) => rgb(h).reduce((a, b) => a + b, 0) / 3;
  for (const on of ["light", "dark"]) {
    const ink = crowdInk(on, "", "");
    for (const h of [ink.color, ink.highlight]) {
      const [r, g, b] = rgb(h);
      assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 12, `${on} ${h} gray`);
    }
    const gap = lum(ink.highlight) - lum(ink.color);
    assert.ok(
      on === "light" ? gap <= -80 : gap >= 80,
      `${on}: highlight stands out`,
    );
  }
  assert.ok(
    lum(crowdInk("dark", "", "").highlight) > 200,
    "white hero on dark",
  );
  // a set colour wins; an unknown `on` is light
  assert.deepEqual(crowdInk("dark", "#112233", "#445566"), {
    color: "#112233",
    highlight: "#445566",
    fill: "#1C1C1E",
  });
  // the fill under the faces contrasts with the highlight: never a white face on a white head
  for (const on of ["light", "dark"]) {
    const ink = crowdInk(on, "", "");
    assert.notEqual(isDark(ink.fill), isDark(ink.highlight), on);
  }
  assert.deepEqual(crowdInk("??", "", ""), crowdInk("light", "", ""));
  assert.deepEqual(
    crowdInk(" Dark ", "", ""),
    crowdInk("dark", "", ""),
    "case and spaces",
  );
  // a crowd colour close to the fill flips the fill, so faces never vanish; the defaults keep their fill
  assert.equal(crowdFill("#FFFFFF", "#FFFFFF"), "#1C1C1E");
  assert.equal(crowdFill("#1C1C1E", "#000000"), "#FFFFFF");
  for (const on of ["light", "dark"]) {
    const ink = crowdInk(on, "", "");
    for (const t of [ink.color, ink.highlight])
      assert.equal(crowdFill(ink.fill, t), ink.fill, `${on} ${t}`);
  }
  for (const c of [
    "#000",
    "#111111",
    "black",
    "rgb(0, 0, 0)",
    " #1C1C1E ",
    "#000000ff",
    "#000f",
    "rgb(0 0 0)",
  ])
    assert.ok(isDark(c), c);
  for (const c of [
    "#FFF",
    "#F2F2F7",
    "white",
    "rgb(250,250,250)",
    "orange",
    "",
  ])
    assert.ok(!isDark(c), c);
});

test("crowd: every look stands as tall as the stickman, so the doodle crowd is not smaller", async () => {
  const { standHeight, NEUTRAL_BODY } =
    await import("../../src/plan/char2d/rig.ts");
  const stick = standHeight(25, NEUTRAL_BODY);
  const doodle = standHeight(DOODLE.headR, DOODLE.body);
  assert.ok(stick > 190 && stick < 215, `stick ${stick}`);
  assert.ok(
    doodle / stick < 0.92,
    "the doodle body is shorter: the crowd must scale it up",
  );
});

test("stickman look: plain by default, bold on request", () => {
  assert.equal(charParams({}).look, "plain");
  assert.equal(charParams({ look: " Bold " }).look, "bold", "case and spaces");
  assert.equal(charParams({ look: "heavy" }).look, "plain");
  assert.equal(charParams({ look: "bold" }).look, "bold");
});

test("robe hem: on the ground, between the feet, swaying with the stride but never a tent", () => {
  const xs = [];
  for (let t = 0; t < 1.2; t += 0.05) {
    const s = skeleton(poseAt("walk", [], t).angles, 16);
    const hem = robeHem(s);
    xs.push(hem.x);
    const lo = Math.min(s.footF.x, s.footB.x);
    const hi = Math.max(s.footF.x, s.footB.x);
    assert.ok(hem.x >= lo - 1e-9 && hem.x <= hi + 1e-9, `t ${t} centre`);
    assert.ok(hem.w >= 16 && hem.w <= 34, `t ${t} width ${hem.w}`);
    assert.ok(Math.abs(hem.y - Math.max(s.footF.y, s.footB.y)) < 1e-9);
  }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 4, "the hem sways");
  const still = robeHem(skeleton(poseAt("stand", [], 0).angles, 16));
  assert.ok(still.w < 24, "standing, the robe falls straight");
});

test("keys closer than TWEEN_SEC: no jump, the new tween starts from where the limbs are", () => {
  const keys = [
    { at: 1, pose: "point" },
    { at: 1.15, pose: "celebrate" },
  ];
  for (const at of [1, 1.15]) {
    const before = poseAt("stand", keys, at - 1e-4).angles;
    const after = poseAt("stand", keys, at).angles;
    const jump = Math.max(...before.map((v, i) => Math.abs(v - after[i])));
    assert.ok(jump < 1, `jump of ${jump} degrees at ${at}`);
  }
  assert.deepEqual(
    poseAt("stand", keys, 3).angles,
    poseAt("celebrate", [], 3).angles,
  );
});

test("think: the hand reaches the chin with the elbow low, not out to the side", () => {
  const s = skeleton(poseAt("think", [], 0).angles, 25);
  const chin = { x: s.head.x, y: s.head.y + 25 };
  const d = Math.hypot(s.handF.x - chin.x, s.handF.y - chin.y);
  assert.ok(d < 30, `hand ${d} from the chin`);
  assert.ok(s.elbowF.y > s.shoulder.y + 15, "elbow well below the shoulder");
});

test("bubble tail: none when the tip is inside; otherwise the patch covers the box outline across the opening", async () => {
  const { bubbleTail } = await import("../../src/plan/char2d/bubble.ts");
  assert.equal(bubbleTail(600, 200, 0, 0, 6), null);
  assert.equal(bubbleTail(600, 200, 10, 20, 6), null); // inside the box
  assert.equal(bubbleTail(0, 200, 0, 300, 6), null);
  for (const [tx, ty] of [
    [0, 300],
    [200, 260],
    [-420, 60],
  ]) {
    const t = bubbleTail(600, 200, tx, ty, 6);
    assert.ok(t, `${tx},${ty}`);
    const all = [...t.root, t.tip, ...t.patch].flat();
    assert.ok(all.every(Number.isFinite), "no NaN or Infinity in the path");
    // where the patch crosses the box border it is nearly as wide as the tail there
    const [a, b, c, d] = t.patch;
    const near = Math.hypot(a[0] - d[0], a[1] - d[1]);
    const far = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const root = Math.hypot(
      t.root[0][0] - t.root[1][0],
      t.root[0][1] - t.root[1][1],
    );
    assert.ok(near > root - 10 && far > 10, `${tx},${ty}: ${near} ${far}`);
    const outer = Math.hypot(...b.map((v, i) => (v + c[i]) / 2));
    const len = Math.hypot(tx, ty);
    const border = Math.min(300 / Math.abs(tx / len), 100 / Math.abs(ty / len));
    assert.ok(
      outer >= Math.min(border, len - 6) - 1e-6,
      `${tx},${ty} patch reaches the border`,
    );
  }
});

test("bubble text: long text shrinks to fit, short text keeps its size", async () => {
  const { fitFont } = await import("../../src/plan/char2d/bubble.ts");
  assert.equal(fitFont("Hi", 54, 600, 200), 54);
  assert.equal(fitFont("", 54, 600, 200), 54);
  const long =
    "This is a much longer sentence than the bubble was ever drawn to hold.";
  const f = fitFont(long, 54, 600, 200);
  assert.ok(f < 54 && f > 10, `${f}`);
  assert.ok(
    fitFont("Supercalifragilistic", 80, 300, 300) * 0.55 * 20 <=
      0.8 * 300 + 1e-9,
  );
});

test("bg.sky glow: preset by default, none on a day sky, off words turn it off", async () => {
  const { SKIES, skyGlow } = await import("../../src/plan/char2d/sky.ts");
  const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
  const p = blocks.find((b) => b.id === "bg.sky").params;
  assert.equal(p.glow, "", "empty: the preset's glow");
  for (const k of ["glowX", "glowY"]) assert.equal(typeof p[k], "number");
  for (const preset of ["dusk", "night", "dawn"])
    assert.match(skyGlow("", SKIES[preset][4]), /^#[0-9a-f]{6}$/i, preset);
  assert.equal(skyGlow("", SKIES.day[4]), "none");
  for (const off of ["none", "OFF", "false", "no", "0"])
    assert.equal(skyGlow(off, "#6470B8"), "none", off);
  assert.equal(skyGlow(" #FFAA00 ", "#6470B8"), "#FFAA00");
});

test("think per look: the front hand lands on the chin, elbow low, the folded arm comes in to the body", async () => {
  const { thinkPose, armOffset, chinOf, LOOK } =
    await import("../../src/plan/char2d/rig.ts");
  for (const { headR: r, body, arm: off } of Object.values(LOOK)) {
    const a = thinkPose(r, body);
    const s = skeleton(a, r, 0, body);
    const chin = chinOf(s.head, r);
    const d = Math.hypot(s.handF.x - chin.x, s.handF.y - chin.y);
    assert.ok(d < 1, `r ${r}: hand ${d.toFixed(1)} from the chin`);
    assert.ok(
      s.elbowF.y > s.shoulder.y + 5,
      `r ${r}: elbow below the shoulder`,
    );
    assert.equal(armOffset(off, a[3]), 0, `r ${r}: folded arm at the spine`);
  }
  // a hanging, pointing or waving arm keeps its full offset
  for (const fold of [4, -4, 55 + 28, -72])
    assert.equal(armOffset(11, fold), 11);
});

test("bg.sky glow: false, 0 and null turn it off; any other colour is used as written", async () => {
  const { skyGlow } = await import("../../src/plan/char2d/sky.ts");
  for (const off of [false, 0, null])
    assert.equal(skyGlow(off, "#6470B8"), "none", String(off));
  for (const c of [
    "orange",
    "rgb(255, 170, 0)",
    "hsl(30 90% 60%)",
    "#FFAA0080",
  ])
    assert.equal(skyGlow(c, "#6470B8"), c, c);
  assert.equal(skyGlow(undefined, "#6470B8"), "#6470B8", "unset: the preset");
  assert.equal(skyGlow("  ", "#6470B8"), "#6470B8", "blank: the preset");
  // a colour check (CSS.supports in the layer) sends an unknown word to the preset, not a black halo
  assert.equal(
    skyGlow("warm", "#6470B8", (c) => c !== "warm"),
    "#6470B8",
  );
  // the block hands the raw value over, before the defaults would turn false into ""
  const { skyParams } = await import("../../src/plan/char2d/sky.ts");
  const defaulted = { preset: "night", glow: "" };
  for (const off of [false, 0, null])
    assert.equal(
      skyGlow(skyParams(defaulted, { glow: off }).glow, "#6470B8"),
      "none",
    );
  assert.equal(skyParams(defaulted, {}).glow, "", "unset: the default");
  const src = readFileSync("src/plan/blocks.tsx", "utf8");
  assert.match(src, /skyParams\(paramsOf\("bg\.sky", params\), params\)/);
});

test("bubble text: each newline starts a line, and a measured width can replace the estimate", async () => {
  const { fitFont } = await import("../../src/plan/char2d/bubble.ts");
  const f = fitFont("One\nTwo\nThree\nFour", 80, 600, 200);
  assert.ok(
    f * 4 * 1.15 <= 0.8 * 200 + 1e-9,
    `four lines at ${f} fit the height`,
  );
  assert.equal(fitFont("Hi", 40, 600, 200), 40, "short text keeps its size");
  assert.equal(
    fitFont("One\nTwo\n\n", 80, 600, 200),
    fitFont("One\nTwo", 80, 600, 200),
    "trailing newlines draw no line",
  );
  const src = readFileSync("src/plan/char2d/scene.tsx", "utf8");
  assert.match(src, /width: tw,/, "the text box is the box fitFont plans for");
  // a wide font (1 em per glyph) must shrink more than the 0.6 em estimate
  const wide = fitFont("WWWW", 100, 300, 300, (s) => s.length);
  assert.ok(wide * 4 <= 0.8 * 300 + 1e-9, `${wide}`);
  assert.ok(wide < fitFont("WWWW", 100, 300, 300));
});

test("yawn per look: a stretch, hands up beside or over the head, elbows out, head tilted back", async () => {
  const { yawnPose, LOOK } = await import("../../src/plan/char2d/rig.ts");
  for (const [look, { headR: r, body }] of Object.entries(LOOK)) {
    const s = skeleton(yawnPose(r, body), r, 0, body);
    for (const [h, e, side] of [
      [s.handF, s.elbowF, 1],
      [s.handB, s.elbowB, -1],
    ]) {
      assert.ok(
        h.y < s.head.y + r * 0.3,
        `${look}: hand up by the head, not the chest`,
      );
      // clear of the head, so the head never hides a hand
      assert.ok(
        side * (h.x - s.head.x) > r * 0.6,
        `${look}: hand beside the head`,
      );
      assert.ok(side * (e.x - s.shoulder.x) > r * 0.5, `${look}: elbow out`);
      assert.ok(e.y < s.shoulder.y + 5, `${look}: elbow up`);
    }
    assert.ok(s.headTilt < -8, `${look}: head back (${s.headTilt})`);
  }
  // long arms (the silhouette) go over the head
  const L = LOOK.silhouette;
  const s = skeleton(yawnPose(L.headR, L.body), L.headR, 0, L.body);
  assert.ok(
    s.handF.y < s.head.y - L.headR * 1.5,
    "silhouette hands over the head",
  );
});

test("yawn mouth: opens over 0.6 s from the shot start or the key into yawn, then holds", async () => {
  const { yawnOpen } = await import("../../src/plan/char2d/rig.ts");
  const c = (pose, poses = []) =>
    charParams({ pose, poses, expression: "yawn" });
  assert.equal(yawnOpen(c("yawn"), 0), 0);
  assert.ok(yawnOpen(c("yawn"), 0.3) > 0.4 && yawnOpen(c("yawn"), 0.3) < 1);
  assert.equal(yawnOpen(c("yawn"), 0.6), 1);
  assert.equal(yawnOpen(c("yawn"), 3), 1);
  const late = c("stand", [{ at: 1, pose: "yawn" }]);
  assert.equal(yawnOpen(late, 0.5), -1, "not yawning yet");
  assert.equal(yawnOpen(late, 1), 0);
  assert.equal(yawnOpen(late, 2), 1);
  assert.equal(charParams({ expression: "yawn" }).expression, "yawn");
  // the expression alone (no yawn pose anywhere) yawns the whole shot, whatever the keys
  const faceOnly = c("stand", [{ at: 2, pose: "walk" }]);
  assert.equal(yawnOpen(faceOnly, 3), 1);
  // a second yawn key keeps the held mouth; walk then yawn opens from the key
  const again = c("yawn", [{ at: 2, pose: "yawn" }]);
  assert.equal(yawnOpen(again, 2), 1);
  const walkThen = c("yawn", [
    { at: 2, pose: "walk" },
    { at: 4, pose: "yawn" },
  ]);
  assert.equal(yawnOpen(walkThen, 1), 1);
  assert.equal(yawnOpen(walkThen, 3), -1, "walking: not yawning");
  assert.equal(yawnOpen(walkThen, 4), 0);
  // leaving the yawn pose closes the mouth
  const done = c("stand", [
    { at: 1, pose: "yawn" },
    { at: 3, pose: "stand" },
  ]);
  assert.equal(yawnOpen(done, 2), 1);
  assert.equal(yawnOpen(done, 5), -1);
  // the crowd shifts each figure's cycle time, but its yawn opens on shot time
  const src = readFileSync("src/plan/char2d/scene.tsx", "utf8");
  assert.match(src, /shotT=\{frame \/ fps\}/);
});

test("kit.json, the writer's list of what the kit draws, matches the rig and the icons", () => {
  const kit = JSON.parse(readFileSync("src/plan/char2d/kit.json", "utf8"));
  const scene = readFileSync("src/plan/char2d/scene.tsx", "utf8"); // .tsx: read, not imported
  const icons = scene.slice(scene.indexOf("export const ICONS"));
  const names = [
    ...icons.slice(0, icons.indexOf("\n};")).matchAll(/^ {2}"?([a-z-]+)"?:/gm),
  ];
  assert.deepEqual(kit.poses, [...POSES]);
  assert.deepEqual(kit.expressions, [...EXPRESSIONS]);
  assert.deepEqual(
    kit.icons,
    names.map((m) => m[1]),
  );
});
