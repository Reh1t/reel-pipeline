/**
 * The story's skeleton, built in code from a format (formats/<id>.json) and the user's evidence: which beat
 * each scene is, which clip it shows, and how its voice lands. The local writer only fills the slots
 * (say, headline), so a small model can't reorder the story, swap clips or add end cards.
 */

const kindOf = (e) => e.kind || "moment";
const strength = (e) => e.peak_strength ?? -1;

/** Evidence the format may use: one session (the one that fills the most beats) when the format asks for it. */
function pool(fmt, evidence) {
  const needs = new Set(fmt.beats.map((b) => b.needs));
  let items = evidence.filter((e) => needs.has(kindOf(e)));
  let session = null;
  if (fmt.rules.one_session) {
    const sessions = [...new Set(items.map((e) => e.session).filter(Boolean))];
    const score = (s) => {
      const of = items.filter((e) => e.session === s);
      return [of.length, Math.max(...of.map(strength))];
    };
    sessions.sort((a, b) => {
      const [x, y] = [score(a), score(b)];
      return y[0] - x[0] || y[1] - x[1];
    });
    session = sessions[0] ?? null;
    if (session) items = items.filter((e) => e.session === session);
  }
  if (fmt.rules.chronological) {
    // Moments of one recording keep the order they happened in; recordings keep the user's order.
    const fileRank = new Map();
    items.forEach((e) =>
      fileRank.set(e.file, fileRank.get(e.file) ?? fileRank.size),
    );
    items = [...items].sort(
      (a, b) =>
        fileRank.get(a.file) - fileRank.get(b.file) ||
        (a.at ?? 0) - (b.at ?? 0),
    );
  }
  return { items, session };
}

/**
 * @returns {{scenes: object[], session: string|null, missing: string[]}}
 * scenes: {id, beat, scene, footage, lands, max_words, pause_after_sec?, screen, part?}
 */
export function buildSkeleton(fmt, evidence = [], { seconds = 0 } = {}) {
  if (!fmt.beats.length) return { scenes: [], session: null, missing: [] };
  const { items, session } = pool(fmt, evidence);
  let cursor = -1;
  const picked = [];
  const missing = [];
  fmt.beats.forEach((b, bi) => {
    const slot = (e, part) => ({
      beat: b.id,
      scene: b.scene || (b.needs === "none" ? "end-card" : "phone-screen"),
      footage: e?.id || "",
      lands: b.voice.lands,
      max_words: b.voice.max_words,
      ...(b.voice.pause_after_sec && part !== "call"
        ? { pause_after_sec: b.voice.pause_after_sec }
        : {}),
      screen: b.screen || {},
      ...(part ? { part } : {}),
      optional: b.count[0] === 0,
      dur: b.dur_sec?.[0] ?? 1.5,
    });
    if (b.needs === "none") {
      picked.push(slot());
      return;
    }
    // Leave enough evidence for the required beats still to come (but a beat keeps its own minimum first).
    const reserve = fmt.beats
      .slice(bi + 1)
      .filter((x) => x.needs === b.needs)
      .reduce((n, x) => n + x.count[0], 0);
    const free = items
      .map((e, i) => [e, i])
      .filter(([e, i]) => i > cursor && kindOf(e) === b.needs);
    const usable = free.slice(0, Math.max(b.count[0], free.length - reserve));
    let take = [];
    if (b.pick === "strongest" && usable.length) {
      const best = usable.reduce((m, x) =>
        strength(x[0]) > strength(m[0]) ? x : m,
      );
      take = [strength(best[0]) >= 0 ? best : usable[usable.length - 1]];
    } else take = usable.slice(0, b.count[1]);
    if (take.length < b.count[0])
      missing.push(
        `beat ${b.id}: needs a ${b.needs}${session ? ` in session ${session}` : ""}`,
      );
    for (const [e, i] of take) {
      cursor = i;
      if (b.split_result) picked.push(slot(e, "call"), slot(e, "follow"));
      else picked.push(slot(e));
    }
  });
  // Too long for the asked length: drop optional scenes from the end first.
  const limit = seconds * fmt.rules.length[1];
  const total = () => picked.reduce((n, s) => n + s.dur, 0);
  while (seconds && total() > limit) {
    const i = picked.findLastIndex((s) => s.optional);
    if (i < 0) break;
    picked.splice(i, 1);
  }
  const scenes = picked.map(({ optional, dur, ...s }, i) => ({
    id: i + 1,
    ...s,
  }));
  return { scenes, session, missing };
}

const STRUCTURE = ["id", "scene", "footage", "beat", "part"];

/** The writer's storyboard poured into the skeleton: structure from code, words from the writer (by position). */
export function mergeFill(sk, written) {
  const ws = written?.scenes || [];
  return {
    ...written,
    scenes: sk.map((k, i) => {
      const w = { say: "", ...(ws[i] || {}) };
      for (const key of STRUCTURE) delete w[key];
      return {
        id: k.id,
        scene: k.scene,
        ...(k.footage ? { footage: k.footage } : {}),
        beat: k.beat,
        ...(k.part ? { part: k.part } : {}),
        ...w,
      };
    }),
  };
}

/** The writer's instructions for the skeleton: one line per slot. */
export function skeletonText(sk, evidence = []) {
  const shows = new Map(evidence.map((e) => [e.id, e.shows]));
  const line = (s) => {
    const what =
      s.part === "call"
        ? `a 1–2 word result call (the result in one word), said on the hit`
        : s.part === "follow"
          ? `the follow-up after the call: what the result means, at most ${s.max_words} words`
          : `at most ${s.max_words} words`;
    const clip = s.footage
      ? `${s.footage} ("${shows.get(s.footage) || ""}")`
      : "no clip";
    const lim = [
      s.screen.headline_words && `headline ≤ ${s.screen.headline_words} words`,
      s.screen.tagline_words && `tagline ≤ ${s.screen.tagline_words} words`,
    ]
      .filter(Boolean)
      .join(", ");
    return `- scene ${s.id} [${s.beat}] ${s.scene}, ${clip}: say ${what}${lim ? `; ${lim}` : ""}`;
  };
  return [
    "FILL THESE SLOTS (do not add, remove or reorder scenes; keep each scene's scene type and footage):",
    ...sk.map(line),
  ].join("\n");
}

const wordsIn = (t) =>
  String(t || "")
    .split(/\s+/)
    .filter(Boolean).length;

/** Lines longer than their slot allows (the format's max_words; a result call is 1-2 words). */
export function slotProblems(sb, fmt) {
  const beats = new Map((fmt?.beats || []).map((b) => [b.id, b]));
  return (sb.scenes || []).flatMap((s) => {
    const b = beats.get(s.beat);
    if (!b) return [];
    const [max, what] =
      s.part === "call"
        ? [
            2,
            `the ${s.beat} call is 1-2 words said on the hit (e.g. the result in one word)`,
          ]
        : [
            b.voice.max_words,
            `the ${s.beat} line is at most ${b.voice.max_words} words`,
          ];
    const n = wordsIn(s.say);
    return n > max ? [`scene ${s.id}: ${what}; it has ${n}`] : [];
  });
}

/** How a scene's line lands on its moment: the format's beat says, and a result's call is always on the hit. */
export const landsOf = (s, fmt) =>
  s.part === "call"
    ? "on-peak"
    : fmt.beats.find((b) => b.id === s.beat)?.voice.lands;

/** On-peak scenes whose footage has no peak time: voice timing skips the hit without a word, so say so. */
export function missingPeaks(scenes, footage, fmt) {
  const byId = new Map(footage.map((x) => [x.id, x]));
  const ids = [
    ...new Set(
      scenes
        .filter((s) => landsOf(s, fmt) === "on-peak")
        .map((s) => String(s.footage || ""))
        .filter((id) => byId.has(id) && byId.get(id).peak === undefined),
    ),
  ];
  return ids.length
    ? [
        `${ids.join(", ")} land on-peak but have no peak time, so the line isn't timed to the hit; find peaks with scripts/evidence/moments.py`,
      ]
    : [];
}
