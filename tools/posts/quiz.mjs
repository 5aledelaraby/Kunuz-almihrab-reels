// Interactive picture posts (slots q1..q5, r1, r2). Everything shown is computed from the Tanzil file in this repository
// (Arabic text, verbatim), data/surah-names.json and the Quran Foundation API (tajweed colours, read during the run, not stored).
// No explanation, ruling or meaning is written here: the posts only ask a question and, later the same day, give the answer.
//   q1 complete the ayah (the last words are hidden)      q2 which surah is this ayah from
//   q3 find the tajweed rule in the ayah (question)       q4 how many ayat does a surah have (three choices)
//   q5 which reciter do you listen to (a question, no vote)  r1 the answers to q1, q2 and q4
//   r2 the answer to q3: the letters of the rule coloured, with the rule's name
// A question and its answer are the same function of the day, so r1 and r2 always match the questions of their day. r1 only
// answers the questions that really went out that day.
import { readFileSync } from "node:fs";
import path from "node:path";
import { QURAN_PASSAGES, DUA_PASSAGES, SELECTED_PASSAGES, TAFSIR_AYAT, PROPHETS } from "../shared/content.mjs";

const MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/;
const isLetter = (ch) => /\S/.test(ch) && !MARKS.test(ch);
const AD = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const LET = ["أ", "ب", "ج"];

// tajweed classes of the Quran Foundation markup, with the usual Arabic name of the rule (names only, no definitions)
export const TAJWEED_RULES = [
  ["qalaqah", "القلقلة"],
  ["ghunnah", "الغنّة"],
  ["ikhafa", "الإخفاء"],
  ["iqlab", "الإقلاب"],
  ["idgham_ghunnah", "الإدغام بغنّة"],
  ["idgham_wo_ghunnah", "الإدغام بغير غنّة"],
  ["madda_necessary", "المدّ اللازم"],
  ["madda_obligatory", "المدّ الواجب"],
  ["madda_permissible", "المدّ الجائز"],
  ["madda_normal", "المدّ الطبيعي"],
  ["ikhafa_shafawi", "الإخفاء الشفوي"],
  ["idgham_shafawi", "الإدغام الشفوي"],
];

export function loadData(repo) {
  const tanzil = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("|"))
    .map(([s, a, ...t]) => ({ s: +s, a: +a, text: t.join("|").split(/\s+/).filter(Boolean).join(" ") }));
  const surahs = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8"));
  const count = {};
  for (const x of tanzil) count[x.s] = Math.max(count[x.s] ?? 0, x.a);
  const byKey = new Map(tanzil.map((x) => [`${x.s}:${x.a}`, x]));
  // the ayat of the passages already checked for the Reels and posts, one entry each
  const keys = new Set();
  const addRange = (s, a, b) => {
    for (let i = a; i <= b; i++) keys.add(`${s}:${i}`);
  };
  for (const [s, a, b] of [...QURAN_PASSAGES, ...DUA_PASSAGES, ...SELECTED_PASSAGES]) addRange(s, a, b);
  for (const [s, a] of TAFSIR_AYAT) addRange(s, a, a);
  for (const p of PROPHETS) addRange(p[3], p[4], p[5]);
  const realWords = (t) => t.split(" ").filter((w) => [...w].some(isLetter));
  const pool = [...keys]
    .map((k) => byKey.get(k))
    .filter((x) => x && x.a > 1 && realWords(x.text).length >= 5 && realWords(x.text).length <= 14)
    .sort((p, q) => p.s - q.s || p.a - q.a);
  // "Which surah is this ayah from?" has one answer only when no other surah has the same words (20:24 and 79:17 do)
  const words = (t) => [...t].filter(isLetter).join("");
  const homes = new Map();
  for (const x of tanzil) homes.set(words(x.text), (homes.get(words(x.text)) ?? new Set()).add(x.s));
  const onlyHere = (x) => homes.get(words(x.text)).size === 1;
  const name = (s) => surahs.find((x) => x.number === s)?.nameArabic;
  const named = surahs.map((x) => x.number).sort((a, b) => a - b); // only surahs whose Arabic name is in data/surah-names.json are used
  // any ayah of a named surah with 4 to 12 words can carry the tajweed question
  const tajweedPool = tanzil.filter((x) => named.includes(x.s) && realWords(x.text).length >= 4 && realWords(x.text).length <= 12);
  const usable = pool.filter((x) => named.includes(x.s));
  return { tanzil, byKey, surahs, count, pool: usable, surahPool: usable.filter(onlyHere), name, realWords, named, tajweedPool };
}

const pick = (arr, k) => arr[((k % arr.length) + arr.length) % arr.length];

function completeAyah(D, dayNo) {
  const x = pick(D.pool, dayNo * 7 + 1);
  const tokens = x.text.split(" ");
  const realIdx = tokens.map((w, i) => ([...w].some(isLetter) ? i : -1)).filter((i) => i >= 0);
  const cut = realIdx[realIdx.length - 2]; // the last two words are hidden (with any stop mark after them)
  const shown = tokens.slice(0, cut).join(" ");
  const hidden = tokens.slice(cut).join(" ");
  return { x, shown, hidden };
}

function whichSurah(D, dayNo) {
  const x = pick(D.surahPool, dayNo * 11 + 5);
  const others = [];
  for (let k = 1; others.length < 2; k++) {
    const s = pick(D.named, D.named.indexOf(x.s) + k * 17 + dayNo * 3);
    if (s !== x.s && !others.includes(s)) others.push(s);
  }
  const opts = [x.s, ...others];
  const rot = dayNo % 3;
  const ordered = opts.map((_, i) => opts[(i + rot) % 3]);
  return { x, options: ordered, answerIndex: ordered.indexOf(x.s) };
}

function numbers(D, dayNo) {
  const s = pick(D.named, dayNo * 13 + 4);
  const c = D.count[s];
  const offs = [[7, -4], [-5, 9], [3, 12], [-3, -8]][dayNo % 4];
  const vals = [c, ...offs.map((o) => (c + o > 0 ? c + o : c + Math.abs(o) + 2))];
  const uniq = [...new Set(vals)];
  while (uniq.length < 3) uniq.push(c + uniq.length * 5);
  const rot = (dayNo + 1) % 3;
  const ordered = uniq.map((_, i) => uniq[(i + rot) % 3]);
  return { s, c, options: ordered, answerIndex: ordered.indexOf(c) };
}

// ---- tajweed: the ayah drawn from the Tanzil text, with the letters of one rule marked using the Quran Foundation markup ----
function parseTajweed(markup) {
  const html = markup.replace(/<span class=end>.*?<\/span>/g, "").trim();
  const out = [];
  const re = /<tajweed class=([a-z_]+)>(.*?)<\/tajweed>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[1]) for (const ch of m[2]) out.push({ ch, cls: m[1] });
    else for (const ch of m[3]) out.push({ ch, cls: null });
  }
  return out;
}
// Marks the letters of `cls` in the Tanzil text (which stays verbatim: only <span> tags are added around letters).
// The two texts are compared character by character after dropping tatweel and treating the two silent-alef signs alike
// (comparison only); when they do not agree the ayah is not used. A letter is marked when it, or a sign written on it, has `cls`.
const norm = (ch) => (ch === "\u06df" ? "\u0652" : ch);
const cmpChars = (t) => [...t].filter((c) => /\S/.test(c) && c !== "\u0640").map(norm);
export function markTajweed(tanzilText, markup, cls) {
  const q = parseTajweed(markup).filter((c) => /\S/.test(c.ch) && c.ch !== "\u0640");
  const qs = q.map((c) => norm(c.ch));
  const ts = cmpChars(tanzilText);
  if (qs.length !== ts.length || qs.some((c, i) => c !== ts[i])) return null;
  // class of every non-space character of the Tanzil text, in order
  const tChars = [...tanzilText];
  const clsOf = [];
  let k = 0;
  for (const ch of tChars) {
    if (!/\S/.test(ch) || ch === "\u0640") clsOf.push(null);
    else clsOf.push(q[k++].cls);
  }
  // a cluster = a letter and the signs after it
  const clusters = [];
  tChars.forEach((ch, i) => {
    if (isLetter(ch) || clusters.length === 0) clusters.push([]);
    clusters[clusters.length - 1].push(i);
  });
  let hit = false;
  let html = "";
  for (let ci = 0; ci < clusters.length; ci++) {
    const idx = clusters[ci];
    const on = idx.some((i) => clsOf[i] === cls) && idx.some((i) => isLetter(tChars[i]));
    // the colour covers the letter and its signs up to the next space; whatever follows the space stays plain
    const sp = idx.findIndex((i) => !/\S/.test(tChars[i]));
    const head = (sp < 0 ? idx : idx.slice(0, sp)).map((i) => tChars[i]).join("");
    const tail = (sp < 0 ? [] : idx.slice(sp)).map((i) => tChars[i]).join("");
    html += (on ? `<span class="tj">${esc(head)}</span>` : esc(head)) + esc(tail);
    hit ||= on;
  }
  return hit ? html : null;
}

async function tajweedFor(D, dayNo) {
  const [cls, ruleAr] = TAJWEED_RULES[dayNo % TAJWEED_RULES.length];
  const chapters = D.named;
  const start = (dayNo * 5 + 3) % chapters.length;
  for (let t = 0; t < chapters.length; t++) {
    const s = chapters[(start + t) % chapters.length];
    const res = await fetch(`https://api.quran.com/api/v4/quran/verses/uthmani_tajweed?chapter_number=${s}`, { headers: { "User-Agent": "kunuz-posts/1.0" } });
    if (!res.ok) continue;
    const verses = (await res.json()).verses ?? [];
    const cand = D.tajweedPool.filter((p) => p.s === s);
    for (let u = 0; u < cand.length; u++) {
      const x = cand[(u + dayNo) % cand.length];
      const v = verses.find((y) => y.verse_key === `${x.s}:${x.a}`);
      if (!v) continue;
      const html = markTajweed(x.text, v.text_uthmani_tajweed, cls);
      if (html) return { x, cls, ruleAr, html };
    }
  }
  throw new Error(`no ayah with the rule ${cls} found`);
}

const QF = "بيانات القرآن مقدّمة من Quran Foundation";

// returns { card, caption, surahNo, tajweedHtml? }; `tag` is the hashtag line, `reciters` the Arabic names of the enabled reciters,
// `asked` the questions that were posted today (for r1; with none, as in a try-out by hand, all three are answered)
export async function buildQuiz(slot, { repo, dayNo, tag, reciters, asked = [] }) {
  const D = loadData(repo);
  const site = (s) => `https://kunuzalmihrab.com/ar/quran/${s}`;
  const foot = "كنوز المحراب · kunuzalmihrab.com";
  if (slot === "q1") {
    const { x, shown } = completeAyah(D, dayNo);
    return {
      surahNo: x.s,
      card: { title: "أكمل الآية 🧩", hook: "تعرف تكمّلها؟ 🤔", body: `${shown} ……`, foot: "" },
      caption: ["أكمل الآية 🧩", `${shown} ……`, "الإجابة في بوست الإجابات آخر النهار.", foot, tag + " #أكمل_الآية #اختبر_نفسك #سؤال_وجواب"].join("\n\n"),
    };
  }
  if (slot === "q2") {
    const { x, options } = whichSurah(D, dayNo);
    const optText = options.map((s, i) => `${LET[i]}) سورة ${D.name(s)}`).join("\n");
    return {
      surahNo: x.s,
      card: { title: "من أي سورة هذه الآية؟ 🤔", hook: "إنت شايف الإجابة إيه؟", body: x.text, foot: "", tafsir: optText },
      caption: ["من أي سورة هذه الآية؟ 🤔", x.text, optText, "الإجابة في بوست الإجابات آخر النهار.", foot, tag + " #من_أي_سورة #اختبر_نفسك #سؤال_وجواب"].join("\n\n"),
    };
  }
  if (slot === "q3") {
    const t = await tajweedFor(D, dayNo);
    return {
      surahNo: t.x.s,
      card: { title: "تجويد اليوم 🎯", hook: `فين حكم «${t.ruleAr}» في الآية دي؟`, body: t.x.text, foot: "" },
      caption: [`تجويد اليوم 🎯 فين حكم «${t.ruleAr}» في الآية دي؟`, t.x.text, "الإجابة بالتلوين في بوست الإجابات آخر النهار.", QF, foot, tag + " #تجويد #أحكام_التجويد #اختبر_نفسك"].join("\n\n"),
    };
  }
  if (slot === "q4") {
    const { s, options } = numbers(D, dayNo);
    const unit = (v) => (v >= 3 && v <= 10 ? "آيات" : "آية");
    const optText = options.map((v, i) => `${LET[i]}) ${AD(v)} ${unit(v)}`).join("\n");
    return {
      surahNo: s,
      card: { title: `كم عدد آيات سورة ${D.name(s)}؟ 🔢`, hook: "إنت شايف الإجابة إيه؟", body: optText, foot: "", px: 72 },
      caption: [`كم عدد آيات سورة ${D.name(s)}؟ 🔢`, optText, "الإجابة في بوست الإجابات آخر النهار.", foot, tag + " #سور_القرآن #اختبر_نفسك #سؤال_وجواب"].join("\n\n"),
    };
  }
  if (slot === "q5") {
    const three = [0, 1, 2].map((i) => pick(reciters, dayNo * 3 + i));
    const list = three.map((n, i) => `${AD(i + 1)}) ${n}`).join("\n");
    return {
      surahNo: 0,
      card: { title: "أي قارئ تحب تسمعه النهارده؟ 🎧", hook: "إنت بتسمع لمين أكتر؟", body: list, foot: "", px: 62 },
      caption: ["أي قارئ تحب تسمعه النهارده؟ 🎧", list, "تحب تسمع مين النهارده؟ 🤍", foot, tag + " #قراء_القرآن #تلاوات"].join("\n\n"),
    };
  }
  if (slot === "r1") {
    const c = completeAyah(D, dayNo);
    const w = whichSurah(D, dayNo);
    const nu = numbers(D, dayNo);
    const answers = {
      q1: `أكمل الآية: ${c.hidden}\n   (سورة ${D.name(c.x.s)} · الآية ${AD(c.x.a)})`,
      q2: `الآية من سورة ${D.name(w.x.s)} (${LET[w.answerIndex]})`,
      q4: `عدد آيات سورة ${D.name(nu.s)}: ${AD(nu.c)} ${nu.c >= 3 && nu.c <= 10 ? "آيات" : "آية"} (${LET[nu.answerIndex]})`,
    };
    const these = Object.keys(answers).filter((q) => asked.includes(q));
    const lines = (these.length ? these : Object.keys(answers)).map((q, i) => `${AD(i + 1)}) ${answers[q]}`).join("\n");
    return {
      surahNo: c.x.s,
      card: { title: "إجابات أسئلة اليوم ✅", hook: "كام إجابة جاوبت صح؟", body: lines, foot: "", px: 50 },
      caption: ["إجابات أسئلة اليوم ✅", lines, "كام إجابة جاوبت صح؟ 🤍", foot, tag + " #إجابات #اختبر_نفسك"].join("\n\n"),
    };
  }
  if (slot === "r2") {
    const t = await tajweedFor(D, dayNo);
    return {
      surahNo: t.x.s,
      card: { title: `إجابة تجويد اليوم: ${t.ruleAr} ✅`, hook: "الحروف الملوّنة هي موضع الحكم", body: t.x.text, bodyHtml: t.html, foot: `سورة ${D.name(t.x.s)} · الآية ${AD(t.x.a)}` },
      caption: [`إجابة تجويد اليوم ✅ موضع حكم «${t.ruleAr}» ملوّن في الآية:`, t.x.text, `سورة ${D.name(t.x.s)} · الآية ${AD(t.x.a)}`, QF, foot, tag + " #تجويد #أحكام_التجويد"].join("\n\n"),
    };
  }
  throw new Error(`unknown quiz slot ${slot}`);
}

// Meta demotes posts (and, when it happens often, the whole Page) that explicitly ask for comments, votes, shares or tags
// ("engagement bait", https://transparency.meta.com/features/approach-to-ranking/content-distribution-guidelines/engagement-bait/).
// So the captions and cards only ask a question; they never tell people to comment, vote, tag or share.
