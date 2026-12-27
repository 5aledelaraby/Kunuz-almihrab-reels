// Renders one Reel: the ayat phrase by phrase with the recitation, over cinematic backgrounds.
// usage: node cine.mjs <outDir>   env: SURAH FROM TO RECITER("ea:<folder>") FOOTAGE_SEED TR_JSON EN_SURAH
// Writes <outDir>/cine.mp4 and footage-used.json. Quran text comes only from the Tanzil file and is never changed.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { loadRegistry, fetchClip, pixabayClip } from "./footage.mjs";
import { loadTiming, segmentsFor, phrases } from "./timing.mjs";
import { themedClips, walk, spread, pickTheme, TRANSITION, CROSSFADE, TEXT_TOPS, MOVES, TEXT_RISE_PX, TEXT_RISE_SEC, textFadeIn } from "./scenes.mjs";
import { aiImage } from "./ai-image.mjs";
import { ayahCard, footer, fitCard, CARD_BOTTOM_LIMIT, CARD_MIN_HEIGHT, CARD_MIN_TOP, REF_FONT_START, REF_FONT_FLOOR } from "./labels.mjs";

const repo = path.resolve(import.meta.dirname, "../..");
const { chromium } = createRequire(path.join(repo, "package.json"))("playwright");
const out = path.resolve(process.argv[2] ?? "/tmp/cine");
const work = path.join(out, "work");
mkdirSync(work, { recursive: true });
const fail = (m) => { console.error("QUALITY GATE FAILED: " + m); process.exit(2); };

const surah = Number(process.env.SURAH ?? 112), FROM = Number(process.env.FROM ?? 1), TO = Number(process.env.TO ?? 999);
const reciter = process.env.RECITER ?? "ea:Alafasy_128kbps";
if (!reciter.startsWith("ea:")) fail("only EveryAyah reciters are supported");
const folder = reciter.slice(3);
const seed = Number(process.env.FOOTAGE_SEED ?? 0);
const TR = process.env.TR_JSON ? JSON.parse(process.env.TR_JSON) : null;
// The reference on screen needs the surah's name: Arabic from data/surah-names.json, English from the Quran Foundation
// chapter name publish-reel.mjs already fetches for the English Reels (EN_SURAH). The reference sits under the ayah
// (owner's choice, 2026-12-23); see tools/reels-studio/labels.mjs.
const lang = TR ? "en" : "ar";
const surahName = lang === "en"
  ? (process.env.EN_SURAH ?? "")
  : (JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8")).find((x) => x.number === surah)?.nameArabic ?? "");
const PRE = 0.4;

const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");
const verses = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
  .split("\n").filter((l) => l && !l.startsWith("#")).map((l) => {
    const [s, a, ...r] = l.split("|");
    let text = r.join("|");
    if (a === "1" && s !== "1" && s !== "9") { const w = text.split(" "); if (bare(w[0]) === "بسم" && w.length > 4) text = w.slice(4).join(" "); }
    return { surah: Number(s), ayah: Number(a), text };
  }).filter((v) => v.surah === surah && v.ayah >= FROM && v.ayah <= TO);
if (!verses.length) fail("no ayat in range");

// words: a lone pause mark stays with the word before it
const wordsOf = (text) => {
  const w = [];
  for (const t of text.split(/\s+/).filter(Boolean)) /^[\u06d6-\u06ed]+$/.test(t) && w.length ? (w[w.length - 1] += " " + t) : w.push(t);
  return w;
};

// audio and phrases
const timing = loadTiming(folder, path.join(work, "timing"));
const probe = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const wavs = [], cards = [];
let t = PRE;
for (const v of verses) {
  const code = String(surah).padStart(3, "0") + String(v.ayah).padStart(3, "0");
  const mp3 = path.join(work, `${folder.replace(/\W/g, "_")}-${code}.mp3`), wav = mp3.replace(/mp3$/, "wav");
  if (!existsSync(mp3)) execFileSync("curl", ["-sf", "-m", "120", "-A", "kunuz-reels/1.0", "-o", mp3, `https://everyayah.com/data/${folder}/${code}.mp3`]);
  // cut the silence at both ends, keeping a little; the lead that was cut is taken off the word times
  const sd = spawnSync("ffmpeg", ["-v", "info", "-nostats", "-i", mp3, "-af", "silencedetect=n=-55dB:d=0.1", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const lead = /silence_start: -?0(\.0\d*)?\s[\s\S]*?silence_end: ([\d.]+)/.exec(sd);
  const cut = lead ? Math.max(0, Number(lead[2]) - 0.08) : 0;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", mp3, "-ac", "2", "-ar", "48000", "-af",
    `atrim=start=${cut},asetpts=PTS-STARTPTS,areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.12,areverse`, wav]);
  const d = probe(wav);
  const words = wordsOf(v.text);
  const segs = segmentsFor(timing, surah, v.ayah, words.length);
  if (!segs) console.log(`${surah}:${v.ayah}: no word timing for this recitation; the ayah shows whole`);
  const list = segs && !TR ? phrases(words, segs) : [{ a: 0, z: words.length, from: cut, to: cut + d }];
  for (const p of list) cards.push({ ayah: v.ayah, text: words.slice(p.a, p.z).join(" "), start: t + Math.max(0, p.from - cut),
    en: TR?.find((x) => x.key === `${surah}:${v.ayah}`)?.text });
  wavs.push(wav);
  t += d;
}
const total = +(t + 0.8).toFixed(2);
const sha = (s) => createHash("sha256").update(s).digest("hex");
if (sha(cards.map((c) => c.text).join(" ")) !== sha(verses.flatMap((v) => wordsOf(v.text)).join(" "))) fail("drawn text differs from the canonical text");
console.log("text integrity: OK");

// text layers
const n = cards.length;
const top = TR ? 560 : TEXT_TOPS[seed % TEXT_TOPS.length];
const font = (p) => "file://" + path.join(repo, "node_modules/@fontsource", p);
const css = `@font-face{font-family:Q;src:url(${font("amiri-quran/files/amiri-quran-arabic-400-normal.woff2")})}
@font-face{font-family:P;src:url(${font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2")})}
@font-face{font-family:I;src:url(${font("../@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")})}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden}body{position:relative;color:#fff}
.sh{position:absolute;left:-120px;width:1320px;top:${top - 40}px;height:${TR ? 900 : 560}px;background:radial-gradient(closest-side,rgba(0,0,0,.55),rgba(0,0,0,0))}
.box{position:absolute;left:70px;width:940px;top:${top}px;min-height:${CARD_MIN_HEIGHT}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
text-shadow:0 0 6px rgba(0,0,0,.95),0 2px 10px rgba(0,0,0,.95),0 0 30px rgba(0,0,0,.8)}
.v{font-family:Q;line-height:2.1;max-width:940px;-webkit-text-stroke:1px #fff}.n{font-family:P;font-size:30px;opacity:.85;margin-top:14px}
.en{font-family:I,sans-serif;font-size:42px;line-height:1.4;direction:ltr;margin-top:30px}
.f{position:absolute;left:0;width:1080px;top:1500px;display:flex;flex-direction:column;align-items:center;gap:12px;font-family:P,sans-serif;text-shadow:0 2px 8px rgba(0,0,0,.9);opacity:.85}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
async function shot(body, file) {
  const html = path.join(work, "page.html");
  writeFileSync(html, `<!doctype html><html dir="rtl"><meta charset="utf-8"><style>${css}</style><body>${body}</body></html>`);
  await page.goto("file://" + html);
  await page.evaluate(async () => { await Promise.all([document.fonts.load("74px Q", "ب"), document.fonts.load("30px P", "ب")]); await document.fonts.ready; });
  // Fit the card: the ayah shrinks to fit, the reference line never wraps, and neither ever reaches the footer.
  const fit = await page.evaluate(fitCard, { en: !!TR, start: top, bottom: CARD_BOTTOM_LIMIT, minHeight: CARD_MIN_HEIGHT, minTop: CARD_MIN_TOP, refStart: REF_FONT_START, refFloor: REF_FONT_FLOOR });
  // Never a Reel whose text runs into the footer: publish-reel.mjs goes on to the next passage.
  if (fit?.over > 0) fail(`the text does not fit above the footer: ${fit.over}px over at ${fit.font}px, top ${fit.top}`);
  if (fit && fit.refFont < REF_FONT_START) console.error(`reference line shrunk to ${fit.refFont}px to stay on one line`);
  await page.screenshot({ path: file, omitBackground: true });
}
for (const [i, c] of cards.entries())
  await shot(ayahCard({ lang, text: c.text, en: c.en, ayah: c.ayah, name: surahName }), path.join(work, `t${i}.png`));
// The footer carries the site address, the page name and the designer credit. The blue Facebook mark that used to
// sit next to the page name was removed on 2026-12-23 and tests/content.test.mjs keeps it out.
await shot(footer(), path.join(work, "footer.png"));
await browser.close();

// scenes: a new background with a new phrase, but never faster than every 3.5 s
// X is how long a cut takes: the cross-fade is centred on the cut, so the two pictures overlap by X/2 on each side
const X = CROSSFADE;
const cuts = [0];
for (const c of cards.slice(1)) if (c.start - cuts.at(-1) >= 3.5 && total - c.start >= 3) cuts.push(+(c.start - 0.1).toFixed(2));
// a very long phrase still gets a change of picture
for (let i = 0; i < cuts.length; i++) { const end = cuts[i + 1] ?? total; if (end - cuts[i] > 11) cuts.splice(i + 1, 0, +(cuts[i] + (end - cuts[i]) / 2).toFixed(2)); }
cuts.push(total);
const N = cuts.length - 1;

const themes = themedClips(loadRegistry(repo));
// publish-reel.mjs passes on what the ledger allowed (tools/shared/budget.mjs); a standalone run keeps the old rule.
// Only an explicit AI_PICTURES=1 makes pictures. A standalone run makes none: the cap in tools/shared/budget.mjs is zero
// since the owner's decision of 2026-12-27, and this path must not be the way around it.
const useAi = process.env.AI_PICTURES === "1";
// The theme has to fill this Reel's cuts from its own clips; an AI Reel only needs the theme's prompt, so it can use any theme.
// PREV_THEME is the theme of the last Reel that was published, so two Reels in a row do not land on the same one.
let theme = pickTheme(themes, seed, useAi ? 1 : N, process.env.PREV_THEME || "");
if (!theme) fail("no theme has enough clips");
const turn = Math.floor(seed / themes.length);
const scenes = [];
const used = [];
let aiWhy = useAi ? "" : process.env.AI_WHY || "not asked for"; // why this Reel has fewer AI pictures than scenes
// AI backgrounds: one picture per scene, each with its own prompt, so nothing repeats inside a Reel.
// MAX_AI_STILLS keeps a Reel inside the free Workers AI daily allocation; a Reel with more scenes than that,
// or a picture that fails, tops up from the video clips instead of showing the same picture twice.
const MAX_AI_STILLS = 10;
const AI_VARIATIONS = [
  "wide establishing shot", "close detail with shallow depth of field", "low angle looking up",
  "high aerial view", "backlit at golden hour", "soft misty morning light",
  "dramatic storm light", "calm blue hour", "long exposure with soft motion",
  "strong foreground leading the eye",
];
let spent = 0;
if (useAi) {
  for (let i = 0; i < Math.min(N, MAX_AI_STILLS); i++) {
    const prompt = `${theme.prompt}, ${AI_VARIATIONS[(seed + i) % AI_VARIATIONS.length]}`;
    const r = await aiImage(prompt, path.join(work, `ai${i}.jpg`), seed * 100 + i);
    if (r.spent) spent++;
    // written after every picture, so the count is right even when the render dies later
    writeFileSync(path.join(out, "ai-made.json"), JSON.stringify({ spent, usedUp: r.usedUp }));
    if (!r.file) { aiWhy = r.why; break; }
    scenes.push({ file: r.file, still: true });
  }
  if (scenes.length) used.push("ai:" + theme.name);
  // Not one picture: this is an ordinary clip Reel now, so it gets a theme with enough clips for all its cuts.
  else theme = pickTheme(themes, seed, N, process.env.PREV_THEME || "");
}
const aiPictures = scenes.length;
if (aiPictures && aiPictures < N && !aiWhy) aiWhy = `at most ${MAX_AI_STILLS} AI pictures a Reel`;
if (scenes.length < N) {
  const cand = walk(theme.clips, turn, N - scenes.length + 3);
  if (seed % 3 === 0 && !scenes.length) { const px = await pixabayClip(seed); if (px) cand.unshift(px); }
  for (const c of cand) {
    if (scenes.length === N) break;
    const f = fetchClip(c, path.join(work, "footage"));
    if (f) { scenes.push({ file: f }); used.push(c.id); }
  }
}
if (!scenes.length) fail("no background could be made");
// one background per cut; when the material is shorter than the Reel, the same picture never comes twice in a row
const seq = spread(scenes, N, seed);
const transition = TRANSITION;
console.log(`theme ${theme.name}, transition ${transition}, ${N} scenes from ${scenes.length}, ${n} phrases`);
// Also on stderr: publish-reel.mjs keeps a successful render's stderr, so this survives in the run log and says
// whether the backgrounds were AI pictures or footage clips.
console.error(`backgrounds: ${N} cuts, ${aiPictures} AI pictures, ${scenes.length - aiPictures} video clips${aiWhy ? ` (${aiWhy})` : ""}, ${used.join(",") || "none"}`);
writeFileSync(path.join(out, "backgrounds.json"), JSON.stringify({ ai: aiPictures, clips: scenes.length - aiPictures, ...(aiWhy ? { why: aiWhy } : {}) }));
writeFileSync(path.join(out, "footage-used.json"), JSON.stringify(used));

const args = ["-y", "-v", "error"];
const F = [];
const len = (i) => cuts[i + 1] - cuts[i] + (i < N - 1 ? X : 0);
for (let i = 0; i < N; i++) {
  const s = seq[i];
  args.push(...(s.still ? ["-loop", "1", "-framerate", "30"] : ["-stream_loop", "-1"]), "-t", (len(i) + 0.5).toFixed(2), "-i", s.file);
}
for (let i = 0; i < n; i++) args.push("-i", path.join(work, `t${i}.png`));
args.push("-i", path.join(work, "footer.png"));
for (let i = 0; i < N; i++) {
  const L = len(i).toFixed(2), p = `min(t/${L},1)`, move = MOVES[(seed + i) % MOVES.length];
  const amount = seq[i].still ? 0.22 : 0.1;
  const z = move === "out" ? `${1 + amount}-${amount}*${p}` : move === "in" ? `1+${amount}*${p}` : `${1 + amount}`;
  const x = move === "left" ? `(iw-1080)*(1-${p})` : move === "right" ? `(iw-1080)*${p}` : "(iw-1080)/2";
  const y = move === "up" ? `(ih-1920)*(1-${p})` : "(ih-1920)/2";
  F.push(`[${i}:v]fps=30,trim=duration=${L},setpts=PTS-STARTPTS,crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920:flags=lanczos,` +
    `scale=w='trunc(540*(${z}))*2':h='trunc(960*(${z}))*2':eval=frame:flags=lanczos:out_range=tv,crop=1080:1920:x='${x}':y='${y}',eq=brightness=-0.07:saturation=1.08:contrast=1.04,format=yuv420p,setsar=1,settb=AVTB[c${i}]`);
}
let last = "c0";
for (let i = 1; i < N; i++) {
  F.push(`[${last}][c${i}]xfade=transition=${transition}:duration=${X}:offset=${(cuts[i] - X / 2).toFixed(2)}[x${i}]`);
  last = "x" + i;
}
cards.forEach((c, i) => {
  // The phrase arrives softly (see textFadeIn in scenes.mjs): the opening phrase fades in inside the silence before
  // the recitation, later phrases arrive at full opacity and carry the rise instead. The fade-out at the end of a
  // phrase is unchanged.
  const a = i ? c.start - 0.1 : 0.0, b = i < n - 1 ? cards[i + 1].start - 0.1 : total - 0.1;
  const OUT = Math.min(0.3, (b - a) / 3);
  const IN = textFadeIn(i, c.start, a);
  const rise = `min((t-${a.toFixed(2)})/${TEXT_RISE_SEC},1)`;
  F.push(`[${N + i}:v]loop=loop=-1:size=1,fps=30,trim=duration=${total},format=rgba` +
    (IN > 0 ? `,fade=t=in:st=${a.toFixed(2)}:d=${IN.toFixed(2)}:alpha=1` : "") +
    `,fade=t=out:st=${(b - OUT).toFixed(2)}:d=${OUT.toFixed(2)}:alpha=1[t${i}]`);
  F.push(`[${last}][t${i}]overlay=enable='between(t,${a.toFixed(2)},${b.toFixed(2)})':x=0:y='(1-${rise})*(1-${rise})*${TEXT_RISE_PX}'[o${i}]`);
  last = "o" + i;
});
F.push(`[${last}][${N + n}:v]overlay,fade=t=out:st=${(total - 0.6).toFixed(2)}:d=0.6,format=yuv420p[v]`);
// loudness: join the recitation, measure it, then one constant gain to -16 LUFS and a gentle limiter
const joined = path.join(work, "joined.wav"), list = path.join(work, "list.txt");
writeFileSync(list, wavs.map((w) => `file '${w}'`).join("\n"));
execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-af", `adelay=${PRE * 1000}|${PRE * 1000},apad,atrim=0:${total}`, joined]);
const meter = spawnSync("ffmpeg", ["-v", "info", "-nostats", "-i", joined, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr;
const lufs = Number([...meter.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1]);
if (!Number.isFinite(lufs)) fail("loudness could not be measured");
args.push("-i", joined);
F.push(`[${N + n + 1}:a]volume=${(-15.8 - lufs).toFixed(2)}dB,alimiter=limit=0.7:level=false,aresample=48000[a]`);
execFileSync("ffmpeg", [...args, "-filter_complex", F.join(";"), "-map", "[v]", "-map", "[a]", "-t", String(total), "-r", "30", "-c:v", "libx264", "-preset", "veryfast",
  "-crf", "21", "-maxrate", "12M", "-bufsize", "24M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", path.join(out, "cine.mp4")], { stdio: "inherit" });
