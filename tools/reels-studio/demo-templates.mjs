/* global window, document, console, process */
// Reels Studio: template-library demo (internal review only, nothing is published).
// One engine, many "worlds". Text comes verbatim from the repository dataset, word timing from the
// Quran Foundation chapter-recitation segments, audio is fetched for the test and deleted afterwards.
// usage: node tools/reels-studio/demo-templates.mjs <outDir> [templateId ...]
import { createRequire } from "node:module";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRegistry, pick, fetchClip, buildBackground, pixabayClip, diversify } from "./footage.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const require = createRequire(path.join(repo, "package.json"));
const { chromium } = require("playwright");

const PLATE = process.env.PLATE; // optional background video for the `plate` template
const ALL = ["niche", "geometry", "light", "dunes", "night", "wave", "minimal", "typo"];
const out = path.resolve(process.argv[2] ?? "/tmp/templates");
const templates = process.argv.slice(3).length ? process.argv.slice(3) : ALL;
const FPS = 30;
const W = 1080;
const H = 1920;
// the footage template starts the recitation sooner (0.5 s instead of 0.9 s) and keeps a shorter silent tail
const FOOT = templates.includes("footage");
const PRE = FOOT ? 0.5 : 0.9;
mkdirSync(out, { recursive: true });
const work = path.join(out, "work");
mkdirSync(work, { recursive: true });
const fail = (msg) => {
  console.error("QUALITY GATE FAILED: " + msg);
  process.exit(2);
};

// 1. canonical text: the verbatim Tanzil file (same reading rule as apps/api/src/reels/tanzil.ts:
//    only the basmala that Tanzil puts in front of ayah 1 of most surahs is left out)
const surah = Number(process.env.SURAH ?? 112);
const FROM = Number(process.env.FROM ?? 1);
const TO = Number(process.env.TO ?? 999);
const RECITER = process.env.RECITER?.startsWith("ea:") ? process.env.RECITER : Number(process.env.RECITER ?? 7);
const RECITERS_AR = {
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
};
if (!RECITERS_AR[RECITER] && !String(RECITER).startsWith("ea:")) throw new Error("unknown reciter " + RECITER);
const AD = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const surahAr = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8")).find(
  (x) => x.number === surah,
).nameArabic;
const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");
const verses = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
  .split("\n")
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => {
    const [s, a, ...r] = l.split("|");
    let text = r.join("|");
    if (a === "1" && s !== "1" && s !== "9") {
      const w = text.split(" ");
      if (bare(w[0]) === "بسم" && w.length > 4) text = w.slice(4).join(" ");
    }
    return { key: `${s}:${a}`, surah: Number(s), ayah: Number(a), textUthmani: text };
  })
  .filter((a) => a.surah === surah && a.ayah >= FROM && a.ayah <= TO);
if (!verses.length) throw new Error("no ayat in range");
const rangeLabel =
  verses.length === 1
    ? `الآية ${AD(verses[0].ayah)}`
    : `الآيات ${AD(verses[0].ayah)}–${AD(verses[verses.length - 1].ayah)}`;

// English mode (Reels in English): TR_JSON is [{key, text}], the English text of each ayah (fetched by publish-reel.mjs
// during the run), shown under the Arabic ayah; SURAH_LINE replaces the Arabic surah line. The Arabic text stays as is.
const TR = process.env.TR_JSON ? JSON.parse(process.env.TR_JSON) : null;
if (TR) for (const v of verses) if (!String(TR.find((x) => x.key === v.key)?.text ?? "").trim()) fail(`${v.key}: no English text`);
const SURAH_LINE = process.env.SURAH_LINE ?? "";

// 2. audio + timing. Quran Foundation reciters (numeric id): one chapter file with word timing. EveryAyah reciters ("ea:<folder>"):
// one file per ayah, joined in order; the timing is each ayah's own start and end (no per-word timing exists for them).
const EA = String(RECITER).startsWith("ea:");
let stamps;
let audioFile;
if (EA) {
  const sub = String(RECITER).slice(3);
  const tag = sub.replace(/\W/g, "_");
  const wavs = [];
  stamps = [];
  let t = 0;
  for (const v of verses) {
    const f = path.join(work, `ea-${tag}-${surah}-${v.ayah}.mp3`);
    const url = `https://everyayah.com/data/${sub}/${String(v.surah).padStart(3, "0")}${String(v.ayah).padStart(3, "0")}.mp3`;
    if (!existsSync(f)) execFileSync("curl", ["-sf", "-A", "kunuz-reels/1.0", "-o", f, url]);
    const wav = f.replace(/\.mp3$/, ".wav");
    // trim the silence at both ends of each ayah file, keeping a little, so the joined recitation flows
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", f, "-ac", "2", "-ar", "48000", "-af",
      "silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.12,areverse", wav]);
    const d = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav]).toString());
    wavs.push(wav);
    stamps.push({ verse_key: v.key, timestamp_from: Math.round(t * 1000), timestamp_to: Math.round((t + d) * 1000), segments: [] });
    t += d;
  }
  const listFile = path.join(work, `ea-${tag}-list.txt`);
  writeFileSync(listFile, wavs.map((w) => `file '${w}'`).join("\n"));
  audioFile = path.join(work, `ea-${tag}-${surah}-${FROM}-${TO}.wav`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", audioFile]);
} else {
  const meta = JSON.parse(
    execFileSync("curl", [
      "-sf",
      `https://api.quran.com/api/v4/chapter_recitations/${RECITER}/${surah}?segments=true`,
    ]).toString(),
  );
  stamps = meta.audio_file.timestamps;
  audioFile = path.join(work, `${RECITER}-${surah}.mp3`);
  if (!existsSync(audioFile)) execFileSync("curl", ["-sf", "-o", audioFile, meta.audio_file.audio_url]);
}
const firstStamp = stamps.find((x) => x.verse_key === verses[0].key);
if (!firstStamp) fail("no timing for the first ayah");
// word timing is used when the provider's segments match the text word for word; otherwise the ayah's own start and end
// (also from the provider) are used and the whole ayah shows at once. Nothing is ever estimated.
const wordsOk = (st, words) =>
  !!st && st.segments.length === words.length && st.segments.every(([i, from, to], k) => i === k + 1 && to > from);
const firstWords = verses[0].textUthmani.split(/\s+/).filter(Boolean);
const T0 = Math.max(0, (wordsOk(firstStamp, firstWords) ? firstStamp.segments[0][1] : firstStamp.timestamp_from) - 50); // ms: 50 ms before the first word (or ayah)
const timeline = verses.map((v) => {
  const words = v.textUthmani.split(/\s+/).filter(Boolean); // stray spaces in the dataset are ignored; letters and marks are never touched
  const st = stamps.find((s) => s.verse_key === v.key);
  if (!st) fail(`${v.key}: no timing from the provider`);
  let ws;
  if (wordsOk(st, words)) {
    ws = st.segments.map(([, from, to], k) => ({ text: words[k], from: PRE + (from - T0) / 1000, to: PRE + (to - T0) / 1000 }));
  } else {
    if (!(st.timestamp_to > st.timestamp_from)) fail(`${v.key}: no usable timing`);
    console.log(`${v.key}: word timing does not match the text; using the ayah's own start and end`);
    const from = PRE + (st.timestamp_from - T0) / 1000;
    const to = PRE + (st.timestamp_to - T0) / 1000;
    ws = words.map((text) => ({ text, from, to }));
  }
  return { key: v.key, text: words.join(" "), start: ws[0].from, end: ws[ws.length - 1].to, words: ws };
});

// ---- "flower" template: a centre title and petals that open one by one, each petal a short phrase of the passage ----
// Every word shown is a word of the ayah itself (found by comparing the letters without marks); nothing is interpreted.
let flower = null;
if (process.env.FLOWER_JSON) {
  const F = JSON.parse(process.env.FLOWER_JSON);
  const norm = (w) => bare(w).replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي");
  const find = (v, phrase) => {
    const words = v.textUthmani.split(/\s+/).filter(Boolean);
    const ph = phrase.split(/\s+/).map(norm);
    for (let i = 0; i + ph.length <= words.length; i++)
      if (ph.every((p, k) => norm(words[i + k]) === p || (k === 0 && norm(words[i]) === "و" + p))) return { label: words.slice(i, i + ph.length).join(" "), idx: i, n: words.length };
    return null;
  };
  const tv = verses.map((v) => [v, find(v, F.title)]).find((x) => x[1]);
  if (tv) tv[1] = tv[1].label;
  if (!tv) fail(`flower title not found in the passage: ${F.title}`);
  flower = {
    title: tv[1],
    petals: F.petals.map((p) => {
      const v = verses.find((x) => x.key === p.key);
      const hit = v && find(v, p.phrase);
      if (!hit) fail(`flower phrase not found in ${p.key}: ${p.phrase}`);
      const tl = timeline.find((x) => x.key === p.key);
      // the petal opens when its first word is recited (the ayah's start when per-word timing is not available)
      const ti = hit.idx - (hit.n - tl.words.length);
      let at = ti >= 0 && tl.words[ti] ? tl.words[ti].from : tl.start;
      // without per-word timing, place the petal by the position of its first word inside the ayah's own time span
      if (tl.words.every((w) => w.from === tl.start)) at = tl.start + (tl.end - tl.start) * (hit.idx / hit.n);
      return { label: hit.label, at: Math.max(0, at - 0.25) };
    }),
  };
}
const lastWordEnd = timeline[timeline.length - 1].words.at(-1).to;
const lastEnd = lastWordEnd + 0.3;
timeline[timeline.length - 1].end = Math.max(timeline[timeline.length - 1].end, lastEnd);
const total = Math.ceil((lastEnd + (FOOT ? 0.6 : 1.4)) * FPS) / FPS;
const nF = Math.ceil(total * FPS);

// 3. audio: 48 kHz stereo, loudness-normalised, short fades; then envelope and 24-band spectrum per frame
const mix = path.join(work, "mix.m4a");
const ENCODE_B = process.env.ENCODE_B === "1";
// variant "2" (test 2026-12-20): a faint pink-noise bed (about -38 dBFS) under the recitation so that pauses never fall to near-silence
const NOISE_LEVELS = { 2: [0.11, 0], 3: [0.05, 3000], 4: [0.03, 3000] }; // variant -> [amplitude, low-pass Hz (0 = none)]
const NOISE_BED = NOISE_LEVELS[process.env.ENCODE_B] ?? null;
const preChain = `atrim=start=${(T0 / 1000).toFixed(3)}:end=${(T0 / 1000 + (lastEnd - PRE) + 0.05).toFixed(3)},asetpts=PTS-STARTPTS,adelay=${PRE * 1000}|${PRE * 1000},apad=whole_dur=${total},atrim=0:${total},afade=t=in:st=${PRE - 0.05}:d=0.08,afade=t=out:st=${(lastEnd + 0.1).toFixed(2)}:d=0.5,aresample=48000,aformat=channel_layouts=stereo`;
let normFilter = "loudnorm=I=-16:TP=-2.5:LRA=11,alimiter=limit=0.7:level=false";
if (ENCODE_B) {
  // variant B: two passes. Measure first, then one constant gain (no moving gain, so no pumping), then a gentle limiter.
  const p1 = spawnSync(
    "ffmpeg",
    ["-v", "info", "-nostats", "-i", audioFile, "-vn", "-af", `${preChain},loudnorm=I=-16:TP=-2.5:LRA=11:print_format=json`, "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 1 << 26 },
  );
  const m = String(p1.stderr).match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (m) {
    const j = JSON.parse(m[0]);
    normFilter = `loudnorm=I=-16:TP=-2.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=0.7:level=false`;
  }
}
execFileSync("ffmpeg", [
  "-y",
  "-v",
  "error",
  "-i",
  audioFile,
  ...(NOISE_BED ? ["-f", "lavfi", "-t", String(total), "-i", `anoisesrc=color=pink:amplitude=${NOISE_BED[0]}:sample_rate=48000`] : []),
  "-vn",
  "-filter_complex",
  NOISE_BED
    ? `[0:a]${preChain},${normFilter}[sp];[1:a]${NOISE_BED[1] ? `lowpass=f=${NOISE_BED[1]},` : ""}aformat=channel_layouts=stereo[nz];[sp][nz]amix=inputs=2:duration=first:normalize=0`
    : `[0:a]${preChain},${normFilter}`,
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-ar",
  "48000",
  mix,
]);
const raw = execFileSync(
  "ffmpeg",
  ["-v", "error", "-i", mix, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
  { maxBuffer: 1 << 28 },
);
const pcm = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 2));
const per = Math.round(8000 / FPS);
const N = 512;
const B = 24;
const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}
const edges = Array.from({ length: B + 1 }, (_, i) =>
  Math.round(((80 * Math.pow(3800 / 80, i / B)) / 4000) * (N / 2)),
);
let env = [];
let bands = [];
for (let f = 0; f < nF; f++) {
  const a = f * per;
  let s = 0;
  for (let j = a; j < Math.min(pcm.length, a + per * 2); j++) s += pcm[j] * pcm[j];
  env.push(Math.sqrt(s / (per * 2)));
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let j = 0; j < N; j++) re[j] = (pcm[a + j] || 0) * hann[j];
  fft(re, im);
  const row = [];
  for (let b = 0; b < B; b++) {
    let m = 0;
    const lo = edges[b];
    const hi = Math.max(lo + 1, edges[b + 1]);
    for (let k = lo; k < hi; k++) m += Math.hypot(re[k], im[k]);
    row.push(m / (hi - lo));
  }
  bands.push(row);
}
const p95 = (arr) => [...arr].sort((x, y) => x - y)[Math.floor(arr.length * 0.95)] || 1;
const envRef = p95(env);
env = env.map((v) => Math.min(1, v / envRef));
let sm = 0;
env = env.map((v) => (sm = sm + (v - sm) * (v > sm ? 0.45 : 0.12)));
const bandRef = Array.from({ length: B }, (_, b) => p95(bands.map((r) => r[b])));
bands = bands.map((r) => r.map((v, b) => Math.min(1, v / bandRef[b])));
bands = bands.map((r, f) => r.map((v, b) => bands[Math.max(0, f - 1)][b] * 0.35 + v * 0.65));

// 4. page: one engine, many worlds
const font = (p) => "file://" + path.join(repo, "node_modules/@fontsource", p);
const LOGO = "data:image/svg+xml;base64," + readFileSync(path.join(repo, "assets/logo-mark.svg")).toString("base64");
const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>
@font-face{font-family:Q;src:url(${font("amiri-quran/files/amiri-quran-arabic-400-normal.woff2")})}
@font-face{font-family:P;font-weight:400;src:url(${font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2")})}
@font-face{font-family:P;font-weight:700;src:url(${font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2")})}
@font-face{font-family:I;font-weight:100 900;src:url(${font("../@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")})}
@font-face{font-family:I;font-weight:100 900;src:url(${font("../@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2")});unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
html,body{margin:0;background:#0a2a24;width:${W}px;height:${H}px;overflow:hidden}
canvas{position:absolute;left:0;top:0}
.v{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;font-family:Q;line-height:2.05;opacity:0;flex-wrap:wrap;column-gap:.32em;align-content:center}
.w{display:inline-block;will-change:transform}
.tr{position:absolute;display:flex;align-items:flex-start;justify-content:center;text-align:center;direction:ltr;font-family:I;font-weight:500;line-height:1.4;opacity:0;text-shadow:0 2px 14px rgba(0,0,0,.75)}
.tr span{display:block}
.ref{position:absolute;left:0;width:${W}px;text-align:center;font-family:P;font-weight:400;font-size:40px;letter-spacing:2px}
.topfade{position:absolute;left:0;top:0;width:${W}px;height:600px;background:linear-gradient(rgba(4,10,18,.62),rgba(4,10,18,.34) 55%,rgba(4,10,18,0))}
.botfade{position:absolute;left:0;top:1250px;width:${W}px;height:670px;background:linear-gradient(rgba(4,10,18,0),rgba(4,10,18,.72) 45%,rgba(4,10,18,.97))}
.hij{position:absolute;left:0;top:262px;width:${W}px;text-align:center;font-family:P;font-weight:700;font-size:38px;letter-spacing:1px;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.brand{position:absolute;left:0;top:318px;width:${W}px;display:flex;align-items:center;justify-content:center;gap:22px;direction:rtl}
.brand img{width:92px;height:92px;filter:drop-shadow(0 3px 10px rgba(0,0,0,.6))}
.brand .bn{font-family:P;font-weight:700;font-size:84px;line-height:1.2;background:linear-gradient(#FFF1C2,#E6C36F 55%,#C69A45);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 10px rgba(0,0,0,.65))}
.url{position:absolute;left:0;top:432px;width:${W}px;display:flex;justify-content:center}
.url span.pill{display:inline-flex;direction:ltr;font-family:I,P;font-weight:800;font-size:42px;letter-spacing:.5px;padding:8px 34px 10px;border-radius:48px;background:rgba(6,14,24,.62);border:2px solid rgba(230,195,111,.6);box-shadow:0 6px 22px rgba(0,0,0,.45)}
.lt .brand .bn{background:linear-gradient(#8E6824,#6B4A14);-webkit-background-clip:text;background-clip:text}.lt .topfade{opacity:.25}.lt .botfade{opacity:.2}.lt .hij{text-shadow:none}
.url .u1{color:#F6D98B}.url .u2{color:#FFFFFF}.url .u3{color:#6FE3C4}
.cred{position:absolute;left:0;width:${W}px;text-align:center;font-family:P,I}
.ftr{display:none;position:absolute;left:0;width:${W}px;flex-direction:column;align-items:center;top:1468px;gap:20px}
.ft .ftr{display:flex}.ft .brand,.ft .hij,.ft .topfade,.ft .botfade,.ft .url{display:none}
.ftr .pill{display:inline-flex;direction:ltr;font-family:I,P;font-weight:800;font-size:46px;letter-spacing:.5px;padding:8px 36px 10px;border-radius:48px;background:rgba(6,14,24,.5);border:2px solid rgba(255,255,255,.55);color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.6)}
.ftr .pg{display:flex;align-items:center;gap:14px;direction:rtl;font-family:P;font-weight:400;font-size:30px;color:rgba(255,255,255,.88);text-shadow:0 2px 8px rgba(0,0,0,.7)}
.ftr .pg svg{width:36px;height:36px}
.ftr .db{direction:ltr;font-family:I,P;font-weight:500;font-size:21px;letter-spacing:1.6px;color:rgba(255,255,255,.62);text-shadow:0 2px 8px rgba(0,0,0,.7)}
.ft #ref{display:none!important}
.ft #surahline{font-size:34px!important;opacity:.92}
</style><body>
<canvas id="c" width="${W}" height="${H}"></canvas>
<div class="botfade"></div><div class="topfade"></div>
<div class="hij" id="hij">${process.env.HIJRI_LABEL ?? ""}</div>
<div class="brand"><img src="${LOGO}"><span class="bn">كنوز المحراب</span></div>
<div class="url"><span class="pill"><span class="u1">kunuz</span><span class="u2">almihrab</span><span class="u3">.com</span></span></div>
<div class="ftr"><span class="pill">kunuzalmihrab.com</span><span class="pg"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M13.4 24v-8.6h2.9l.5-3.4h-3.4V9.8c0-.97.4-1.8 1.9-1.8h1.6V5.1c-.3 0-1.3-.1-2.4-.1-2.5 0-4.1 1.5-4.1 4.2v2.7H7.6v3.4h2.8V24z"/></svg><span>كنوز المحراب</span></span><span class="db">Designed by KHALED ELARABY</span></div>
<div class="ref" id="ref"></div>
<div id="vs"></div>
<div class="cred" id="surahline" style="top:1360px;font-weight:400;font-size:48px;text-shadow:0 2px 10px rgba(0,0,0,.7)">${SURAH_LINE || `سورة ${surahAr} · ${rangeLabel}`}</div>
<script>
const P=${JSON.stringify({ timeline, env, bands, total, FPS, flower, tr: TR ? verses.map((v) => TR.find((x) => x.key === v.key).text) : null })};
const ctx=document.getElementById('c').getContext('2d');
const W=${W},H=${H};
const AD=n=>String(n).split('').map(d=>'٠١٢٣٤٥٦٧٨٩'[d]??d).join('');
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>x*x*(3-2*x);
const lerp=(a,b,k)=>a+(b-a)*k;
const mixc=(a,b,k)=>a.map((v,i)=>Math.round(lerp(v,b[i],k)));
function rnd(s){let x=Math.sin(s*127.1)*43758.5453;return x-Math.floor(x)}
function gold(a){return 'rgba(211,183,122,'+a+')'}
function col(c,a){return 'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')'}
function eAt(t){const f=t*P.FPS;const i=Math.floor(f);const a=P.env[Math.min(i,P.env.length-1)]||0;const b=P.env[Math.min(i+1,P.env.length-1)]||0;return a+(b-a)*(f-i)}
function bandsAt(t){return P.bands[Math.min(P.bands.length-1,Math.max(0,Math.round(t*P.FPS)))]}
function archPath(c,inset,by=1280){const k=inset;c.beginPath();c.moveTo(140+k,by);c.lineTo(140+k,760);c.bezierCurveTo(140+k,560+k*.4,380,420+k*.6,540,300+k);c.bezierCurveTo(700,420+k*.6,940-k,560+k*.4,940-k,760);c.lineTo(940-k,by);}
function star(c,x,y,r,rot){c.beginPath();for(let q=0;q<2;q++){for(let i=0;i<4;i++){const a=rot+q*Math.PI/4+i*Math.PI/2;const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;i?c.lineTo(px,py):c.moveTo(px,py)}c.closePath()}}

// ---- text layer: ayah scenes, word highlight or word reveal
const vs=document.getElementById('vs');
P.timeline.forEach((t,i)=>{const d=document.createElement('div');d.className='v';d.id='v'+i;
 t.words.forEach((w,k)=>{const s=document.createElement('span');s.className='w';s.textContent=w.text;d.appendChild(s)});
 const L=t.text.length;d.dataset.fs=(L<22?104:L<40?84:74);vs.appendChild(d)});
if(P.tr)P.tr.forEach((txt,i)=>{const d=document.createElement('div');d.className='tr';d.id='t'+i;const sp=document.createElement('span');sp.textContent=txt;d.appendChild(sp);vs.appendChild(d)});
let CFG;
function layout(cfg){CFG=cfg;const SH=cfg.shift??150;
 document.querySelectorAll('.v').forEach(d=>{const b=cfg.box;d.style.left=b.left+'px';d.style.width=b.width+'px';d.style.top=(b.top+SH)+'px';d.style.height=b.height+'px';d.style.fontSize=(parseFloat(d.dataset.fs)*cfg.fs)+'px'});
 const r=document.getElementById('ref');r.style.top=(cfg.refTop+SH)+'px';r.style.color=cfg.accentCss;r.style.display=cfg.noRef?'none':'block';
 if(cfg.recTop){document.getElementById('surahline').style.top=cfg.recTop+'px'}
 document.getElementById('hij').style.color=cfg.reciterCss;document.getElementById('surahline').style.color=cfg.reciterCss;
 window.TR_OVER=[];
 if(P.tr){
  // English mode: Arabic ayah smaller and higher, the English text under it, the surah line below
  const AR={top:610,height:300},EN={top:945,height:350};
  document.querySelectorAll('.v').forEach(d=>{d.style.left='90px';d.style.width='900px';d.style.top=AR.top+'px';d.style.height=AR.height+'px';let m=0.95;const fit=()=>{d.style.fontSize=(parseFloat(d.dataset.fs)*cfg.fs*m)+'px';const rs=Array.from(d.children).map(c=>c.getBoundingClientRect());return Math.max(...rs.map(x=>x.bottom))-Math.min(...rs.map(x=>x.top))};
   while(m>0.55&&fit()>AR.height)m-=0.05;fit()});
  r.style.top='566px';
  const sl=document.getElementById('surahline');sl.style.top='1335px';sl.style.fontFamily='I,P';sl.style.fontSize='40px';sl.style.fontWeight='500';sl.style.direction='ltr';
  document.querySelectorAll('.tr').forEach(d=>{d.style.left='90px';d.style.width='900px';d.style.top=EN.top+'px';d.style.height=EN.height+'px';d.style.color='rgb('+cfg.base.join(',')+')';
   const sp=d.firstChild;let fs=50;d.style.fontSize=fs+'px';while(fs>30&&sp.getBoundingClientRect().height>EN.height){fs-=2;d.style.fontSize=fs+'px'}
   window.TR_OVER.push(sp.getBoundingClientRect().height>EN.height)});
  document.querySelectorAll('.v').forEach(d=>{const rs=Array.from(d.children).map(c=>c.getBoundingClientRect());const h=Math.max(...rs.map(x=>x.bottom))-Math.min(...rs.map(x=>x.top));window.TR_OVER.push(h>AR.height+60)});
 }}
function drawText(t){
 let shown=null;
 P.timeline.forEach((s,i)=>{const el=document.getElementById('v'+i);
  const first=i===0,last=i===P.timeline.length-1;
  const inA=ease(clamp((t-(first?s.start-0.3:s.start-0.02))/(first?0.45:0.2)));
  const outA=last?1-ease(clamp((t-(s.end+0.25))/0.45)):1-ease(clamp((t-(s.end-0.1))/0.12));
  const a=Math.min(inA,outA);
  el.style.opacity=a;el.style.transform='translateY('+((1-inA)*14)+'px)';
  const trEl=document.getElementById('t'+i);if(trEl){trEl.style.opacity=a;trEl.style.transform='translateY('+((1-inA)*14)+'px)'}
  if(a>0.02)shown=s;
  const spans=el.children;
  s.words.forEach((w,k)=>{const sp=spans[k];
   const spoken=ease(clamp((t-w.from)/0.12));
   const act=spoken*(1-ease(clamp((t-w.to)/0.22)));
   if(CFG.mode==='reveal'){
    const o=ease(clamp((t-w.from+0.05)/0.3));
    sp.style.opacity=o;sp.style.transform='translateY('+((1-o)*26)+'px) scale('+(0.94+0.06*o+0.05*act)+')';sp.style.filter='blur('+((1-o)*8)+'px)';
    sp.style.color='rgb('+mixc(CFG.base,CFG.accent,act).join(',')+')';
   }else{
    const c0=mixc(CFG.base,CFG.base,0);const dim=lerp(CFG.dim,1,spoken);
    const c=mixc(c0,CFG.accent,act);sp.style.color='rgba('+c.join(',')+','+dim+')';sp.style.transform='scale('+(1+0.035*act)+')';
   }});});
 if(document.body.classList.contains('ft')){const sl=document.getElementById('surahline');sl.textContent=shown?(P.tr?'Ayah '+shown.key.split(':')[1]:'الآية '+AD(shown.key.split(':')[1])):'';sl.style.top=(CFG.recTop2||1262)+'px'}
 const r=document.getElementById('ref');r.innerHTML=shown?'<span dir="ltr" style="unicode-bidi:isolate">'+(P.tr?shown.key:AD(shown.key))+'</span>':'';
 r.style.opacity=shown?ease(clamp(t/0.6)):0;
}

// ---- worlds
const worlds={
 geometry:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:1,box:{left:150,width:780,top:560,height:480},refTop:470,accentCss:'#D3B77A',reciterCss:'#D3B77A',surahCss:'#F6F2E9'},
 draw(t,e){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0b2f28');g.addColorStop(1,'#123F35');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  const S=240,off=(t*7)%S;ctx.lineWidth=2.2;
  for(let j=-1;j<9;j++)for(let i=-1;i<6;i++){const x=i*S+(j%2?S/2:0)+off*.5,y=j*S*.9-off*.3;const d=Math.hypot(x-540,y-800);const a=clamp((d-250)/700,0,1)*.34+.05;
   ctx.strokeStyle=gold(a);star(ctx,x,y,S*.46,t*0.02);ctx.stroke();ctx.strokeStyle=gold(a*.55);ctx.beginPath();ctx.arc(x,y,S*.2,0,7);ctx.stroke();}
  let r=ctx.createRadialGradient(540,800,60,540,800,640);r.addColorStop(0,'rgba(9,36,30,0.88)');r.addColorStop(.7,'rgba(9,36,30,0.7)');r.addColorStop(1,'rgba(9,36,30,0)');ctx.fillStyle=r;ctx.fillRect(0,0,W,H);
  let l=ctx.createRadialGradient(540,820,10,540,820,520);l.addColorStop(0,gold(.10+.26*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  ctx.lineWidth=5;ctx.strokeStyle=gold(.85);archPath(ctx,0);ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle=gold(.45);archPath(ctx,24);ctx.stroke();}},
 light:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:1,box:{left:150,width:780,top:560,height:480},refTop:470,accentCss:'#D3B77A',reciterCss:'#D3B77A',surahCss:'#F6F2E9'},
 draw(t,e){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0a2a24');g.addColorStop(1,'#0f362e');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let b=0;b<4;b++){const x=540+Math.sin(t*.25+b*1.7)*260,y=760+Math.cos(t*.2+b*2.3)*220,rad=420+b*60;let r=ctx.createRadialGradient(x,y,0,x,y,rad);r.addColorStop(0,gold(.05+.07*e));r.addColorStop(1,gold(0));ctx.fillStyle=r;ctx.fillRect(0,0,W,H);}
  let l=ctx.createRadialGradient(540,800,0,540,800,700);l.addColorStop(0,gold(.10+.34*e));l.addColorStop(.55,gold(.03+.07*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  for(let i=0;i<46;i++){const px=(rnd(i)*W+Math.sin(t*.3+i)*30)%W,py=((rnd(i+99)*H-t*(12+rnd(i+7)*20))%H+H)%H;ctx.fillStyle=gold(.10+.35*rnd(i+5)*(.5+e));ctx.beginPath();ctx.arc(px,py,1.2+rnd(i+3)*2.4,0,7);ctx.fill();}
  ctx.lineWidth=2.4;ctx.strokeStyle=gold(.55);archPath(ctx,0);ctx.stroke();
  let v=ctx.createRadialGradient(540,H/2,500,540,H/2,1250);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.45)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 niche:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:.82,box:{left:150,width:780,top:560,height:480},refTop:1040,accentCss:'#D3B77A',reciterCss:'#D3B77A',surahCss:'#F6F2E9'},
 draw(t,e){ctx.fillStyle='#071f1a';ctx.fillRect(0,0,W,H);const cam=1+0.03*(t/P.total);
  ctx.save();ctx.lineWidth=1.6;for(let i=-2;i<14;i++)for(let j=-2;j<22;j++){const x=i*110+(j%2?55:0),y=j*95;ctx.strokeStyle=gold(.07);ctx.beginPath();ctx.moveTo(x,y-45);ctx.lineTo(x+55,y);ctx.lineTo(x,y+45);ctx.lineTo(x-55,y);ctx.closePath();ctx.stroke();}ctx.restore();
  const N=5;for(let k=0;k<N;k++){const s=(1-k*0.055)*cam;ctx.save();ctx.translate(540,1280);ctx.scale(s,s);ctx.translate(-540,-1280);
   const g=ctx.createLinearGradient(0,300,0,1280);g.addColorStop(0,'rgb('+(10+k*6)+','+(46+k*11)+','+(40+k*10)+')');g.addColorStop(1,'rgb('+(8+k*4)+','+(34+k*8)+','+(30+k*7)+')');
   ctx.fillStyle=g;archPath(ctx,0);ctx.fill();ctx.lineWidth=(5-k*.4)/s;ctx.strokeStyle=gold(.9-k*.1);archPath(ctx,0);ctx.stroke();ctx.restore();}
  let l=ctx.createRadialGradient(540,760,0,540,760,620);l.addColorStop(0,gold(.10+.40*e));l.addColorStop(.5,gold(.03+.12*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  let f=ctx.createLinearGradient(0,1280,0,H);f.addColorStop(0,'rgba(0,0,0,.0)');f.addColorStop(1,'rgba(0,0,0,.6)');ctx.fillStyle=f;ctx.fillRect(0,1280,W,H-1280);
  let v=ctx.createRadialGradient(540,H/2,420,540,H/2,1250);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.5)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 dunes:{cfg:{mode:'highlight',base:[250,244,232],accent:[255,222,150],dim:.64,fs:1,box:{left:130,width:820,top:420,height:520},refTop:350,accentCss:'#FFDE96',reciterCss:'#F3D9A4',surahCss:'#F6F2E9'},
 draw(t,e){const hz=1180;let g=ctx.createLinearGradient(0,0,0,hz+120);g.addColorStop(0,'#081832');g.addColorStop(.45,'#27406b');g.addColorStop(.8,'#b88067');g.addColorStop(1,'#f0c27e');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let i=0;i<110;i++){const x=rnd(i)*W,y=rnd(i+50)*700;const a=(1-y/700)*(.25+.5*rnd(i+9))*(.6+.4*Math.sin(t*1.4+i));ctx.fillStyle='rgba(255,246,225,'+a+')';ctx.beginPath();ctx.arc(x,y,.8+rnd(i+3)*1.5,0,7);ctx.fill();}
  let sun=ctx.createRadialGradient(540,hz-30,0,540,hz-30,620);sun.addColorStop(0,'rgba(255,224,160,'+(.55+.25*e)+')');sun.addColorStop(.35,'rgba(255,190,120,'+(.2+.12*e)+')');sun.addColorStop(1,'rgba(255,190,120,0)');ctx.fillStyle=sun;ctx.fillRect(0,0,W,H);
  for(let c=0;c<7;c++){const cx=((rnd(c)*1500+t*(8+c*3))%1500)-210,cy=300+rnd(c+20)*620,rw=260+rnd(c+30)*220;ctx.save();ctx.translate(cx,cy);ctx.scale(1,.2);let r=ctx.createRadialGradient(0,0,0,0,0,rw);r.addColorStop(0,'rgba(255,225,190,'+(.14+.06*rnd(c+4))+')');r.addColorStop(1,'rgba(255,225,190,0)');ctx.fillStyle=r;ctx.beginPath();ctx.arc(0,0,rw,0,7);ctx.fill();ctx.restore();}
  const cols=['#8a6470','#654a66','#46385a','#2c2440','#17122a'];
  for(let k=0;k<5;k++){const base=hz-40+k*85,amp=70+k*26,sp=(4+k*7)*t,ph=k*2.1;ctx.fillStyle=cols[k];ctx.beginPath();ctx.moveTo(0,1700);
   for(let x=0;x<=W;x+=12){const u=x+sp;const y=base-(Math.sin(u*.0042+ph)*amp*.55+Math.sin(u*.0097+ph*1.7)*amp*.28+Math.sin(u*.0021+ph*.6)*amp*.35);ctx.lineTo(x,y);}
   ctx.lineTo(W,1700);ctx.closePath();ctx.fill();}
  let sc=ctx.createRadialGradient(540,680,100,540,680,560);sc.addColorStop(0,'rgba(6,16,34,.38)');sc.addColorStop(1,'rgba(6,16,34,0)');ctx.fillStyle=sc;ctx.fillRect(0,0,W,H);
  let v=ctx.createRadialGradient(540,H/2,600,540,H/2,1300);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.35)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 night:{cfg:{mode:'highlight',base:[240,244,252],accent:[255,226,160],dim:.5,fs:1,box:{left:130,width:820,top:560,height:480},refTop:470,accentCss:'#F3D9A4',reciterCss:'#F3D9A4',surahCss:'#E8EEF8'},
 draw(t,e){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#030814');g.addColorStop(.55,'#0a1a3a');g.addColorStop(1,'#0e2a4c');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let b=0;b<3;b++){const x=300+b*260+Math.sin(t*.12+b)*60,y=620+b*260,rad=520;let r=ctx.createRadialGradient(x,y,0,x,y,rad);r.addColorStop(0,b===1?'rgba(70,120,170,.16)':'rgba(40,90,150,.13)');r.addColorStop(1,'rgba(40,90,150,0)');ctx.fillStyle=r;ctx.fillRect(0,0,W,H);}
  ctx.save();ctx.translate(540,1900);ctx.rotate(t*0.006);ctx.translate(-540,-1900);
  for(let i=0;i<260;i++){const x=(rnd(i)*2400)-660,y=(rnd(i+70)*2300)-100;const tw=.55+.45*Math.sin(t*(.8+rnd(i+2)*1.6)+i);const warm=rnd(i+11)>.82;ctx.fillStyle=(warm?'rgba(255,226,170,':'rgba(225,235,255,')+(.35+.55*rnd(i+5))*tw+')';ctx.beginPath();ctx.arc(x,y,.7+rnd(i+3)*1.9,0,7);ctx.fill();}
  ctx.restore();
  if(!window.__moon){const c=document.createElement('canvas');c.width=300;c.height=300;const q=c.getContext('2d');q.fillStyle='#f4e7c0';q.beginPath();q.arc(150,150,92,0,7);q.fill();q.globalCompositeOperation='destination-out';q.beginPath();q.arc(188,128,82,0,7);q.fill();window.__moon=c;}
  let mg=ctx.createRadialGradient(250,300,10,250,300,260);mg.addColorStop(0,'rgba(244,231,192,'+(.20+.10*e)+')');mg.addColorStop(1,'rgba(244,231,192,0)');ctx.fillStyle=mg;ctx.fillRect(0,0,W,H);ctx.drawImage(window.__moon,100,150);
  let l=ctx.createRadialGradient(540,800,0,540,800,620);l.addColorStop(0,'rgba(120,170,230,'+(.06+.16*e)+')');l.addColorStop(1,'rgba(120,170,230,0)');ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  ctx.lineWidth=2;ctx.strokeStyle='rgba(243,217,164,.35)';ctx.beginPath();ctx.moveTo(300,1170);ctx.lineTo(780,1170);ctx.stroke();ctx.fillStyle='rgba(243,217,164,.7)';ctx.save();ctx.translate(540,1170);ctx.rotate(Math.PI/4);ctx.fillRect(-7,-7,14,14);ctx.restore();
  let v=ctx.createRadialGradient(540,H/2,520,540,H/2,1250);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.4)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 wave:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:1,box:{left:130,width:820,top:440,height:480},refTop:360,accentCss:'#D3B77A',reciterCss:'#D3B77A',surahCss:'#F6F2E9'},
 draw(t,e){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#06201b');g.addColorStop(1,'#0c2f27');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let r=0;r<4;r++){const rad=300+r*150+e*30*(1+r*.3)+((t*18+r*40)%60);ctx.strokeStyle=gold(.10-r*.02);ctx.lineWidth=2;ctx.beginPath();ctx.arc(540,780,rad,0,7);ctx.stroke();}
  let l=ctx.createRadialGradient(540,780,0,540,780,560);l.addColorStop(0,gold(.08+.22*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  const bd=bandsAt(t),n=48,bw=12,gap=7,total=n*(bw+gap)-gap,x0=(W-total)/2,cy=1160;
  for(let i=0;i<n;i++){const k=i<24?23-i:i-24;const v=bd[k];const hgt=10+v*230;const x=x0+i*(bw+gap);
   let gr=ctx.createLinearGradient(0,cy-hgt,0,cy+hgt);gr.addColorStop(0,gold(.95));gr.addColorStop(.5,'rgba(244,222,170,1)');gr.addColorStop(1,gold(.95));ctx.fillStyle=gr;
   ctx.beginPath();ctx.roundRect(x,cy-hgt/2,bw,hgt,6);ctx.fill();
   ctx.fillStyle=gold(.12);ctx.beginPath();ctx.roundRect(x,cy+hgt/2+18,bw,hgt*.35,6);ctx.fill();}
  ctx.lineWidth=2;ctx.strokeStyle=gold(.4);ctx.beginPath();ctx.moveTo(x0,1010);ctx.lineTo(x0+total,1010);ctx.stroke();
  let v=ctx.createRadialGradient(540,H/2,520,540,H/2,1250);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.4)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 minimal:{cfg:{mode:'highlight',base:[18,63,53],accent:[150,106,30],dim:.36,fs:1,lt:1,box:{left:130,width:820,top:560,height:480},refTop:470,accentCss:'#8E6824',reciterCss:'#8E6824',surahCss:'#123F35'},
 draw(t,e){let g=ctx.createRadialGradient(540,780,100,540,780,1300);g.addColorStop(0,'#FBF7EC');g.addColorStop(1,'#E9E1CE');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.save();ctx.translate(540,800);ctx.rotate(t*0.015);ctx.lineWidth=2;ctx.strokeStyle='rgba(142,104,36,'+(.07+.03*e)+')';for(let k=0;k<3;k++){star(ctx,0,0,380+k*120,k*.2);ctx.stroke();}ctx.restore();
  ctx.lineWidth=3;ctx.strokeStyle='rgba(142,104,36,.8)';archPath(ctx,0);ctx.stroke();ctx.lineWidth=1.4;ctx.strokeStyle='rgba(142,104,36,.4)';archPath(ctx,22);ctx.stroke();
  ctx.fillStyle='rgba(142,104,36,.85)';ctx.save();ctx.translate(540,300);ctx.rotate(Math.PI/4);ctx.fillRect(-9,-9,18,18);ctx.restore();
  let v=ctx.createRadialGradient(540,H/2,600,540,H/2,1300);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(60,40,10,.12)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 plate:{cfg:{mode:'highlight',base:[250,244,232],accent:[255,222,150],dim:.64,fs:1,box:{left:130,width:820,top:560,height:480},refTop:470,accentCss:'#FFDE96',reciterCss:'#F3D9A4',surahCss:'#F6F2E9'},
 draw(t,e){ctx.clearRect(0,0,W,H);let sc=ctx.createRadialGradient(540,800,80,540,800,620);sc.addColorStop(0,'rgba(4,14,12,'+(.50)+')');sc.addColorStop(1,'rgba(4,14,12,0)');ctx.fillStyle=sc;ctx.fillRect(0,0,W,H);let bt=ctx.createLinearGradient(0,1250,0,1590);bt.addColorStop(0,'rgba(4,14,12,0)');bt.addColorStop(1,'rgba(4,14,12,.72)');ctx.fillStyle=bt;ctx.fillRect(0,1250,W,340);let l=ctx.createRadialGradient(540,800,0,540,800,520);l.addColorStop(0,gold(.03+.10*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);let v=ctx.createRadialGradient(540,H/2,560,540,H/2,1300);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.35)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 typo:{cfg:{mode:'reveal',base:[246,242,233],accent:[232,200,130],dim:1,fs:1.18,box:{left:70,width:940,top:500,height:640},refTop:410,shift:100,accentCss:'#D3B77A',reciterCss:'#D3B77A',surahCss:'#F6F2E9'},
 draw(t,e){let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#08110f');g.addColorStop(1,'#10241f');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.lineWidth=1;for(let i=0;i<14;i++){const x=i*84+(t*3)%84;ctx.strokeStyle=gold(.035);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
  let l=ctx.createRadialGradient(540,820,0,540,820,640);l.addColorStop(0,gold(.07+.2*e));l.addColorStop(1,gold(0));ctx.fillStyle=l;ctx.fillRect(0,0,W,H);
  for(const y of [470,1180]){ctx.strokeStyle=gold(.5);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(190,y);ctx.lineTo(490,y);ctx.moveTo(590,y);ctx.lineTo(890,y);ctx.stroke();ctx.fillStyle=gold(.85);ctx.save();ctx.translate(540,y);ctx.rotate(Math.PI/4);ctx.fillRect(-8,-8,16,16);ctx.restore();}
  let v=ctx.createRadialGradient(540,H/2,520,540,H/2,1250);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.45)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 flower:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:.6,shift:0,recTop:1385,noRef:1,box:{left:90,width:900,top:1130,height:230},refTop:1100,accentCss:'#E3C480',reciterCss:'#E3C480',surahCss:'#F6F2E9'},
 draw(t,e){const FL=P.flower||{title:'',petals:[]};
  let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0a0f2e');g.addColorStop(.5,'#1a1650');g.addColorStop(1,'#0d1233');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let b=0;b<3;b++){const x=300+b*260+Math.sin(t*.15+b)*70,y=420+b*240;let r=ctx.createRadialGradient(x,y,0,x,y,520);r.addColorStop(0,b===1?'rgba(120,70,190,.20)':'rgba(70,90,200,.16)');r.addColorStop(1,'rgba(70,90,200,0)');ctx.fillStyle=r;ctx.fillRect(0,0,W,H);}
  for(let k=0;k<70;k++){const x=rnd(k)*W,y=rnd(k+99)*1200+60,tw=.4+.6*Math.abs(Math.sin(t*.8+k));ctx.fillStyle='rgba(255,246,220,'+(.10+.35*tw*rnd(k+7))+')';ctx.fillRect(x,y,2,2);}
  const cx=540,cy=815,R=180,n=FL.petals.length||1;
  let active=-1;FL.petals.forEach((p,i)=>{if(t>=p.at)active=i});
  const pal=[[255,214,120],[255,170,110],[255,140,170],[190,140,255],[130,170,255],[120,220,210],[170,230,140],[255,200,150]];
  FL.petals.forEach((p,i)=>{const k=clamp((t-p.at)/.8),pe=ease(k);if(pe<=0)return;
   const ang=-Math.PI/2+i*2*Math.PI/n;const c=pal[i%pal.length];const hot=i===active?1:.55;const L=R*pe;
   ctx.save();ctx.translate(cx,cy);ctx.rotate(ang);
   ctx.beginPath();ctx.moveTo(62,0);ctx.bezierCurveTo(L*.35,-L*.30,L*.78,-L*.24,L,0);ctx.bezierCurveTo(L*.78,L*.24,L*.35,L*.30,62,0);
   let pg=ctx.createLinearGradient(62,0,L,0);pg.addColorStop(0,col(c,.20*hot*pe));pg.addColorStop(1,col(c,(.55+.3*(i===active?e:0))*hot*pe));ctx.fillStyle=pg;ctx.shadowColor=col(c,.8*hot*pe);ctx.shadowBlur=i===active?38:14;ctx.fill();
   ctx.shadowBlur=0;ctx.strokeStyle=col(c,.8*pe);ctx.lineWidth=2;ctx.stroke();ctx.restore();
   const lx=cx+Math.cos(ang)*(R+60),ly=cy+Math.sin(ang)*(R+60);
   const words=p.label.split(' ');const lines=words.length>2?[words.slice(0,Math.ceil(words.length/2)).join(' '),words.slice(Math.ceil(words.length/2)).join(' ')]:[p.label];
   ctx.save();ctx.globalAlpha=clamp(pe*1.4);ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.font='700 34px P, serif';
   ctx.shadowColor='rgba(0,0,0,.8)';ctx.shadowBlur=8;ctx.fillStyle=i===active?'#FFF3CF':'rgba(255,243,207,.78)';
   lines.forEach((ln,q)=>ctx.fillText(ln,lx,ly+(q-(lines.length-1)/2)*42));ctx.restore();});
  let cg=ctx.createRadialGradient(cx,cy,10,cx,cy,150);cg.addColorStop(0,'rgba(255,214,120,'+(.25+.25*e)+')');cg.addColorStop(1,'rgba(255,214,120,0)');ctx.fillStyle=cg;ctx.fillRect(0,0,W,H);
  ctx.beginPath();ctx.arc(cx,cy,100,0,7);ctx.fillStyle='#0c1030';ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#E3C480';ctx.stroke();
  ctx.beginPath();ctx.arc(cx,cy,112,0,7);ctx.lineWidth=2;ctx.strokeStyle='rgba(227,196,128,.45)';ctx.stroke();
  const tw=FL.title.split(' ');const tl=tw.length>1?[tw.slice(0,Math.ceil(tw.length/2)).join(' '),tw.slice(Math.ceil(tw.length/2)).join(' ')]:[FL.title];
  ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.font='700 44px Q, serif';ctx.fillStyle='#F3D58A';tl.forEach((ln,q)=>ctx.fillText(ln,cx,cy+(q-(tl.length-1)/2)*58));ctx.restore();
  let v=ctx.createRadialGradient(540,H/2,560,540,H/2,1300);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.4)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}},
 tree:{cfg:{mode:'highlight',base:[246,242,233],accent:[227,196,128],dim:.5,fs:.6,shift:0,recTop:1385,noRef:1,box:{left:90,width:900,top:1130,height:230},refTop:1100,accentCss:'#E3C480',reciterCss:'#E3C480',surahCss:'#F6F2E9'},
 // a tree that grows while the passage is recited: one branch per phrase, a cluster of leaves and the phrase itself at its tip
 draw(t,e){const FL=P.flower||{title:'',petals:[]};
  let g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#06151c');g.addColorStop(.55,'#0c2a2c');g.addColorStop(1,'#08181b');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let k=0;k<60;k++){const x=rnd(k)*W,y=rnd(k+99)*1000+60,tw=.4+.6*Math.abs(Math.sin(t*.7+k));ctx.fillStyle='rgba(255,246,220,'+(.08+.3*tw*rnd(k+7))+')';ctx.fillRect(x,y,2,2);}
  for(let k=0;k<26;k++){const x=(rnd(k+300)*W+Math.sin(t*.4+k)*40)%W,y=((rnd(k+400)*1100-t*(14+rnd(k)*16))%1100+1100)%1100+200;ctx.fillStyle='rgba(180,255,200,'+(.12+.25*rnd(k+9))+')';ctx.beginPath();ctx.arc(x,y,1.5+rnd(k+5)*2,0,7);ctx.fill();}
  const n=FL.petals.length||1,fx=540,fy=930,gy=1085;
  let active=-1;FL.petals.forEach((p,i)=>{if(t>=p.at)active=i});
  const grow=ease(clamp((t-0.3)/1.6));
  let gl=ctx.createRadialGradient(fx,880,20,fx,880,520);gl.addColorStop(0,'rgba(120,230,170,'+(.10+.10*e)+')');gl.addColorStop(1,'rgba(120,230,170,0)');ctx.fillStyle=gl;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='rgba(70,52,34,.9)';ctx.beginPath();ctx.ellipse(540,gy+6,260,26,0,0,7);ctx.fill();
  ctx.strokeStyle='rgba(120,90,60,.9)';ctx.lineCap='round';
  ctx.lineWidth=34;ctx.beginPath();ctx.moveTo(540,gy);ctx.bezierCurveTo(528,gy-60*grow,552,gy-130*grow,fx,gy-(gy-fy)*grow);ctx.stroke();
  const pal=[[255,214,120],[150,230,160],[255,170,110],[120,220,210],[255,140,170],[190,200,255],[170,230,140],[255,200,150]];
  const pts=FL.petals.map((p,i)=>{const th=(-165+(n>1?i*150/(n-1):82))*Math.PI/180;const sc=i%2?0.68:1;const x=fx+Math.cos(th)*360*sc,y=(fy-40)+Math.sin(th)*215*sc;return{x,y,cx:fx+(x-fx)*.25,cy:fy-90-(i%3)*25}});
  FL.petals.forEach((p,i)=>{const k=clamp((t-p.at)/.9),pe=ease(k);if(pe<=0)return;const q=pts[i],c=pal[i%pal.length];const hot=i===active?1:.6;
   ctx.strokeStyle='rgba(120,90,60,'+(.95)+')';ctx.lineWidth=12-Math.min(5,i*.5);ctx.beginPath();ctx.moveTo(fx,fy);
   const m=Math.max(2,Math.round(40*pe));for(let u=1;u<=m;u++){const r=u/40*(pe>=1?1:1);const a=Math.min(1,u/m*pe);const bx=(1-a)*(1-a)*fx+2*(1-a)*a*q.cx+a*a*q.x,by=(1-a)*(1-a)*fy+2*(1-a)*a*q.cy+a*a*q.y;ctx.lineTo(bx,by);}ctx.stroke();
   const lp=clamp((k-.45)/.55);if(lp>0){const R=40*ease(lp);
    let lg=ctx.createRadialGradient(q.x,q.y,2,q.x,q.y,R*2.4);lg.addColorStop(0,col(c,.5*hot*lp));lg.addColorStop(1,col(c,0));ctx.fillStyle=lg;ctx.fillRect(q.x-R*3,q.y-R*3,R*6,R*6);
    for(let f=0;f<6;f++){const an=f*Math.PI/3+i;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(an);ctx.beginPath();ctx.ellipse(R*.7,0,R*.75,R*.34,0,0,7);ctx.fillStyle=col(c,(.55+.3*(i===active?e:0))*hot*lp);ctx.shadowColor=col(c,.8*hot*lp);ctx.shadowBlur=i===active?30:10;ctx.fill();ctx.restore();}
    ctx.beginPath();ctx.arc(q.x,q.y,R*.28,0,7);ctx.fillStyle='rgba(255,243,207,'+(.9*lp)+')';ctx.fill();
    const words=p.label.split(' ');const lines=words.length>2?[words.slice(0,Math.ceil(words.length/2)).join(' '),words.slice(Math.ceil(words.length/2)).join(' ')]:[p.label];
    ctx.save();ctx.globalAlpha=clamp(lp*1.4);ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.font='700 34px P, serif';ctx.shadowColor='rgba(0,0,0,.85)';ctx.shadowBlur=8;ctx.fillStyle=i===active?'#FFF3CF':'rgba(255,243,207,.78)';
    lines.forEach((ln,z)=>ctx.fillText(ln,q.x,i%2?q.y+R+30+z*40:q.y-R-26-(lines.length-1-z)*40));ctx.restore();}
  });
  const tw=FL.title;ctx.save();ctx.globalAlpha=clamp(grow*1.5);ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.font='700 40px Q, serif';ctx.shadowColor='rgba(0,0,0,.8)';ctx.shadowBlur=10;ctx.fillStyle='#F3D58A';ctx.fillText(tw,540,gy+2);ctx.restore();
  let v=ctx.createRadialGradient(540,H/2,560,540,H/2,1300);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.4)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);}}
};
worlds.footage={cfg:{...worlds.plate.cfg,fs:1.1,box:{left:90,width:900,top:520,height:500}},draw(t,e){ctx.clearRect(0,0,W,H);
 // even, soft darkening (no round blotch): a flat veil, a wide horizontal band behind the verse, a gentle vignette, and the footer panel
 ctx.fillStyle='rgba(4,14,12,.10)';ctx.fillRect(0,0,W,H);
 let b=ctx.createLinearGradient(0,520,0,1440);b.addColorStop(0,'rgba(4,14,12,0)');b.addColorStop(.5,'rgba(4,14,12,.32)');b.addColorStop(1,'rgba(4,14,12,0)');ctx.fillStyle=b;ctx.fillRect(0,520,W,920);
 let bt=ctx.createLinearGradient(0,1250,0,1590);bt.addColorStop(0,'rgba(4,14,12,0)');bt.addColorStop(1,'rgba(4,14,12,.72)');ctx.fillStyle=bt;ctx.fillRect(0,1250,W,340);
 let v=ctx.createRadialGradient(540,H/2,620,540,H/2,1350);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.30)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
 ctx.fillStyle='rgba(4,14,12,.72)';ctx.fillRect(0,1590,W,H-1590)}};
let WORLD='geometry';
const TRANSP=w=>w==='plate'||w==='footage';
window.setWorld=w=>{WORLD=w;document.body.classList.toggle('lt',!!worlds[w].cfg.lt);layout(worlds[w].cfg);document.body.classList.toggle('ft',w==='footage');document.body.style.background=TRANSP(w)?'transparent':'#0a2a24';document.documentElement.style.background=document.body.style.background};
window.setTime=t=>{
 worlds[WORLD].draw(t,eAt(t));
 drawText(t);
 if(!TRANSP(WORLD))document.body.style.opacity=(1-ease(clamp((t-(P.total-0.5))/0.5)));
};
window.drawnText=()=>P.timeline.map((s,i)=>Array.from(document.getElementById('v'+i).children).map(c=>c.textContent).join(' '));
</script></body></html>`;
const pageHtml = path.join(work, "index.html");
writeFileSync(pageHtml, html);

// 5. render
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.goto("file://" + pageHtml);
await page.evaluate(() => document.fonts.ready);

// quality gate 1: the text that is drawn equals the canonical text, byte for byte
const drawn = await page.evaluate(() => window.drawnText());
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
verses.forEach((v, i) => {
  if (sha(drawn[i]) !== sha(v.textUthmani.split(/\s+/).filter(Boolean).join(" ")))
    fail(`${v.key}: drawn text differs from the canonical text`);
});
console.log(
  "text integrity: OK (" +
    verses.length +
    " ayat identical to canonical text apart from stray spaces, sha256 " +
    sha(verses.map((v) => v.textUthmani).join("|")).slice(0, 12) +
    ")",
);

for (const id of templates) {
  const isPlate = id === "plate" || id === "footage";
  let PLATEFILE = PLATE;
  if (id === "footage") {
    const reg = loadRegistry(repo);
    const seed = Number(process.env.FOOTAGE_SEED ?? 0);
    const count = Math.max(2, Math.min(5, Math.round(total / 9)));
    const files = [];
    const used = [];
    let cand = pick(reg, seed, Math.min(reg.length, count + 6));
    // test hook: FOOTAGE_IDS=id1,id2,... renders exactly those registry clips, in that order
    if (process.env.FOOTAGE_IDS) cand = process.env.FOOTAGE_IDS.split(",").map((x) => reg.find((c) => c.id === x)).filter(Boolean);
    // every third Reel gets one clip from Pixabay (only when the PIXABAY_API_KEY secret exists); the rest come from the Mixkit registry
    if (seed % 3 === 0) {
      const px = await pixabayClip(seed);
      if (px) cand.unshift(px);
    }
    cand = diversify(cand);
    for (const c of cand) {
      if (files.length === count) break;
      const f = fetchClip(c, path.join(work, "footage"));
      if (f) {
        files.push(f);
        used.push(c.id);
      } else console.error("footage: could not download " + c.id + ", trying another clip");
    }
    if (files.length < Math.min(2, reg.length)) fail("footage: fewer than two clips could be downloaded");
    PLATEFILE = buildBackground(files, total, seed, path.join(work, "footage-bg.mp4"), FPS);
    writeFileSync(path.join(out, "footage-used.json"), JSON.stringify(used));
    console.log("footage clips:", used.join(", "));
  }
  if (isPlate && !PLATEFILE) fail("the plate template needs PLATE=<background video>");
  await page.evaluate((w) => window.setWorld(w), id);
  if (TR && (await page.evaluate(() => window.TR_OVER)).some(Boolean)) fail(`${id}: the Arabic or English text does not fit the frame`);
  await page.evaluate((x) => window.setTime(x), process.env.STILL_T ? Number(process.env.STILL_T) : PRE + 10.4);
  if (!isPlate) await page.screenshot({ path: path.join(out, `${id}.png`) });
  if (process.env.STILL_ONLY) continue;
  const mp4 = path.join(out, `${id}.mp4`);
  const common = ["-r", String(FPS), "-c:a", "copy", "-t", String(total), "-movflags", "+faststart", mp4];
  const enc = [
    "-c:v",
    "libx264",
    "-preset",
    ENCODE_B ? "medium" : "veryfast",
    "-crf",
    ENCODE_B ? "14" : "18",
    ...(ENCODE_B ? ["-maxrate", "6M", "-bufsize", "12M"] : []),
    "-pix_fmt",
    "yuv420p",
    "-profile:v",
    "high",
    "-x264-params",
    `keyint=${FPS * 2}:min-keyint=${FPS * 2}:scenecut=0`,
  ];
  const args = isPlate
    ? [
        "-y",
        "-v",
        "error",
        "-stream_loop",
        "-1",
        "-i",
        PLATEFILE,
        "-f",
        "image2pipe",
        "-framerate",
        String(FPS),
        "-vcodec",
        "png",
        "-i",
        "-",
        "-i",
        mix,
        "-filter_complex",
        `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},eq=saturation=0.92:brightness=-0.05[bg];[bg][1:v]overlay=format=auto${FOOT ? "" : ",fade=t=in:st=0:d=0.5"},fade=t=out:st=${(total - (FOOT ? 0.7 : 0.5)).toFixed(2)}:d=${FOOT ? 0.7 : 0.5},format=yuv420p[v]`,
        "-map",
        "[v]",
        "-map",
        "2:a",
        ...enc,
        ...common,
      ]
    : [
        "-y",
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        String(FPS),
        "-i",
        "-",
        "-i",
        mix,
        "-map",
        "0:v",
        "-map",
        "1:a",
        // the JPEG frames are full range; convert to normal (limited) range explicitly so every ffmpeg version agrees
        "-vf",
        "scale=in_range=full:out_range=limited,format=yuv420p",
        "-color_range",
        "tv",
        ...enc,
        ...common,
      ];
  const ff = spawn("ffmpeg", args, { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < nF; i++) {
    await page.evaluate((x) => window.setTime(x), i / FPS);
    const buf = isPlate
      ? await page.screenshot({ type: "png", omitBackground: true })
      : await page.screenshot({ type: "jpeg", quality: 93 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  console.log("rendered", id, total.toFixed(2) + "s");
}
await browser.close();
// the test audio is not kept
rmSync(audioFile, { force: true });
rmSync(mix, { force: true });
