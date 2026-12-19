// One picture post on the Facebook Page (see README.md). Usage: node publish-post.mjs <slot p1..p5> <outDir> <stateFile>
// Kinds: prophet (a Quran passage about a Prophet, Tanzil text verbatim, with a question that the passage answers)
//        tafsir  (one ayah with its short explanation from al-Tafsir al-Muyassar, King Fahd Complex, read from
//                 AlQuran.cloud during the run, not stored; its re-use terms are still unverified: owner decision 2026-12-19)
//        surah   (facts about a surah from the Quran Foundation chapters API, read during the run, not stored).
// Env: REELS_MODE (dry|publish), FB_PAGE_TOKEN, optional REELS_PAGE_ID, REELS_DATE.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { hijriOf, hashtags } from "../reels-studio/hijri.mjs";

const repo = path.resolve(import.meta.dirname, "../..");
const require = createRequire(path.join(repo, "package.json"));
const [slot, out, stateFile] = process.argv.slice(2);
const SLOTS = ["p1", "p2", "p3", "p4", "p5"];
if (!SLOTS.includes(slot) || !out || !stateFile) {
  console.error("usage: publish-post.mjs <p1..p5> <outDir> <stateFile>");
  process.exit(2);
}
const MODE = process.env.REELS_MODE === "publish" ? "publish" : "dry";
const date = process.env.REELS_DATE ?? new Date().toISOString().slice(0, 10);
const key = `post:${date}:${slot}`;
const log = (...a) => console.log(`[posts ${key}]`, ...a);
const AD = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { reels: [] };
if (state.reels.some((r) => r.key === key && r.status === "published")) {
  log("already published; nothing to do");
  process.exit(0);
}
const dayNo = Math.floor(Date.parse(date + "T00:00:00Z") / 86_400_000);
const n = dayNo * SLOTS.length + SLOTS.indexOf(slot);
const dateObj = new Date(date + "T12:00:00Z");
const hijri = hijriOf(dateObj);

// Passages about the Prophets: the question is only a hook, the answer is the verse itself (Tanzil text, verbatim).
const PEACE = "عليه السلام";
const PROPHETS = [
  ["إبراهيم", PEACE, "لمّا اتحط في النار.. إيه اللي حصل؟ 🔥", 21, 69, 69],
  ["نوح", PEACE, "نوح شكا لربه من قومه.. قال إيه؟", 71, 5, 6],
  ["يوسف", PEACE, "أول حلم شافه يوسف وهو صغير.. كان إيه؟ ✨", 12, 4, 4],
  ["يعقوب", PEACE, "يعقوب لمّا حزن على يوسف.. قال إيه؟", 12, 86, 86],
  ["موسى", PEACE, "موسى لمّا كان محتاج.. دعا بإيه؟", 28, 24, 24],
  ["أيوب", PEACE, "أيوب وقت البلاء.. نادى ربه بإيه؟", 21, 83, 83],
  ["سليمان", PEACE, "سليمان والنملة.. إيه اللي حصل؟ 🐜", 27, 18, 19],
  ["زكريا", PEACE, "زكريا نادى ربه في السر.. قال إيه؟", 19, 3, 4],
  ["عيسى", PEACE, "أول كلام قاله عيسى وهو في المهد؟", 19, 30, 30],
  ["محمد", "صلى الله عليه وسلم", "في الغار مع أبي بكر.. قال له إيه؟", 9, 40, 40],
  ["إسماعيل", PEACE, "حوار إبراهيم مع ابنه إسماعيل.. كان إيه؟", 37, 102, 102],
  ["شعيب", PEACE, "شعيب قال: وما توفيقي إلا بـ.. إيه؟", 11, 88, 88],
  ["موسى", PEACE, "موسى عند البحر والجيش وراهم.. قال إيه؟ 🌊", 26, 61, 62],
  ["إدريس", PEACE, "إدريس.. اتوصف في القرآن بإيه؟", 19, 56, 57],
];
const TAFSIR_AYAT = [[2,152],[2,153],[2,186],[3,139],[13,28],[94,5],[94,6],[93,3],[93,5],[65,3],[39,53],[40,60],[20,46],[57,4],[50,16]];
const kind = ["p1", "p3", "p5"].includes(slot) ? "prophet" : slot === "p4" ? "tafsir" : "surah";
const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");

let card; // {title, hook, body, foot}
let caption;
let surahNo;
if (kind === "prophet") {
  const k = Math.floor(n / 5) * 3 + ["p1", "p3", "p5"].indexOf(slot);
  const [name, salam, hook, s, from, to] = PROPHETS[k % PROPHETS.length];
  const tanzil = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("|"))
    .map(([su, ay, ...t]) => ({ s: +su, a: +ay, t: t.join("|") }));
  const ayat = tanzil.filter((x) => x.s === s && x.a >= from && x.a <= to);
  if (ayat.length !== to - from + 1) throw new Error(`passage ${s}:${from}-${to} not found in the Tanzil file`);
  // ayah 1 of a surah starts with the basmala in the Tanzil file: not used here (no passage starts at ayah 1)
  const text = ayat.map((x) => x.t.split(/\s+/).filter(Boolean).join(" ")).join(" ");
  surahNo = s;
  const surahs = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8"));
  const surahAr = surahs.find((x) => x.number === s)?.nameArabic;
  if (!surahAr) throw new Error(`no Arabic name for surah ${s}`);
  const range = from === to ? `الآية ${AD(from)}` : `الآيات ${AD(from)}–${AD(to)}`;
  card = { title: `من قصة نبي الله ${name}`, hook, body: text, foot: `سورة ${surahAr} · ${range}` };
  caption = [
    `${hook}`,
    text,
    `من قصة نبي الله ${name} ${salam} · سورة ${surahAr} · ${range}`,
    "نص القرآن: مشروع تنزيل (tanzil.net)",
    `https://kunuzalmihrab.com/ar/quran/${s}`,
    "كنوز المحراب · kunuzalmihrab.com",
    hashtags({ n, date: dateObj, h: hijri, isDua: false }) + " #قصص_الأنبياء",
  ].join("\n\n");
} else if (kind === "tafsir") {
  const tanzil = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("|"))
    .map(([su, ay, ...t]) => ({ s: +su, a: +ay, t: t.join("|") }));
  const surahs = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8"));
  const k0 = Math.floor(n / 5);
  let done = false;
  for (let t = 0; t < TAFSIR_AYAT.length && !done; t++) {
    const [s, a] = TAFSIR_AYAT[(k0 + t) % TAFSIR_AYAT.length];
    const res = await fetch(`https://api.alquran.cloud/v1/ayah/${s}:${a}/ar.muyassar`);
    if (!res.ok) continue;
    const d = (await res.json()).data;
    const tafsir = String(d?.text ?? "").trim();
    const ayah = tanzil.find((x) => x.s === s && x.a === a);
    const surahAr = surahs.find((x) => x.number === s)?.nameArabic;
    if (d?.edition?.identifier !== "ar.muyassar" || !tafsir || tafsir.length > 420 || !ayah || !surahAr) continue;
    surahNo = s;
    const text = ayah.t.split(/\s+/).filter(Boolean).join(" ");
    card = { title: `سورة ${surahAr} · الآية ${AD(a)}`, hook: "إيه معنى الآية دي؟ 🤍", body: text, foot: "", tafsir };
    caption = [
      "إيه معنى الآية دي؟ 🤍",
      text,
      `سورة ${surahAr} · الآية ${AD(a)}`,
      `التفسير الميسر:\n${tafsir}`,
      "نص القرآن: مشروع تنزيل (tanzil.net) · التفسير الميسر: مجمع الملك فهد لطباعة المصحف الشريف",
      `https://kunuzalmihrab.com/ar/quran/${s}`,
      "كنوز المحراب · kunuzalmihrab.com",
      hashtags({ n, date: dateObj, h: hijri, isDua: false }) + " #تفسير #التفسير_الميسر",
    ].join("\n\n");
    done = true;
  }
  if (!done) throw new Error("no ayah with a usable Muyassar text");
} else {
  const k = Math.floor(n / 5);
  surahNo = ((k * 7) % 114) + 1; // 7 and 114 share no factor: every surah comes up once in 114 posts
  const res = await fetch(`https://api.quran.com/api/v4/chapters/${surahNo}?language=ar`);
  if (!res.ok) throw new Error(`chapters API HTTP ${res.status}`);
  const c = (await res.json()).chapter;
  const place = c.revelation_place === "madinah" ? "مدنية" : c.revelation_place === "makkah" ? "مكية" : null;
  if (!place || !c.verses_count || !c.name_arabic) throw new Error("incomplete chapter data");
  const lines = [
    `${place}`,
    `عدد آياتها ${AD(c.verses_count)} آية`,
    `ترتيبها في المصحف ${AD(c.id)}`,
    `ترتيب نزولها ${AD(c.revelation_order)}`,
  ];
  card = {
    title: `سورة ${c.name_arabic}`,
    hook: "تعرف إيه عن السورة دي؟ 🤔",
    body: lines.join("\n"),
    foot: "من بيانات مؤسسة القرآن",
  };
  caption = [
    `تعرف إيه عن سورة ${c.name_arabic}؟ 🤔`,
    `• ${lines.join("\n• ")}`,
    "بيانات السور: مؤسسة القرآن (Quran.com)",
    `اقرأها واسمعها: https://kunuzalmihrab.com/ar/quran/${c.id}`,
    "كنوز المحراب · kunuzalmihrab.com",
    hashtags({ n, date: dateObj, h: hijri, isDua: false }) + " #سور_القرآن #معلومات_قرآنية",
  ].join("\n\n");
}

// ---- image (1080x1350), Playwright ----
const font = (rel) => pathToFileURL(path.join(repo, "node_modules/@fontsource", rel)).href;
const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
// five colour themes, a different one for each post of the day and a shift every day: [centre, middle, edge, band, gold]
const THEMES = [
  ["#1b5a4a", "#0f3b31", "#082620", "#16866C", "#E3C480"],
  ["#1d3f6e", "#12284a", "#0a1830", "#2a5f9e", "#F0D9A0"],
  ["#5a2a3a", "#3a1824", "#240e16", "#8a3d55", "#F0D2A0"],
  ["#4a3d1a", "#2f2610", "#1d1708", "#8a6d1f", "#F3E2A9"],
  ["#2f3f4f", "#1c2833", "#111a22", "#46647f", "#E6D3A3"],
];
const TH = THEMES[(n + dayNo) % THEMES.length];
const long = card.body.length > 160;
const bodyPx = card.tafsir ? (card.body.length > 120 ? 46 : 56) : kind === "surah" ? 64 : long ? 54 : card.body.length > 70 ? 66 : 80;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Q;src:url(${font("amiri-quran/files/amiri-quran-arabic-400-normal.woff2")})}
@font-face{font-family:P;font-weight:400 700;src:url(${font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-500-normal.woff2")})}
@font-face{font-family:P;font-weight:700;src:url(${font("ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2")})}
html,body{margin:0;width:1080px;height:1350px;background:${TH[2]};overflow:hidden;font-family:P;direction:rtl}
.bg{position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,${TH[0]} 0,${TH[1]} 55%,${TH[2]} 100%)}
.top{position:absolute;top:90px;width:1080px;text-align:center;color:${TH[4]};font-weight:700;font-size:54px}
.hook{position:absolute;top:210px;width:900px;left:90px;text-align:center;color:#F6F2E9;font-size:44px;line-height:1.6}
.body{position:absolute;left:90px;width:900px;top:330px;height:${card.tafsir ? 420 : 600}px;display:flex;align-items:center;justify-content:center;text-align:center;color:#F6F2E9;white-space:pre-line;font-size:${bodyPx}px;line-height:${kind === "surah" ? 1.9 : 2.1};font-family:${kind === "surah" ? "P" : "Q"}}
.taf{position:absolute;left:90px;width:900px;top:800px;text-align:center;color:#E8EEE9;font-size:38px;line-height:1.8}
.foot{position:absolute;top:1030px;width:1080px;text-align:center;color:${TH[4]};font-size:40px}
.band{position:absolute;left:0;top:1190px;width:1080px;height:160px;background:${TH[3]};text-align:center;color:#fff}
.band .n{font-weight:700;font-size:62px;margin-top:20px}.band .u{font-size:30px;opacity:.92;direction:ltr}
</style><div class="bg"></div><div class="top">${esc(card.title)}</div><div class="hook">${esc(card.hook)}</div>
<div class="body">${esc(card.body)}</div>${card.tafsir ? `<div class="taf">${esc(card.tafsir)}</div>` : ""}<div class="foot">${esc(card.foot)}</div>
<div class="band"><div class="n">كنوز المحراب</div><div class="u">kunuzalmihrab.com</div></div>`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "card.html"), html);
const { chromium } = require("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
await page.goto(pathToFileURL(path.join(out, "card.html")).href);
await page.evaluate(() => document.fonts.ready);
const png = path.join(out, "post.png");
await page.screenshot({ path: png });
await browser.close();
writeFileSync(path.join(out, "caption.txt"), caption);
log(`kind ${kind}, surah ${surahNo}, image and caption ready (${caption.length} chars)`);

const entry = { key, mode: MODE, kind, surah: surahNo, at: new Date().toISOString(), status: "rendered" };
if (MODE !== "publish") {
  entry.status = "dry-run";
  console.log(JSON.stringify(entry));
  process.exit(0);
}

// ---- publish: POST /{page}/photos (multipart) ----
let token = process.env.FB_PAGE_TOKEN?.trim();
const givenToken = token;
if (!token) {
  console.error("FB_PAGE_TOKEN missing");
  process.exit(1);
}
const G = "https://graph.facebook.com/v25.0";
const jf = async (url, init, what) => {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${what} failed (HTTP ${res.status}${body?.error?.code ? `, code ${body.error.code}` : ""}): ${body?.error?.message ?? "no message"}`);
  return body;
};
try {
  const me = await jf(`${G}/me?fields=id,name`, { headers: { Authorization: `Bearer ${token}` } }, "me");
  let pageId = String(me.id);
  const acc = await jf(`${G}/me/accounts?fields=id,name,access_token&limit=100`, { headers: { Authorization: `Bearer ${token}` } }, "accounts").catch(() => null);
  if (acc?.data?.length) {
    const wanted = process.env.REELS_PAGE_ID?.trim();
    const hits = acc.data.filter((p) => (wanted ? p.id === wanted : /محراب|mihrab/i.test(p.name ?? "")));
    const pick = hits.length === 1 ? hits[0] : acc.data.length === 1 ? acc.data[0] : null;
    if (!pick) throw new Error("could not choose the Page; set REELS_PAGE_ID");
    pageId = pick.id;
    token = pick.access_token;
  }
  const form = new FormData();
  form.set("source", new Blob([readFileSync(png)], { type: "image/png" }), "post.png");
  form.set("caption", caption);
  form.set("published", "true");
  const r = await jf(`${G}/${pageId}/photos`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form }, "photo");
  entry.postId = String(r.post_id ?? r.id);
  entry.status = "published";
  log("published " + entry.postId);
} catch (e) {
  entry.status = "failed";
  entry.error = String(e.message).replaceAll(givenToken, "***").replaceAll(token, "***");
  console.error(entry.error);
}
state.reels = state.reels.filter((r) => r.key !== key).concat(entry);
mkdirSync(path.dirname(stateFile), { recursive: true });
writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
console.log(JSON.stringify(entry));
process.exit(entry.status === "published" ? 0 : 1);
