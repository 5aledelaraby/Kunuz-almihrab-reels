// Loaded before a post maker (node --import): the two websites it reads and the browser it draws with, without a network.
import Module from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "../..");
const tanzil = readFileSync(path.join(repo, "data/sources/tanzil-quran-uthmani-marks-1.1.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("|"));
const names = JSON.parse(readFileSync(path.join(repo, "data/surah-names.json"), "utf8"));

globalThis.fetch = async (address) => {
  const url = new URL(address);
  const chapter = /^\/api\/v4\/chapters\/(\d+)$/.exec(url.pathname)?.[1];
  let body;
  if (url.hostname === "api.quran.com" && chapter) {
    body = { chapter: { id: Number(chapter), revelation_place: Number(chapter) % 2 ? "makkah" : "madinah", revelation_order: 5, verses_count: 7, name_arabic: names.find((x) => x.number === Number(chapter))?.nameArabic ?? "الفاتحة", name_simple: "Al-Fatihah" } };
  } else if (url.hostname === "api.quran.com" && url.pathname.endsWith("/uthmani_tajweed")) {
    const s = url.searchParams.get("chapter_number");
    // every letter carries the rule of the day, so the first ayah of the chapter is used
    const { TAJWEED_RULES } = await import("../../tools/posts/quiz.mjs");
    const day = Math.floor(Date.parse(process.env.REELS_DATE + "T00:00:00Z") / 86_400_000);
    body = { verses: tanzil.filter((x) => x[0] === s).map(([su, a, t]) => ({ verse_key: `${su}:${a}`, text_uthmani_tajweed: `<tajweed class=${TAJWEED_RULES[day % TAJWEED_RULES.length][0]}>${t.trim()}</tajweed><span class=end>1</span>` })) };
  } else if (url.hostname === "api.alquran.cloud") {
    body = { data: { text: "نص للاختبار فقط.", edition: { identifier: "ar.muyassar" } } };
  } else throw new Error(`the test does not know ${address}`);
  return new Response(JSON.stringify(body), { status: 200 });
};

const page = { goto: async () => {}, evaluate: async () => {}, screenshot: async ({ path: file }) => writeFileSync(file, "picture") };
const playwright = { chromium: { launch: async () => ({ newPage: async () => page, close: async () => {} }) } };
const load = Module._load;
Module._load = function (name, ...rest) {
  return name === "playwright" ? playwright : load.call(this, name, ...rest);
};
