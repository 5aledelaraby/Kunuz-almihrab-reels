// The owner's rule: no source line and no credit text inside a picture or a video, and no Tanzil or Quran.com line in a
// caption. The one credit he approved is Quran Foundation (and the reciter's name) in the caption.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { LANGS } from "../tools/posts/langs.mjs";
import { ayahCard, frame } from "../tools/reels-studio/labels.mjs";

const root = path.resolve(import.meta.dirname, "..");
const run = promisify(execFile);
const dir = mkdtempSync(path.join(tmpdir(), "credits-"));
test.after(() => rmSync(dir, { recursive: true, force: true }));
writeFileSync(path.join(dir, "log.json"), JSON.stringify({ reels: [] }));

async function make(slot, date) {
  const out = path.join(dir, `${date}-${slot}`);
  await run(process.execPath, ["--import", "./tests/helpers/fake-apis.mjs", "tools/posts/publish-post.mjs", slot, out, path.join(dir, "log.json")], { cwd: root, env: { ...process.env, REELS_DATE: date } });
  const text = (f) => readFileSync(path.join(out, f), "utf8");
  // what can be read on the picture: the page without its style and tags
  return { slot, date, caption: text("caption.txt"), picture: text("card.html").replace(/<style>[\s\S]*?<\/style>/, "").replace(/<[^>]+>/g, " ") };
}

const SOURCES = /tanzil|تنزيل|quran\.com|quran foundation|مؤسسة القرآن|بيانات القرآن|everyayah|alquran\.cloud|mixkit|cloudflare/i;

test("no picture names a source, and no caption names Tanzil or Quran.com, in every kind of post and every language", async () => {
  const jobs = ["p1", "p2", "p3", "p4", "p5", "q1", "q2", "q3", "q4", "q5", "r1", "r2"].map((s) => [s, "2027-01-02"]);
  // the language of i1..i3 moves with the day: eight days show all of them
  for (let d = 1; d <= LANGS.length; d++) for (const s of ["i1", "i2"]) jobs.push([s, `2027-01-0${d}`]);
  const posts = [];
  while (jobs.length) posts.push(...(await Promise.all(jobs.splice(0, 7).map(([s, d]) => make(s, d)))));
  for (const p of posts) {
    const at = `${p.slot} of ${p.date}`;
    assert.match(p.picture, /kunuzalmihrab\.com/, at);
    assert.doesNotMatch(p.picture, SOURCES, at);
    assert.doesNotMatch(p.caption, /tanzil|پروژه تنزیل|quran\.com/i, at);
  }
  const facts = posts.filter((p) => ["p2", "i2"].includes(p.slot));
  assert.equal(facts.length, 1 + LANGS.length);
  for (const p of facts) assert.match(p.caption, /Quran Foundation/, "the credit the owner approved stays in the caption");
  assert.equal(new Set(facts.map((p) => p.picture.replace(/\s+/g, " "))).size, facts.length, "every language was really drawn");
});

test("a Reel shows the surah, the ayah, the logo, the site and the designer, and no source", () => {
  for (const lang of ["ar", "en"]) {
    assert.doesNotMatch(frame(lang), SOURCES);
    assert.match(frame(lang), /Designed by KHALED ELARABY/);
  }
  assert.doesNotMatch(ayahCard.toString(), SOURCES);
});
