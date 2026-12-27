/* global process, console, fetch */
// Makes one Reel, ready to publish, on a GitHub Actions runner (or locally):
//   plan (rotation) -> duplicate check -> render -> measure -> quality gate -> caption -> <outDir>/post.json.
// It posts nothing: tools/publish/publish.mjs does, and a dry run simply leaves that step out.
// Usage: node tools/reels-studio/publish-reel.mjs <slot: am|s2|s3|s4|pm|d1..d5|e1..e10> <outDir> <stateFile>
// Env: REELS_DATE (YYYY-MM-DD, the planned day). Exits 0 on a clean skip (already done) and 1 on any failure.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { QURAN_PASSAGES, DUA_PASSAGES, SELECTED_PASSAGES, FLOWER_PASSAGES, RAMADAN_PASSAGES } from "../shared/content.mjs";
import { hijriOf, hashtags, hashtagsEn } from "./hijri.mjs";
import { aiLabel } from "../shared/ai-label.mjs";
import { isTaken } from "../shared/log.mjs";
import { PASSAGE_GROUPS, inTurn, placeOf, recentPassages } from "../shared/rotation.mjs";
import { passageWords, estimatedSeconds, MAX_ESTIMATED_SECONDS } from "./passage-length.mjs";
import { measurePassageSeconds, REEL_LIMIT_SECONDS } from "./audio-length.mjs";

const repo = path.resolve(import.meta.dirname, "../..");
const [slot, outArg, stateArg] = process.argv.slice(2);
// Five Stories a day, mixed on purpose and spread over the day: a selected passage (e1, early), a dua (d1),
// a flower (f1, morning), the English Reel (g1, noon) and the evening Quran Reel (pm). Every one of these is in the
// workflow's schedule; the old list named slots that no longer run (d2, f2, s4, d3) and silently cost four Stories.
const STORY_SLOTS = ["e1", "d1", "f1", "g1", "pm"];
const SLOTS = ["am", "s2", "s3", "s4", "pm", "d1", "d2", "d3", "e1", "e2", "f1", "f2", "f3", "g1", "g2"]; // g1, g2: English Reels
// Dispatch-only slots (never scheduled): three Reels for the owner to try on Facebook, 2026-12-20. Each has its own sheikh, a passage
// from the middle of a surah (all three passages are in the verified lists in shared/content.mjs) and its own template.
const IS_TREE_SLOT = (x) => x === "z1" || x === "z2";
const IS_RAMADAN_SLOT = (x) => /^k[1-4]$/.test(x); // Ramadan Reels: scheduled only while the Hijri month is Ramadan (see the workflow)
const FIXED = {
  y1: { passage: [41, 30, 31], reciter: "ea:Alafasy_128kbps", template: "cine" },
  y2: { passage: [18, 46, 46], reciter: "ea:MaherAlMuaiqly128kbps", template: "cine" },
  y3: { passage: [50, 16, 16], reciter: "ea:Husary_128kbps", template: "cine" },
};
if ((!SLOTS.includes(slot) && slot !== "x1" && slot !== "x2" && !FIXED[slot] && !IS_TREE_SLOT(slot) && !IS_RAMADAN_SLOT(slot)) || !outArg || !stateArg) {
  console.error("usage: node publish-reel.mjs <am|s2|s3|s4|pm> <outDir> <stateFile>");
  process.exit(1);
}
const out = path.resolve(outArg);
const stateFile = path.resolve(stateArg);
const date = process.env.REELS_DATE ?? new Date().toISOString().slice(0, 10);
const key = `${date}:${slot}`;
const log = (...a) => console.log(`[reels ${key}]`, ...a);

// ---- rotation pool (owner decision 2026-12-19: all templates, all catalogue reciters) ----
// Owner decision 2026-12-21: every Reel is rendered by cine.mjs (theme, transition, text position and camera move change per Reel).
const TEST_RECITER = {}; // slot -> reciter id, for A/B tests only (empty in normal use)
const RECITER_CONFIG = JSON.parse(readFileSync(path.join(repo, "config/reciters.json"), "utf8"));
// config.weights favours some reciters (default weight 1). A smooth weighted round robin spreads the favoured ones
// evenly through the rotation instead of putting their turns next to each other.
function spreadByWeight(ids, weights) {
  const w = ids.map((id) => Math.max(1, Math.floor(Number(weights[id] ?? 1))));
  const total = w.reduce((a, b) => a + b, 0);
  const cur = ids.map(() => 0);
  const rotation = [];
  for (let i = 0; i < total; i++) {
    ids.forEach((_, j) => (cur[j] += w[j]));
    const best = cur.indexOf(Math.max(...cur));
    cur[best] -= total;
    rotation.push(ids[best]);
  }
  return rotation;
}
const RECITERS = Array.isArray(RECITER_CONFIG.enabled) ? spreadByWeight(RECITER_CONFIG.enabled, RECITER_CONFIG.weights ?? {}) : null;
if (!Array.isArray(RECITERS) || RECITERS.length === 0) {
  console.error("config/reciters.json has no enabled reciters; nothing to publish");
  process.exit(1);
}
// The rotation moves RECITER_STEP places per Reel. 5 keeps a favoured reciter from landing on two Reels in a row;
// the step must share no factor with the rotation's length or part of the rotation would never be reached.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const RECITER_STEP = [5, 11, 7, 3, 1].find((k) => gcd(k, RECITERS.length) === 1);
// Short, complete passages (surah, from, to). Timing or length trouble moves on to the next one.

// Duas that are themselves Quran verses (whole ayat, text from the Tanzil file; surah, from, to). Slots d1..d5 use these.
// Each one was read against the Tanzil text; timing trouble moves on to the next one, as for every passage.

// Well-known passages (whole ayat, Tanzil text; surah, from, to). Slots e1..e10 use these. Too long, or timing trouble: next one.

const IS_TEST = slot === "x1" || slot === "x2"; // diagnostic audio Reels (x1: Quran Foundation reciters, x2: EveryAyah reciters), see audio-test.mjs
const IS_DUA = slot.startsWith("d");
const IS_RAMADAN = IS_RAMADAN_SLOT(slot);
const IS_FLOWER = slot.startsWith("f") || slot.startsWith("z"); // these slots keep their own passage list
const IS_EN = slot.startsWith("g"); // English Reel: English reading and English text under the Arabic ayah
// Caption only: no link and no fixed brand hashtags, for the first post after a block, when a link and brand tags make the
// post read as promotional. The video is untouched; only the words under it change. Env: REELS_CAPTION=plain.
const PLAIN_CAPTION = process.env.REELS_CAPTION === "plain";
const FIXED_TAGS_AR = ["#كنوز_المحراب", "#القرآن_الكريم"];
const FIXED_TAGS_EN = ["#KunuzAlMihrab", "#Quran"];
const plainTags = (s, fixed) => s.split(" ").filter((t) => t && !fixed.includes(t)).join(" ");
const EN = RECITER_CONFIG.english;
const PASSAGES = FIXED[slot] ? [FIXED[slot].passage] : IS_FLOWER ? FLOWER_PASSAGES.map((f) => [f.surah, f.from, f.to]) : IS_DUA ? DUA_PASSAGES : IS_RAMADAN ? RAMADAN_PASSAGES : slot.startsWith("e") ? SELECTED_PASSAGES : QURAN_PASSAGES;
const dayNo = Math.floor(Date.parse(date + "T00:00:00Z") / 86_400_000);
const n = dayNo * SLOTS.length + (SLOTS.indexOf(slot) >= 0 ? SLOTS.indexOf(slot) : 20 + Number(slot.slice(1)) + (IS_RAMADAN ? 5 : 0));
// Which passage of its list a slot shows. The slots that draw from one list take consecutive places of it, and each day moves on
// (tools/shared/rotation.mjs): every slot comes past every passage of its list, and no two slots show the same one on one day.
const GROUP = PASSAGE_GROUPS.find((g) => g.includes(slot));
const PN = GROUP ? placeOf(dayNo, GROUP.indexOf(slot), GROUP.length, PASSAGES.length) : n;
const dateObj = new Date(date + "T12:00:00Z");
const hijri = hijriOf(dateObj);
const NAMES = {
  7: "الشيخ مشاري راشد العفاسي",
  3: "الشيخ عبد الرحمن السديس",
  10: "الشيخ سعود الشريم",
  5: "الشيخ هاني الرفاعي",
  4: "الشيخ أبو بكر الشاطري",
  6: "الشيخ محمود خليل الحصري",
  9: "الشيخ محمد صديق المنشاوي",
  2: "الشيخ عبد الباسط عبد الصمد",
  97: "الشيخ ياسر الدوسري",
  161: "الشيخ خليفة الطنيجي",
  ...(RECITER_CONFIG.names ?? {}), // EveryAyah reciters ("ea:<folder>") are named in config/reciters.json
};

// ---- state / duplicate prevention ----
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { reels: [] };
// The theme of the newest Reel in the log, so this Reel does not land on the same one (see pickTheme in scenes.mjs).
// Older entries have no theme field; then there is nothing to avoid and the choice is free.
const PREV_THEME =
  [...(state.reels ?? [])].sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? ""))).find((r) => r.theme)?.theme ?? "";
if (state.reels.some((r) => r.key === key && isTaken(r))) {
  log("this slot is already published, or it is not certain that it is not; nothing to do");
  process.exit(0);
}

// ---- Tanzil text (verbatim file; only the basmala before ayah 1 is left out, as in apps/api/src/reels/tanzil.ts) ----
const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");
const tanzil = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => {
    const [s, a, ...r] = l.split("|");
    let text = r.join("|");
    if (a === "1" && s !== "1" && s !== "9") {
      const w = text.split(" ");
      if (bare(w[0]) === "بسم" && w.length > 4) text = w.slice(4).join(" ");
    }
    return { surah: Number(s), ayah: Number(a), text };
  });
const surahs = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8"));
const AD = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

function sh(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 1 << 28 });
  return r;
}

// Audio integrity (added 2026-12-20 after the owner heard dropouts on Facebook): decode the audio and look for
// stretches of digital silence inside the recitation and for samples at full scale. Returns { gaps, clipped }.
function audioIntegrity(video) {
  const sd = spawnSync("ffmpeg", ["-v", "info", "-nostats", "-i", video, "-vn", "-af", "silencedetect=n=-70dB:d=0.25", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const starts = [...String(sd.stderr).matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...String(sd.stderr).matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  // a gap counts only when speech exists both before and after it (the intro and the tail are silent on purpose)
  const dur = Number(String(sd.stderr).match(/Duration: (\d+):(\d+):([\d.]+)/)?.slice(1).reduce((a, x) => a * 60 + Number(x), 0));
  const gaps = starts.filter((st, i) => st > 1.0 && ends[i] !== undefined && ends[i] < dur - 0.2);
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", video, "-vn", "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const pcm = new Int16Array(raw.stdout.buffer, raw.stdout.byteOffset, Math.floor(raw.stdout.byteLength / 2));
  let clipped = 0;
  for (let i = 0; i < pcm.length; i++) if (pcm[i] >= 32767 || pcm[i] <= -32768) clipped++;
  return { gaps, clipped };
}
function gate(v) {
  const probe = v.ffprobe;
  const vs = probe.streams.find((s) => s.codec_type === "video");
  const as = probe.streams.find((s) => s.codec_type === "audio");
  const [num, den] = vs.r_frame_rate.split("/").map(Number);
  const fps = num / den;
  const dur = Number(probe.format.duration);
  const checks = [
    ["resolution 9:16", vs.width * 16 === vs.height * 9 && vs.width >= 540],
    ["integer fps 24-60", Number.isInteger(fps) && fps >= 24 && fps <= 60],
    ["duration 3-90 s", dur >= 3 && dur <= 90],
    ["h264 yuv420p", vs.codec_name === "h264" && vs.pix_fmt === "yuv420p"],
    [
      "aac 48 kHz stereo >=128 kbps",
      !!as &&
        as.codec_name === "aac" &&
        Number(as.sample_rate) === 48000 &&
        as.channels === 2 &&
        Number(as.bit_rate) >= 128000,
    ],
    [
      "loudness -17.5..-14.5 LUFS",
      v.loudnessLufs !== null && v.loudnessLufs >= -17.5 && v.loudnessLufs <= -14.5,
    ],
    ["true peak <= -1.0 dBFS", v.truePeakDb !== null && v.truePeakDb <= -1.0],
  ];
  return checks;
}

// English Reels: the English text of each ayah and the surah's English name come from the Quran Foundation API during the run
// (nothing is stored). Footnote marks are removed; the words are kept exactly as the translator wrote them.
async function englishFor(surah, from, to) {
  const get = async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": "kunuz-reels/1.0" } });
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    return res.json();
  };
  const tr = [];
  for (let a = from; a <= to; a++) {
    const j = await get(`https://api.quran.com/api/v4/quran/translations/${EN.translation_id}?verse_key=${surah}:${a}`);
    const text = String(j.translations?.[0]?.text ?? "")
      .replace(/<sup[^>]*>.*?<\/sup>/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) throw new Error(`no English text for ${surah}:${a}`);
    tr.push({ key: `${surah}:${a}`, text });
  }
  const c = await get(`https://api.quran.com/api/v4/chapters/${surah}?language=en`);
  const name = c.chapter?.name_simple;
  if (!name) throw new Error("no English surah name");
  const ayahs = from === to ? `Ayah ${from}` : `Ayat ${from}–${to}`;
  return { tr, name, line: `Surah ${name} · ${ayahs}`, ayahs };
}

// ---- AI pictures: only when tools/shared/ai-quota.mjs booked them for this Reel ----
const booking = existsSync(path.join(out, "ai.json")) ? JSON.parse(readFileSync(path.join(out, "ai.json"), "utf8")) : { allowed: false, why: "no pictures were booked" };
let aiAllowed = booking.allowed, aiWhy = booking.why;
const aiUsed = { spent: 0, usedUp: false };
log(`AI pictures: ${aiAllowed ? "yes" : `no (${aiWhy})`}`);

// ---- plan, render, gate; on a timing or gate failure move on to the next passage (at most 6 tries) ----
let result = null;
if (IS_TEST) {
  const r = sh("node", [path.join(repo, "tools/reels-studio/audio-test.mjs"), path.join(out, "audiotest"), process.env.TEST_RECITERS ?? (slot === "x2" ? (RECITER_CONFIG.test_everyayah ?? []).map((f) => "ea:" + f).join(",") : "")].filter((x, i) => i < 2 || x));
  if (r.status !== 0) {
    console.error("audio test render failed:", String(r.stderr || r.stdout).slice(-600));
    process.exit(1);
  }
  const video = r.stdout.trim().split("\n").at(-1);
  const meas = JSON.parse(sh("node", [path.join(repo, "tools/reels-studio/measure.mjs"), video]).stdout);
  const checks = gate(meas);
  for (const [name, ok] of checks) log(`gate ${ok ? "PASS" : "FAIL"}: ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exit(1);
  result = { surah: 1, from: 1, to: 1, reciter: 0, template: "audiotest", video, meas };
}
for (let attempt = 0; attempt < 6 && !result; attempt++) {
  // The passage is the first one from this point in the rotation that is estimated to fit the 90 s gate. A passage that
  // is too long is stepped over here, before anything is rendered, instead of being discovered after a full render.
  // The reciter is chosen first, because the recitation's pace is the reciter's: the same passage fits or does not
  // depending on who reads it.
  let reciter = RECITERS[(n * RECITER_STEP + 1 + attempt) % RECITERS.length];
  // A/B tests 2026-12-20 (find out whether the dropouts depend on the reciter or on quiet pauses)
  if (TEST_RECITER[slot]) reciter = TEST_RECITER[slot];
  if (IS_EN) reciter = EN.reader;
  if (FIXED[slot]) reciter = FIXED[slot].reciter;
  let pick = null, skipped = 0;
  // Several lists hold the same well-known passages, and a passage that is too long hands its turn to the next one, so the
  // turn alone does not keep a passage from coming back within days. What the last week's Reels showed goes to the end.
  for (const cand of inTurn(PASSAGES, PN + attempt, recentPassages(state.reels, dateObj))) {
    // Measure the recitation rather than estimate it: the same files the renderer will download, timed. Only when a
    // download or probe fails does it fall back to the word estimate, which is deliberately pessimistic.
    const measured = measurePassageSeconds({ surah: cand[0], from: cand[1], to: cand[2], reciter, cacheDir: path.join(out, "audio") });
    const over = measured !== null
      ? measured > REEL_LIMIT_SECONDS
      : estimatedSeconds(tanzil, cand[0], cand[1], cand[2], reciter) > MAX_ESTIMATED_SECONDS;
    if (over) {
      if (skipped < 4) {
        const how = measured !== null ? `${measured} s measured` : `${estimatedSeconds(tanzil, cand[0], cand[1], cand[2], reciter)} s estimated`;
        log(`skip ${cand[0]}:${cand[1]}-${cand[2]}: ${how} with ${reciter}, over ${REEL_LIMIT_SECONDS} s`);
      }
      skipped++;
      continue;
    }
    pick = cand;
    break;
  }
  if (!pick) {
    log(`no passage in this list is estimated to fit ${MAX_ESTIMATED_SECONDS} s; nothing to render`);
    break;
  }
  if (skipped) log(`stepped over ${skipped} passage(s) that would not fit`);
  const [surah, from, to] = pick;
  const template = "cine";
  let en = null;
  if (IS_EN) {
    try {
      en = await englishFor(surah, from, to);
    } catch (e) {
      log("English text unavailable:", e.message);
      continue;
    }
  }
  const dir = path.join(out, `try${attempt}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  log(`plan: ${surah}:${from}-${to}, reciter ${reciter}, template ${template}`);
  const r = sh("node", [path.join(repo, "tools/reels-studio/cine.mjs"), dir], {
    SURAH: String(surah),
    FROM: String(from),
    TO: String(to),
    RECITER: String(reciter),
    FOOTAGE_SEED: String(n + attempt),
    PREV_THEME,
    AI_PICTURES: aiAllowed ? "1" : "0",
    AI_WHY: aiWhy ?? "",
    TR_JSON: en ? JSON.stringify(en.tr) : "",
    EN_SURAH: en ? en.name : "",
  });
  const madeFile = path.join(dir, "ai-made.json");
  if (aiAllowed && existsSync(madeFile)) {
    const made = JSON.parse(readFileSync(madeFile, "utf8"));
    aiUsed.spent += made.spent;
    aiUsed.usedUp ||= made.usedUp;
    // The booking is for one set of pictures. If this try does not pass, the next one uses the clips.
    if (made.spent || made.usedUp) { aiAllowed = false; aiWhy = made.usedUp ? "Cloudflare: the free allowance of the day is used up" : "the AI pictures went into a try that did not pass"; }
  }
  if (r.status !== 0) {
    log("render failed:", String(r.stderr || r.stdout).slice(-600));
    continue;
  }
  // The child's stderr holds what it reported without failing the render (an AI picture it could not make,
  // for one). Keeping it out of the log is why a silent fallback to the clips stayed invisible.
  if (r.stderr && r.stderr.trim()) log("render notes:", r.stderr.trim().slice(-400));
  const video = path.join(dir, `${template}.mp4`);
  const m = sh("node", [path.join(repo, "tools/reels-studio/measure.mjs"), video]);
  if (m.status !== 0) {
    log("measure failed");
    continue;
  }
  const meas = JSON.parse(m.stdout);
  const checks = gate(meas);
  const ai = audioIntegrity(video);
  checks.push(["no digital silence inside the recitation", ai.gaps.length === 0]);
  checks.push(["no clipped samples", ai.clipped === 0]);
  if (ai.gaps.length) log("silence gaps start at (s):", ai.gaps.join(", "));
  for (const [name, ok] of checks) log(`gate ${ok ? "PASS" : "FAIL"}: ${name}`);
  if (checks.some(([, ok]) => !ok)) {
    const st = meas.ffprobe.streams.map((x) => `${x.codec_type}:${x.codec_name}/${x.pix_fmt ?? x.sample_rate}`);
    log("streams seen:", st.join(" | "), "| ffmpeg:", sh("ffmpeg", ["-version"]).stdout.split("\n")[0]);
  }
  if (checks.some(([, ok]) => !ok)) continue;
  const usedFile = path.join(dir, "footage-used.json");
  const clips = existsSync(usedFile) ? JSON.parse(readFileSync(usedFile, "utf8")) : undefined;
  const backgroundsFile = path.join(dir, "backgrounds.json");
  const backgrounds = existsSync(backgroundsFile) ? JSON.parse(readFileSync(backgroundsFile, "utf8")) : undefined;
  if (backgrounds) log(`backgrounds: ${backgrounds.ai} AI pictures, ${backgrounds.clips} video clips${backgrounds.why ? ` (${backgrounds.why})` : ""}`);
  // cine.mjs prints the theme it chose; the log keeps it so the next Reel can avoid it
  const theme = String(r.stdout).match(/^theme ([a-z]+),/m)?.[1];
  result = { surah, from, to, reciter, template, video, meas, en, clips, theme, backgrounds };
}
// Only written here, at an orderly end: without this file ai-quota.mjs keeps the whole booking, so a killed render counts
// as ten pictures and never as none.
if (aiUsed.spent || booking.allowed) writeFileSync(path.join(out, "ai-used.json"), JSON.stringify(aiUsed));
if (!result) {
  console.error("no passage passed the quality gate");
  process.exit(1);
}

// ---- caption: Tanzil text verbatim, reference, reciter, link ----
const ayat = IS_TEST ? [] : tanzil.filter((a) => a.surah === result.surah && a.ayah >= result.from && a.ayah <= result.to);
const surahAr = surahs.find((x) => x.number === result.surah)?.nameArabic ?? "";
const range =
  result.from === result.to ? `الآية ${AD(result.from)}` : `الآيات ${AD(result.from)}–${AD(result.to)}`;
const captionEn = () => [
  ayat.map((a) => a.text.split(/\s+/).filter(Boolean).join(" ")).join(" "),
  result.en.tr.map((x) => x.text).join(" "),
  `${result.en.line} (${result.surah}:${result.from === result.to ? result.from : result.from + "–" + result.to})`,
  `English translation (${EN.translation}) read by ${EN.reader_name}\nQuran data provided by Quran Foundation`,
  ...(PLAIN_CAPTION ? [] : [`https://kunuzalmihrab.com/en/quran/${result.surah}`]),
  "Kunuz Al-Mihrab · kunuzalmihrab.com",
  PLAIN_CAPTION
    ? plainTags(hashtagsEn({ n, date: dateObj, h: hijri }), FIXED_TAGS_EN)
    : hashtagsEn({ n, date: dateObj, h: hijri }),
].join("\n\n");
const caption = IS_EN ? captionEn() : IS_TEST
  ? "اختبار صوت داخلي: قرّاء بالترتيب. سيُحذف بعد الفحص.\nبيانات القرآن مقدّمة من Quran Foundation"
  : [
  ...(IS_DUA ? ["دعاء من القرآن الكريم"] : []),
  ...(IS_RAMADAN ? ["رمضان كريم 🌙"] : []),
  ayat.map((a) => a.text.split(/\s+/).filter(Boolean).join(" ")).join(" "),
  `سورة ${surahAr} · ${range}`,
  `${NAMES[result.reciter] ? "القارئ: " + NAMES[result.reciter] + "\n" : ""}بيانات القرآن مقدّمة من Quran Foundation`,
  ...(PLAIN_CAPTION ? [] : [`https://kunuzalmihrab.com/ar/quran/${result.surah}`]),
  "كنوز المحراب · kunuzalmihrab.com",
  PLAIN_CAPTION
    ? plainTags(hashtags({ n, date: dateObj, h: hijri, isDua: IS_DUA }), FIXED_TAGS_AR)
    : hashtags({ n, date: dateObj, h: hijri, isDua: IS_DUA }),
].join("\n\n");
// Credit (restored 2026-12-20 after Quran Foundation's written reply: video use is allowed on condition that the video or its
// caption credits Quran Foundation and names the reciter). The Tanzil line is still left out at the owner's request.
writeFileSync(path.join(out, "caption.txt"), caption);
log("caption ready (" + caption.length + " chars)");

// ---- the job for tools/publish/publish.mjs, which puts it on the Page. Nothing here talks to Facebook. ----
copyFileSync(result.video, path.join(out, "final.mp4"));
const job = {
  key,
  kind: "reel",
  file: "final.mp4",
  caption,
  ai: aiLabel(result.clips), // true only when this render really made AI stills, so a clip-only Reel is never labelled
  story: STORY_SLOTS.includes(slot),
  seconds: Number(result.meas?.ffprobe?.format?.duration),
  entry: {
    surah: result.surah,
    from: result.from,
    to: result.to,
    reciter: result.reciter,
    template: result.template,
    theme: result.theme,
    clips: result.clips,
    backgrounds: result.backgrounds,
    loudness: result.meas.loudnessLufs,
  },
};
writeFileSync(path.join(out, "post.json"), JSON.stringify(job, null, 2) + "\n");
console.log(JSON.stringify({ key, ...job.entry }));
