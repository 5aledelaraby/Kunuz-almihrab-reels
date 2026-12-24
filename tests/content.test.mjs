import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { QURAN_PASSAGES, DUA_PASSAGES, SELECTED_PASSAGES, FLOWER_PASSAGES, RAMADAN_PASSAGES, PROPHETS, TAFSIR_AYAT } from "../tools/shared/content.mjs";
import { LANGS, intlHashtags } from "../tools/posts/langs.mjs";
import { hijriOf, hashtags } from "../tools/reels-studio/hijri.mjs";
import { buildQuiz, markTajweed, loadData } from "../tools/posts/quiz.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tanzil = new Set(
  readFileSync(path.join(root, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
    .split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|").slice(0, 2).join(":")),
);
const names = new Set(JSON.parse(readFileSync(path.join(root, "data/surah-names.json"), "utf8")).map((x) => x.number));
const all = [
  ...QURAN_PASSAGES.map((p) => ["quran", ...p]),
  ...DUA_PASSAGES.map((p) => ["dua", ...p]),
  ...SELECTED_PASSAGES.map((p) => ["selected", ...p]),
  ...RAMADAN_PASSAGES.map((p) => ["ramadan", ...p]),
  ...FLOWER_PASSAGES.map((f) => ["flower", f.surah, f.from, f.to]),
  ...PROPHETS.map((p) => ["prophet", p[3], p[4], p[5]]),
  ...TAFSIR_AYAT.map(([s, a]) => ["tafsir", s, a, a]),
];

test("every listed ayah exists in the Tanzil file", () => {
  for (const [kind, s, from, to] of all) {
    assert.ok(from <= to, `${kind} ${s}:${from}-${to} is backwards`);
    for (let a = from; a <= to; a++) assert.ok(tanzil.has(`${s}:${a}`), `${kind} ${s}:${a} not found`);
  }
});

test("posts with an Arabic surah name in the frame have that name on file", () => {
  for (const [kind, s] of all) if (["prophet", "tafsir", "quran", "dua", "selected", "flower", "ramadan"].includes(kind)) assert.ok(names.has(s), `${kind}: no Arabic name for surah ${s}`);
});

test("no passage is listed twice inside one list", () => {
  for (const [nm, list] of [["quran", QURAN_PASSAGES], ["dua", DUA_PASSAGES], ["selected", SELECTED_PASSAGES], ["ramadan", RAMADAN_PASSAGES]]) {
    const keys = list.map((p) => p.join(":"));
    assert.equal(new Set(keys).size, keys.length, `${nm} has a duplicate`);
  }
});

// 2026-12-23: a list must not split one passage over two posts. Two entries of the same list may not be adjacent ayat of
// the same surah (2:152 and 2:153 as separate entries posted one passage on two different days), and no entry may start
// inside the range of another. A passage is always posted whole, in one Reel.
test("no list splits a passage across two entries", () => {
  for (const [nm, list] of [
    ["quran", QURAN_PASSAGES], ["dua", DUA_PASSAGES], ["selected", SELECTED_PASSAGES], ["ramadan", RAMADAN_PASSAGES],
    ["flower", FLOWER_PASSAGES.map((f) => [f.surah, f.from, f.to])],
  ]) {
    const sorted = [...list].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (let i = 1; i < sorted.length; i++) {
      const [s1, a1, b1] = sorted[i - 1], [s2, a2, b2] = sorted[i];
      if (s1 !== s2) continue;
      assert.ok(a2 > b1, `${nm}: ${s1}:${a1}-${b1} and ${s1}:${a2}-${b2} overlap or are adjacent, which splits one passage`);
    }
  }
});

// 2026-12-23: a passage that is too long must be stepped over at planning time, not discovered after a full render.
// The pace is the reciter's, so the same passage fits with one reciter and not with another. The cases below are the
// measured audio durations from EveryAyah, not estimates: 45.7 s, 90.0 s and 111.5 s.
test("the planning estimate matches the measured recitation", async () => {
  const { passageWords, estimatedSeconds, fitsTheReel, MAX_ESTIMATED_SECONDS } = await import("../tools/reels-studio/passage-length.mjs");
  const tanzil = readFileSync(path.join(root, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
    .split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|"))
    .map(([s, a, ...t]) => ({ surah: Number(s), ayah: Number(a), text: t.join("|") }));
  assert.ok(MAX_ESTIMATED_SECONDS < 90, "the estimate must stay under the gate, which is Facebook's limit too");
  // 87:1-9 read by Alafasy took 45.7 s and published; the estimate must let it through.
  assert.equal(passageWords(tanzil, 87, 1, 9), 38);
  assert.ok(estimatedSeconds(tanzil, 87, 1, 9, "ea:Alafasy_128kbps") <= 50, "87:1-9 with Alafasy is a 46 s recitation");
  assert.ok(fitsTheReel(tanzil, 87, 1, 9, "ea:Alafasy_128kbps"));
  // 55:1-13 read by Husary 64k took 111.5 s and the gate refused it; 78:1-16 read by Minshawy took 90.0 s.
  assert.ok(!fitsTheReel(tanzil, 55, 1, 13, "ea:Husary_64kbps"), "55:1-13 with Husary is 111 s");
  assert.ok(!fitsTheReel(tanzil, 78, 1, 16, "ea:Minshawy_Murattal_128kbps"), "78:1-16 with Minshawy is 90 s, at the limit");
  // Ayat al-Kursi must be able to post: 50 words, about 60 s with Alafasy, over the limit with a slow reciter.
  assert.ok(fitsTheReel(tanzil, 2, 255, 255, "ea:Alafasy_128kbps"), "2:255 must fit with a fast reciter");
  assert.ok(!fitsTheReel(tanzil, 2, 255, 255, "ea:Husary_64kbps"), "2:255 at 2.37 s a word does not fit");
});

// 2026-12-23: the planning check measures the recitation instead of estimating it. The network path is exercised by
// the run itself; here we pin the two things that must not drift: the limit, and the null that means "fall back".
test("the measured length keeps the same 90 second limit and falls back cleanly", async () => {
  const { measurePassageSeconds, REEL_LIMIT_SECONDS } = await import("../tools/reels-studio/audio-length.mjs");
  assert.equal(REEL_LIMIT_SECONDS, 90, "Facebook's Reels limit");
  assert.equal(measurePassageSeconds({ surah: 2, from: 285, to: 286, reciter: "not-an-everyayah-reciter", cacheDir: "/tmp/x" }), null);
  assert.equal(measurePassageSeconds({ surah: 2, from: 285, to: 286, reciter: undefined, cacheDir: "/tmp/x" }), null);
});

test("every language has every field and a name for every Prophet", () => {
  assert.ok(LANGS.length >= 8);
  for (const L of LANGS) {
    for (const f of ["code", "dir", "site", "meccan", "medinan", "read", "src", "textSrc", "surahHook", "pTag", "sTag"]) assert.equal(typeof L[f], "string", `${L.code}.${f}`);
    for (const f of ["prophetTitle", "prophetHook", "surahTitle", "verses", "mushaf", "rev"]) assert.equal(typeof L[f], "function", `${L.code}.${f}`);
    assert.equal(L.pbuh.length, 2);
    assert.ok(L.tags.length >= 6 && new Set(L.tags).size === L.tags.length, `${L.code} tags`);
    for (const p of PROPHETS) assert.ok(L.names[p[0]], `${L.code}: no name for ${p[0]}`);
  }
});

test("hijri date is sane and moves forward day by day", () => {
  let prev = null;
  for (let d = 0; d < 60; d++) {
    const h = hijriOf(new Date(Date.UTC(2026, 11, 19 + d, 12)));
    assert.ok(h.day >= 1 && h.day <= 30 && h.month >= 1 && h.month <= 12);
    if (prev) assert.ok(h.day === prev.day + 1 || h.day === 1, "date jumped");
    prev = h;
  }
});

test("hashtags: fixed ones always present, no repeats, different for different posts", () => {
  const d = new Date("2026-12-24T12:00:00Z");
  const h = hijriOf(d);
  const seen = new Set();
  for (let n = 0; n < 200; n++) {
    const t = hashtags({ n, date: d, h, isDua: n % 3 === 0 }).split(" ");
    assert.ok(t.includes("#كنوز_المحراب") && t.includes("#القرآن_الكريم"));
    assert.equal(new Set(t).size, t.length);
    seen.add(t.join(" "));
    for (const L of LANGS) {
      const x = intlHashtags(L, n, L.pTag).split(" ");
      assert.ok(x.includes("#كنوز_المحراب") && x.includes("#KunuzAlMihrab"));
      assert.equal(new Set(x).size, x.length);
    }
  }
  assert.ok(seen.size > 150);
});

test("workflow slots, scripts and table agree", () => {
  const wf = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
  const options = wf.match(/options: \[auto, (am,[^\]]+)\]/)[1].split(",").map((s) => s.trim());
  const table = [...wf.matchAll(/(\w+):\d+:\d+(?=[ "])/g)].map((m) => m[1]);
  const reelSlots = readFileSync(path.join(root, "tools/reels-studio/publish-reel.mjs"), "utf8").match(/const SLOTS = \[([^\]]+)\]/)[1].match(/\w+/g);
  const postSlots = readFileSync(path.join(root, "tools/posts/publish-post.mjs"), "utf8").match(/const SLOTS = \[([^\]]+)\]/)[1].match(/\w+/g);
  // x1 and x2 are the diagnostic audio Reels, y1..y3 the fixed try-out Reels: a dispatch option only, never scheduled.
  // k1..k4 (Ramadan Reels) are in the table too, but the workflow only adds them while the Hijri month is Ramadan.
  // z1 and z2 (tree Reels) are scheduled but are not in publish-reel's SLOTS list (that list sets the reciter rotation).
  const scripts = new Set([...reelSlots, ...postSlots, "x1", "x2", "y1", "y2", "y3", "z1", "z2", "k1", "k2", "k3", "k4"]);
  assert.deepEqual([...options].sort(), [...scripts].sort(), "dispatch options differ from the scripts' slots");
  // The table is deliberately a subset since 2026-12-24: the owner cut the day to thirteen posts, at least ninety
  // minutes apart, after Meta blocked the Page (code 368). Every scheduled slot must still be one a script knows, and
  // the count is pinned so a slot cannot be added back without deciding to raise the daily volume.
  const unknown = [...new Set(table)].filter((s) => !scripts.has(s));
  assert.deepEqual(unknown, [], "the schedule table names a slot no script handles");
  const daily = table.filter((s) => !/^k[1-4]$/.test(s)); // k1..k4 are only added while it is Ramadan
  assert.equal(daily.length, 14, "the schedule table should hold 14 slots (13 a day plus the weekly i1)");
});

test("every Story slot is a slot the schedule actually runs", () => {
  // A Story is made from the same video as its Reel, so a Story slot that is not in the schedule is a Story that
  // never happens: on 2026-12-24 the list still named d2, f2, s4 and d3 after those slots were cut, which silently
  // dropped four of the five daily Stories.
  const wf = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
  const table = new Set([...wf.matchAll(/(\w+):\d+:\d+(?=[ "])/g)].map((m) => m[1]));
  const story = readFileSync(path.join(root, "tools/reels-studio/publish-reel.mjs"), "utf8").match(/const STORY_SLOTS = \[([^\]]+)\]/)[1].match(/\w+/g);
  const missing = story.filter((s) => !table.has(s));
  assert.deepEqual(missing, [], "STORY_SLOTS names a slot the schedule never runs");
  assert.equal(story.length, 5, "five Stories a day is what the owner asked for");
});

test("the reciter list is not empty and has no duplicates", () => {
  const r = JSON.parse(readFileSync(path.join(root, "config/reciters.json"), "utf8")).enabled;
  assert.ok(r.length >= 1 && new Set(r).size === r.length);
});

test("every flower petal phrase is a run of words of its own ayah", () => {
  const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");
  const norm = (w) => bare(w).replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي");
  const text = new Map(
    readFileSync(path.join(root, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
      .split("\n").filter((l) => l && !l.startsWith("#")).map((l) => { const [s, a, ...t] = l.split("|"); return [`${s}:${a}`, t.join("|")]; }),
  );
  for (const f of FLOWER_PASSAGES) {
    const inText = (phrase, keys) => keys.some((k) => { const w = text.get(k).split(/\s+/).map(norm), q = phrase.split(/\s+/).map(norm); return w.some((_, i) => q.every((c, j) => w[i + j] === c || (j === 0 && w[i + j] === "و" + c))); });
    const keys = []; for (let a = f.from; a <= f.to; a++) keys.push(`${f.surah}:${a}`);
    assert.ok(inText(f.title, keys), `title "${f.title}" not found in ${f.surah}:${f.from}-${f.to}`);
    assert.ok(f.petals.length >= 3 && f.petals.length <= 8, `${f.surah}:${f.from} has ${f.petals.length} petals`);
    for (const [key, phrase] of f.petals) {
      const [s, a] = key.split(":").map(Number);
      assert.ok(s === f.surah && a >= f.from && a <= f.to, `${key} is outside the passage`);
      const words = text.get(key).split(/\s+/).map(norm);
      const want = phrase.split(/\s+/).map(norm);
      const ok = words.some((_, i) => want.every((w, j) => words[i + j] === w || (j === 0 && words[i + j] === "و" + w)));
      assert.ok(ok, `phrase "${phrase}" not found in ${key}`);
    }
  }
});

test("every enabled EveryAyah reciter has an Arabic name and each weight points at an enabled reciter", () => {
  const c = JSON.parse(readFileSync(path.join(root, "config/reciters.json"), "utf8"));
  for (const id of c.enabled.filter((x) => String(x).startsWith("ea:"))) {
    assert.ok(typeof c.names?.[id] === "string" && /[\u0600-\u06FF]/.test(c.names[id]), `no Arabic name for ${id}`);
  }
  for (const id of Object.keys(c.weights ?? {})) assert.ok(c.enabled.includes(id), `weight for a reciter that is not enabled: ${id}`);
});

test("interactive posts: questions and answers match, nothing undefined, Quran text untouched", async () => {
  const D = loadData(root);
  const base = Math.floor(Date.parse("2026-12-20T00:00:00Z") / 86_400_000);
  for (let d = 0; d < 40; d++) {
    const out = {};
    for (const slot of ["q1", "q2", "q4", "q5", "r1"]) {
      out[slot] = await buildQuiz(slot, { repo: root, dayNo: base + d, tag: "#x", reciters: ["أ", "ب", "ج", "د"] });
      assert.ok(!/undefined|NaN/.test(JSON.stringify(out[slot])), `${slot} day ${d}`);
    }
    // the question's answer is in the answers post
    assert.ok(out.r1.card.body.includes(out.q1.surahNo ? D.name(out.q1.surahNo) : "?"), `q1 answer day ${d}`);
    assert.ok(out.r1.card.body.includes(`سورة ${D.name(out.q2.surahNo)} (`), `q2 answer day ${d}`);
    assert.ok(out.r1.card.body.includes(`سورة ${D.name(out.q4.surahNo)}:`), `q4 answer day ${d}`);
    // q1: the shown words are the beginning of the real ayah
    const shown = out.q1.card.body.replace(/ ……$/, "");
    assert.ok([...D.byKey.values()].some((x) => x.s === out.q1.surahNo && x.text.startsWith(shown)), `q1 text day ${d}`);
  }
});

test("tajweed colouring only adds tags: the text of the ayah stays the Tanzil text", () => {
  const text = "لَقَدْ خَلَقْنَا ٱلْإِنسَٰنَ فِىٓ أَحْسَنِ تَقْوِيمٍ";
  const markup = 'لَقَ<tajweed class=qalaqah>دْ</tajweed> خَلَ<tajweed class=qalaqah>قْ</tajweed>نَا <tajweed class=ham_wasl>ٱ</tajweed>لْإِ<tajweed class=ikhafa>نس</tajweed>َ<tajweed class=madda_normal>ـٰ</tajweed>نَ ف<tajweed class=madda_obligatory>ِىٓ</tajweed> أَحْسَنِ تَ<tajweed class=qalaqah>قْ</tajweed>و<tajweed class=madda_permissible>ِي</tajweed>مٍ <span class=end>٤</span>';
  const html = markTajweed(text, markup, "qalaqah");
  assert.ok(html && html.includes('<span class="tj">'));
  assert.equal(html.replace(/<[^>]+>/g, ""), text);
  assert.equal(markTajweed(text, markup, "iqlab"), null, "a rule that is not in the ayah gives no colouring");
  assert.equal(markTajweed(text + " زيادة", markup, "qalaqah"), null, "texts that differ are refused");
});

test("footage registry: every clip has a source page, a licence, a verification date and a unique id", async () => {
  const { loadRegistry } = await import("../tools/reels-studio/footage.mjs");
  const { walk } = await import("../tools/reels-studio/scenes.mjs");
  const clips = loadRegistry(root);
  assert.ok(clips.length >= 6);
  assert.equal(new Set(clips.map((c) => c.id)).size, clips.length);
  assert.equal(new Set(clips.map((c) => c.url)).size, clips.length, "no clip is listed twice under one url");
  for (const c of clips) {
    assert.match(c.license, /Mixkit Stock Video Free License/);
    assert.match(c.page, /^https:\/\/mixkit\.co\/free-stock-video\//);
    assert.match(c.url, /^https:\/\/assets\.mixkit\.co\/.+\.mp4$/);
    assert.match(c.verified, /^\d{4}-\d{2}-\d{2}$/);
  }
  // consecutive Reels do not share clips until the library is used up
  const a = walk(clips, 10, 3).map((c) => c.id);
  const b = walk(clips, 11, 3).map((c) => c.id);
  assert.equal(a.filter((x) => b.includes(x)).length, 0);
});

test("text entrance: the opening phrase fades in before the recitation, later phrases are never partly faded", async () => {
  const { textFadeIn, TEXT_RISE_PX, TEXT_RISE_SEC } = await import("../tools/reels-studio/scenes.mjs");
  // the render leaves 0.4 s of silence in front of the first phrase: the fade uses it and ends on the first word
  assert.equal(textFadeIn(0, 0.4, 0), 0.4);
  assert.equal(textFadeIn(0, 0.9, 0.4), 0.45, "the fade never runs longer than 0.45 s");
  assert.equal(textFadeIn(0, 0.3, 0.2), 0.1, "and never shorter than 0.1 s");
  // every later phrase opens only 0.1 s before its first word, so it arrives at full opacity instead of fading
  assert.equal(textFadeIn(1, 12, 11.9), 0);
  assert.equal(textFadeIn(7, 30, 29.9), 0);
  // the rise is motion, not transparency, and it is small enough to read as arrival
  assert.ok(TEXT_RISE_SEC > 0 && TEXT_RISE_SEC <= 0.5);
  assert.ok(TEXT_RISE_PX > 0 && TEXT_RISE_PX <= 24);
});

test("AI disclosure: a Reel is labelled only when the render really made AI stills", async () => {
  const { aiLabel, AI_LABEL_FIELD, GRAPH_VERSION } = await import("../tools/shared/ai-label.mjs");
  assert.equal(AI_LABEL_FIELD, "is_ai_generated");
  // the field is documented for Graph API v27, so the publisher must not talk to anything older
  assert.ok(Number(GRAPH_VERSION.replace("v", "")) >= 27, "the AI label needs a Graph version that documents it");
  // footage-used.json: clip ids for a clip-only Reel, "ai:<theme>" for every AI picture the render made
  assert.equal(aiLabel(["mixkit-2213", "mixkit-4306", "mixkit-100188"]), false);
  assert.equal(aiLabel(["ai:desert", "mixkit-2213"]), true);
  assert.equal(aiLabel([]), false);
  assert.equal(aiLabel(undefined), false);
});

test("cuts: one gentle cross-fade, short enough that a phrase never dissolves under itself", async () => {
  const { TRANSITION, CROSSFADE } = await import("../tools/reels-studio/scenes.mjs");
  // owner's decision 2026-12-22: no wiping, sweeping or spinning between cuts, just the picture coming and going
  assert.equal(TRANSITION, "fade");
  assert.ok(CROSSFADE > 0 && CROSSFADE <= 0.6, "long enough to read as a fade, short enough not to smear");
  // the fade is centred on the cut, so half of it sits on each side of the cut and inside the shortest cut (3.5 s)
  assert.ok(CROSSFADE / 2 < 3.5, "the fade stays well inside the shortest cut");
});

test("theme choice: enough clips for the Reel, sharpest first, never the same theme twice in a row", async () => {
  const { pickTheme, bySharpness, clipHeight } = await import("../tools/reels-studio/scenes.mjs");
  const theme = (name, n, height) => ({ name, clips: Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, url: `https://assets.mixkit.co/videos/${i}/${i}-${height}.mp4` })) });
  const big = theme("big", 20, 2160);
  const thin = theme("thin", 3, 1080);
  // a 13-cut Reel never asks the thin theme for more backgrounds than it has
  for (let seed = 0; seed < 20; seed++) assert.equal(pickTheme([big, thin], seed, 13, "").name, "big");
  // when no theme is big enough the biggest one is used, not a small one, and nothing throws
  assert.equal(pickTheme([big, thin], 3, 50, "").name, "big");
  assert.equal(pickTheme([], 3, 5, ""), null);
  // consecutive Reels never land on the same theme while another one fits, and the choice moves around
  const four = ["a", "b", "c", "d"].map((n) => theme(n, 15, 2160));
  let prev = "";
  const seen = [];
  for (let seed = 0; seed < 12; seed++) {
    const t = pickTheme(four, seed, 13, prev);
    assert.notEqual(t.name, prev, `Reel ${seed} repeated the previous theme`);
    seen.push(t.name);
    prev = t.name;
  }
  assert.ok(new Set(seen).size >= 3, "the choice moves around the themes that fit");
  // one candidate left: the previous theme has to be used again rather than nothing
  assert.equal(pickTheme([thin], 5, 2, "thin").name, "thin");
  // the same Reel number always picks the same theme
  assert.equal(pickTheme(four, 7, 13, "a").name, pickTheme(four, 7, 13, "a").name);
  // sharpest clips first: a theme starts its cycle with its 2160 clips
  const mixed = bySharpness([
    { id: "lo", url: "https://assets.mixkit.co/videos/1/1-720.mp4" },
    { id: "hi", url: "https://assets.mixkit.co/videos/1/1-2160.mp4" },
    { id: "mid", url: "https://assets.mixkit.co/videos/1/1-1080.mp4" },
  ]);
  assert.deepEqual(mixed.map((c) => c.id), ["hi", "mid", "lo"]);
  assert.equal(clipHeight({ url: "https://assets.mixkit.co/active_storage/video_items/1/2/1-video-2160.mp4" }), 2160);
  assert.equal(clipHeight({ url: "https://x/no-height.mp4" }), 0);
});

test("backgrounds: one per cut, the same picture never twice in a row, every picture used", async () => {
  const { spread } = await import("../tools/reels-studio/scenes.mjs");
  const list = ["a", "b", "c", "d", "e"];
  const seq = spread(list, 12, 7);
  assert.equal(seq.length, 12);
  assert.deepEqual([...new Set(seq)].sort(), [...list].sort(), "every picture is used before any repeats");
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], "no picture twice in a row");
  // a Reel with fewer cuts than pictures still shows a different picture on every cut
  assert.equal(new Set(spread(list, 3, 1)).size, 3);
  // a single picture cannot vary, but it must not throw
  assert.deepEqual(spread(["only"], 4, 2), ["only", "only", "only", "only"]);
});

test("pixabay candidates: long nature clips only, no people or buildings, no key needed", async () => {
  const { pixabayCandidates } = await import("../tools/reels-studio/footage.mjs");
  const vid = (w) => ({ large: { url: "https://cdn.pixabay.com/x.mp4", width: w } });
  const c = pixabayCandidates({
    hits: [
      { id: 1, duration: 20, pageURL: "https://pixabay.com/videos/a-1/", tags: "waterfall, nature, river", videos: vid(3840) },
      { id: 2, duration: 20, pageURL: "https://pixabay.com/videos/b-2/", tags: "woman, beach", videos: vid(3840) },
      { id: 3, duration: 5, pageURL: "https://pixabay.com/videos/c-3/", tags: "sea", videos: vid(3840) },
      { id: 4, duration: 20, pageURL: "https://pixabay.com/videos/d-4/", tags: "forest, city", videos: vid(3840) },
    ],
  });
  assert.deepEqual(c.map((x) => x.id), ["pixabay-1"]);
  assert.equal(c[0].license, "Pixabay Content License");
});

test("ai budget: three Reels a day, at most one in each eight-hour block", async () => {
  const { aiBudget, AI_REELS_PER_DAY, AI_BLOCK_HOURS } = await import("../tools/shared/budget.mjs");
  assert.equal(AI_REELS_PER_DAY, 3);
  assert.equal(AI_BLOCK_HOURS, 8);
  const ai = (at) => ({ at, clips: ["ai:desert"] });
  const clips = (at) => ({ at, clips: ["mixkit-1", "mixkit-2"] });
  const now = new Date("2026-12-22T09:00:00Z"); // block 1

  assert.deepEqual(aiBudget([], now), { used: 0, inBlock: 0, block: 1, allowed: true });
  assert.deepEqual(aiBudget(undefined, now), { used: 0, inBlock: 0, block: 1, allowed: true });

  // yesterday's AI Reels and today's clip Reels do not use the budget
  assert.equal(aiBudget([ai("2026-12-21T09:00:00Z"), clips("2026-12-22T09:30:00Z")], now).allowed, true);

  // one already in this block: the next Reel of the block uses the clips, though the day still has room
  const sameBlock = aiBudget([ai("2026-12-22T08:30:00Z")], now);
  assert.equal(sameBlock.used, 1);
  assert.equal(sameBlock.inBlock, 1);
  assert.equal(sameBlock.allowed, false);

  // two in earlier blocks and none in this one: this is the third and last of the day
  const third = aiBudget([ai("2026-12-22T00:10:00Z"), ai("2026-12-22T03:00:00Z")], now);
  assert.equal(third.used, 2);
  assert.equal(third.inBlock, 0);
  assert.equal(third.allowed, true);

  // three already today: nothing more, even with the block free
  const spent = aiBudget([ai("2026-12-22T00:10:00Z"), ai("2026-12-22T03:00:00Z"), ai("2026-12-22T04:00:00Z")], now);
  assert.equal(spent.used, 3);
  assert.equal(spent.allowed, false);
});

test("posting log: trimmed to the last two weeks so the state branch stops growing", async () => {
  const { trimLog, LOG_DAYS } = await import("../tools/shared/log.mjs");
  assert.equal(LOG_DAYS, 14);
  const now = new Date("2026-12-22T12:00:00Z");
  const at = (days) => ({ key: `k${days}`, at: new Date(now.getTime() - days * 86_400_000).toISOString() });
  const kept = trimLog([at(0), at(13), at(15), at(60)], now);
  assert.deepEqual(kept.map((e) => e.key), ["k0", "k13"]);
  // the boundary day itself is kept
  assert.equal(trimLog([at(14)], now).length, 1);
  // nothing datable is dropped, and junk input does not throw
  assert.equal(trimLog([{ key: "no-date" }], now).length, 1);
  assert.deepEqual(trimLog(undefined, now), []);
});

test("footage: no clip is about a person or a pet", async () => {
  const { loadRegistry } = await import("../tools/reels-studio/footage.mjs");
  const reg = loadRegistry(root);
  // Five clips of gardeners, a surfer and a hand with a chocolate bunny were in the library until 2026-12-22: nothing
  // that puts a person in a Quran Reel belongs in it, and the pixabay path has always refused them.
  const people = /\b(people|person|man|men|woman|women|girl|boy|child|children|baby|family|couple|face|portrait|hand|hands|gardener|surfer|tourist|crowd|dog|cat|puppy|kitten)\b/i;
  const bad = reg.filter((c) => people.test(c.title));
  assert.deepEqual(bad.map((c) => c.id), [], "a clip with a person or a pet in the title");
});

test("footage: no decorative-pattern clips in the library", async () => {
  const { loadRegistry } = await import("../tools/reels-studio/footage.mjs");
  const reg = loadRegistry(root);
  assert.equal(reg.filter((c) => c.category === "islamic").length, 0);
  assert.ok(!reg.some((c) => /geometric|arabesque|pattern|ornament/i.test(c.title)));
});

test("frame: the Facebook mark is gone, the designer credit stays", () => {
  // Owner's decisions, 2026-12-23: the blue Facebook mark (#1877F2) comes out of the Reel for good, and the
  // "Designed by ..." line stays. Both live in tools/reels-studio/labels.mjs now.
  const labels = readFileSync(path.join(root, "tools/reels-studio/labels.mjs"), "utf8");
  const cine = readFileSync(path.join(root, "tools/reels-studio/cine.mjs"), "utf8");
  assert.ok(!/#1877F2/i.test(labels + cine), "the Facebook logo is drawn again");
  assert.ok(/Designed by KHALED ELARABY/.test(labels), "the designer credit was dropped");
  assert.ok(/kunuzalmihrab\.com/.test(labels), "the footer keeps the site address");
  assert.ok(/كنوز المحراب/.test(labels), "the footer keeps the page name");
});

test("reference on screen: surah name and ayah number, in Arabic and in English", async () => {
  const { passageRef, ayahCard, footer } = await import("../tools/reels-studio/labels.mjs");
  // Arabic Reels: Arabic surah name from data/surah-names.json, Arabic-Indic digits
  assert.equal(passageRef("ar", "الأعلى", 2, 2), "سورة الأعلى · الآية ٢");
  assert.equal(passageRef("ar", "الأعلى", 1, 9), "سورة الأعلى · الآيات ١–٩");
  assert.equal(passageRef("ar", "البقرة", 255, 255), "سورة البقرة · الآية ٢٥٥");
  // English Reels: the Quran Foundation chapter name, Latin digits
  assert.equal(passageRef("en", "Al-A'la", 2, 2), "Surah Al-A'la · Ayah 2");
  assert.equal(passageRef("en", "Al-A'la", 1, 9), "Surah Al-A'la · Ayat 1–9");
  // a surah with no name shows the ayah part alone rather than a broken line
  assert.equal(passageRef("ar", "", 2, 2), "الآية ٢");
  assert.equal(passageRef("en", "", 2, 2), "Ayah 2");
  // the reference is the only line under the ayah (owner's choice, 2026-12-23), and the footer is unchanged
  const card = ayahCard({ lang: "ar", text: "ٱلَّذِى خَلَقَ فَسَوَّىٰ", en: "", ayah: 2, name: "الأعلى" });
  assert.ok(card.includes("سورة الأعلى · الآية ٢"));
  assert.ok(!card.includes(">الآية ٢<"), "the bare ayah number is gone");
  const f = footer();
  assert.ok(f.includes("kunuzalmihrab.com") && f.includes("كنوز المحراب") && f.includes("Designed by KHALED ELARABY"));
  assert.ok(!f.includes("سورة"), "the footer carries no reference");
});

test("long ayat: the card grows, the reference stays on one line, nothing reaches the footer", async () => {
  const g = await import("../tools/reels-studio/labels.mjs");
  // the card stops 60 px above the footer, so the reference line can never be drawn over it
  assert.ok(g.CARD_BOTTOM_LIMIT < g.FOOTER_TOP, "the card's lowest point stays above the footer");
  assert.ok(g.FOOTER_TOP - g.CARD_BOTTOM_LIMIT >= 40, "and leaves it room to breathe");
  // a long ayah starts higher, but never under Facebook's top overlay
  assert.ok(g.CARD_MIN_TOP > 270, "the card never starts under the top overlay");
  // the reference shrinks to stay on one line, and the floor stays readable
  assert.ok(g.REF_FONT_FLOOR >= 18 && g.REF_FONT_FLOOR < g.REF_FONT_START);
  // the card keeps its old height as a minimum, so a short ayah does not move
  assert.equal(g.CARD_MIN_HEIGHT, 480);
});

