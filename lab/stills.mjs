// Lab only: the old and the new look over the same pictures, and how many passages still fit.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import * as OLD from "./old-labels.mjs";
import * as NEW from "../tools/reels-studio/labels.mjs";
import { loadRegistry, fetchClip } from "../tools/reels-studio/footage.mjs";
import { TEXT_TOPS } from "../tools/reels-studio/scenes.mjs";
import { QURAN_PASSAGES, DUA_PASSAGES, SELECTED_PASSAGES, FLOWER_PASSAGES, RAMADAN_PASSAGES } from "../tools/shared/content.mjs";
const repo = process.cwd(), out = path.join(repo, "lab-out"); mkdirSync(out, { recursive: true });
const font = (p) => "file://" + path.join(repo, "node_modules/@fontsource", p);
const fonts = { quran: font("amiri-quran/files/amiri-quran-arabic-400-normal.woff2"), arabic: font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2"), latin: font("../@fontsource-variable/inter/files/inter-latin-wght-normal.woff2") };
const oldCss = ({ top, en }) => `@font-face{font-family:Q;src:url(${fonts.quran})}
@font-face{font-family:P;src:url(${fonts.arabic})}
@font-face{font-family:I;src:url(${fonts.latin})}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden}body{position:relative;color:#fff}
.sh{position:absolute;left:-120px;width:1320px;top:${top - 40}px;height:${en ? 900 : 560}px;background:radial-gradient(closest-side,rgba(0,0,0,.55),rgba(0,0,0,0))}
.box{position:absolute;left:70px;width:940px;top:${top}px;min-height:480px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
text-shadow:0 0 6px rgba(0,0,0,.95),0 2px 10px rgba(0,0,0,.95),0 0 30px rgba(0,0,0,.8)}
.v{font-family:Q;line-height:2.1;max-width:940px;-webkit-text-stroke:1px #fff}.n{font-family:P;font-size:30px;opacity:.85;margin-top:14px}
.en{font-family:I,sans-serif;font-size:42px;line-height:1.4;direction:ltr;margin-top:30px}
.f{position:absolute;left:0;width:1080px;top:1500px;display:flex;flex-direction:column;align-items:center;gap:12px;font-family:P,sans-serif;text-shadow:0 2px 8px rgba(0,0,0,.9);opacity:.85}`;
const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");
const T = new Map(readFileSync("data/sources/tanzil-quran-uthmani-marks-1.1.txt", "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => { const [s, a, ...r] = l.split("|"); let t = r.join("|"); if (a === "1" && s !== "1" && s !== "9") { const w = t.split(" "); if (bare(w[0]) === "بسم" && w.length > 4) t = w.slice(4).join(" "); } return [`${s}:${a}`, t]; }));
const names = new Map(JSON.parse(readFileSync("data/surah-names.json", "utf8")).map((x) => [x.number, x.nameArabic]));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
async function draw(M, css, top, en, body, file) {
  const html = path.join(out, "page.html");
  writeFileSync(html, `<!doctype html><html dir="rtl"><meta charset="utf-8"><style>${css}</style><body>${body}</body></html>`);
  await page.goto("file://" + html);
  await page.evaluate(async () => { await Promise.all([document.fonts.load("74px Q", "ب"), document.fonts.load("30px P", "ب")]); await document.fonts.ready; });
  const fit = await page.evaluate(M.fitCard, { en, start: top, bottom: M.CARD_BOTTOM_LIMIT, minHeight: M.CARD_MIN_HEIGHT, minTop: M.CARD_MIN_TOP, refStart: M.REF_FONT_START, refFloor: M.REF_FONT_FLOOR });
  if (file) await page.screenshot({ path: file, omitBackground: true });
  return fit;
}
const EN = { "2:255": null };
async function english(s, a) { const r = await fetch(`https://api.quran.com/api/v4/quran/translations/20?verse_key=${s}:${a}`, { headers: { "User-Agent": "kunuz-reels/1.0" } }); const j = await r.json(); return String(j.translations?.[0]?.text ?? "").replace(/<sup[^>]*>.*?<\/sup>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(); }
const report = [];
if (process.env.FIT === "1") {
  const all = [...new Set([...QURAN_PASSAGES, ...DUA_PASSAGES, ...SELECTED_PASSAGES, ...RAMADAN_PASSAGES, ...FLOWER_PASSAGES.map((f) => [f.surah, f.from, f.to])].flatMap(([s, f, t]) => Array.from({ length: t - f + 1 }, (_, i) => `${s}:${f + i}`)))];
  for (const top of TEXT_TOPS) for (const k of all) {
    const [s, a] = k.split(":").map(Number);
    const res = [];
    for (const [M, css] of [[OLD, oldCss({ top })], [NEW, NEW.frameCss({ top, fonts })]]) { const f = await draw(M, css, top, false, M.ayahCard({ lang: "ar", text: T.get(k), ayah: a, name: names.get(s) })); res.push(f); }
    if (res[0].over || res[1].over || res[0].font - res[1].font >= 6) report.push(["ar", top, k, ...res.map((r) => `${r.over ? "OVER " + r.over : "ok"} ${r.font}px top ${r.top}`)].join(" | "));
  }
  report.push(`arabic ayat checked: ${all.length} at ${TEXT_TOPS.length} places`);
  const g = [...new Set(QURAN_PASSAGES.flatMap(([s, f, t]) => Array.from({ length: t - f + 1 }, (_, i) => `${s}:${f + i}`)))];
  for (const k of g) {
    const [s, a] = k.split(":").map(Number), en = await english(s, a), res = [];
    for (const [M, css] of [[OLD, oldCss({ top: 560, en: true })], [NEW, NEW.frameCss({ top: 560, en: true, fonts })]]) res.push(await draw(M, css, 560, true, M.ayahCard({ lang: "en", text: T.get(k), en, ayah: a, name: "Al-Baqarah" })));
    if (res[0].over || res[1].over || res[0].font - res[1].font >= 6) report.push(["en", 560, k, ...res.map((r) => `${r.over ? "OVER " + r.over : "ok"} ${r.font}px top ${r.top}`)].join(" | "));
  }
  report.push(`english ayat checked: ${g.length}`);
}
const reg = loadRegistry(repo), pick = (re, n = 0) => reg.filter((c) => re.test(c.title))[n];
const shots = [
  ["mosque", /mosque|minaret/i, 0, [2, 186], 640], ["snow", /snow/i, 1, [94, 5], 420], ["sea", /ocean|waves/i, 0, [55, 19], 880],
  ["flower", /flower|blossom/i, 2, [3, 8], 560], ["clouds", /cloud/i, 1, [13, 28], 760], ["night", /stars|night/i, 0, [93, 5], 640],
  ["en-sea", /beach|coast/i, 0, [94, 6], 560, "Ash-Sharh"], ["en-desert", /desert|dune/i, 1, [2, 286], 560, "Al-Baqarah"], ["long", /waterfall/i, 0, [2, 255], 420],
];
for (const [id, re, nth, [s, a], top, enName] of shots) {
  const clip = fetchClip(pick(re, nth), path.join(out, "clips"));
  if (!clip) { report.push(`${id}: no clip`); continue; }
  const bg = path.join(out, `${id}-bg.png`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "2", "-i", clip, "-frames:v", "1", "-vf", "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920,eq=brightness=-0.07:saturation=1.08:contrast=1.04", bg]);
  const en = enName ? await english(s, a) : undefined, lang = enName ? "en" : "ar", name = enName ?? names.get(s);
  for (const [v, M, css, frame] of [["old", OLD, oldCss({ top, en: !!en }), OLD.footer()], ["new", NEW, NEW.frameCss({ top, en: !!en, fonts }), NEW.frame(lang)]]) {
    const fit = await draw(M, css, top, !!en, M.ayahCard({ lang, text: T.get(`${s}:${a}`), en, ayah: a, name }), path.join(out, "t.png"));
    await draw(M, css, top, !!en, frame, path.join(out, "f.png"));
    report.push(`${id} ${v}: ${JSON.stringify(fit)}`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", bg, "-i", path.join(out, "f.png"), "-i", path.join(out, "t.png"), "-filter_complex", "[0][1]overlay[a];[a][2]overlay,format=yuvj444p", "-q:v", "2", "-frames:v", "1", path.join(out, `${id}-${v}.jpg`)]);
  }
}
await browser.close();
for (const f of ["t.png", "f.png", "page.html", "clips"]) rmSync(path.join(out, f), { recursive: true, force: true });
execFileSync("sh", ["-c", `rm -f ${out}/*-bg.png`]);
writeFileSync(path.join(out, "report.txt"), report.join("\n") + "\n");
