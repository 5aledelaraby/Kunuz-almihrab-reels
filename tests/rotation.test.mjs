// What comes when: every passage gets its turn, nothing comes back within days, and an answer follows its question.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { DUA_PASSAGES, FLOWER_PASSAGES, PROPHETS, QURAN_PASSAGES, RAMADAN_PASSAGES, SELECTED_PASSAGES } from "../tools/shared/content.mjs";
import { PASSAGE_GROUPS, RECENT_DAYS, STORY_PLACES, dailyStep, inTurn, placeOf, recentPassages } from "../tools/shared/rotation.mjs";
import { askedToday, dueSlots, keyOf, planRun } from "../tools/chain/plan.mjs";
import { buildQuiz, loadData } from "../tools/posts/quiz.mjs";

const root = path.resolve(import.meta.dirname, "..");
const workflow = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
const table = (name) => workflow.match(new RegExp(`\\b${name}: "([^"]+)"`))[1];
const scheduled = [...table("TABLE").split(" "), ...table("RAMADAN_TABLE").split(" ")].map((x) => x.split(":")[0]);
const flowers = FLOWER_PASSAGES.map((f) => [f.surah, f.from, f.to]);
const LISTS = [QURAN_PASSAGES, DUA_PASSAGES, SELECTED_PASSAGES, flowers, RAMADAN_PASSAGES];
const DAY = 86_400_000;
const first = Date.parse("2026-12-26T00:00:00Z") / DAY;

test("every slot in the schedule comes past every passage of its list, and no two show the same one on one day", () => {
  PASSAGE_GROUPS.forEach((slots, g) => {
    const L = LISTS[g].length;
    const at = (slot, d) => placeOf(first + d, slots.indexOf(slot), slots.length, L) % L;
    for (const slot of slots.filter((s) => scheduled.includes(s))) {
      assert.equal(new Set(Array.from({ length: L }, (_, d) => at(slot, d))).size, L, `${slot} never reaches some passages`);
    }
    for (let d = 0; d < L; d++) assert.equal(new Set(slots.map((s) => at(s, d))).size, slots.length, `${slots} on day ${d}`);
  });
  assert.equal(dailyStep(7, 70), 9, "with 7 the slots only ever reached 10 of the 70 passages each");
});

test("the Prophet's story of the day changes every day, and every story comes up", () => {
  for (const slot of Object.keys(STORY_PLACES)) {
    const turns = Array.from({ length: PROPHETS.length }, (_, d) => placeOf(first + d, STORY_PLACES[slot], 3, PROPHETS.length) % PROPHETS.length);
    assert.equal(new Set(turns).size, PROPHETS.length, slot);
  }
  // the maker uses these places and no half-day number any more (it posted 9:40 on 23 and again on 24 December)
  assert.doesNotMatch(readFileSync(path.join(root, "tools/posts/publish-post.mjs"), "utf8"), /n \/ SLOTS\.length/);
});

test("half a year of Reels: no passage comes back within a week, also when long ones are stepped over", () => {
  const log = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647);
  for (let d = 0; d < 180; d++) {
    for (const [i, slot] of ["e1", "am", "d1", "e2", "f1", "g1", "pm"].entries()) {
      const g = PASSAGE_GROUPS.findIndex((x) => x.includes(slot));
      const now = new Date((first + d) * DAY + 43_200_000); // publish-reel.mjs counts from noon of the planned day
      const start = placeOf(first + d, PASSAGE_GROUPS[g].indexOf(slot), PASSAGE_GROUPS[g].length, LISTS[g].length);
      const [surah, from, to] = inTurn(LISTS[g], start, recentPassages(log, now)).find(() => rnd() > 0.2); // one in five is too long
      log.push({ surah, from, to, status: "published", at: new Date((first + d) * DAY + (i + 1) * 3 * 3_600_000).toISOString() });
    }
  }
  const last = new Map();
  for (const e of log) {
    const k = `${e.surah}:${e.from}`;
    if (last.has(k)) assert.ok((Date.parse(e.at) - Date.parse(last.get(k))) / DAY >= RECENT_DAYS - 1, `${k} came back after ${((Date.parse(e.at) - Date.parse(last.get(k))) / DAY).toFixed(1)} days`);
    last.set(k, e.at);
  }
});

test("when everything was shown lately, something is still shown", () => {
  assert.deepEqual(inTurn([1, 2, 3], 1, () => true), [2, 3, 1]);
  assert.deepEqual(inTurn([1, 2, 3], 1, (x) => x === 2), [3, 1, 2]);
});

test("the answers come after their questions, and only when a question was asked", () => {
  const D = "2026-12-26", now = new Date(`${D}T22:30:00Z`);
  const t = "q1:4:27 q2:7:28 q4:13:30 r1:19:32";
  const done = (...slots) => slots.map((s) => ({ key: keyOf(D, s), at: `${D}T15:00:00Z`, status: "published" }));
  const due = (entries) => dueSlots({ table: t, entries, now }).due;
  assert.deepEqual(due([]), ["q4"], "q4 can still come, and no question was asked yet");
  assert.deepEqual(due(done("q1")), ["q4"], "q4 first");
  assert.deepEqual(due(done("q1", "q4")), ["r1"]);
  assert.deepEqual(due(done("q4").concat({ key: keyOf(D, "q9"), at: now.toISOString().replace("22:30", "20:00"), status: "published" })), ["r1"], "q1 and q2 are over; the answer to q4 comes");
  const failedOut = [...done("q2"), { key: keyOf(D, "q4"), at: `${D}T16:00:00Z`, status: "failed", attempts: 3 }];
  assert.deepEqual(due(failedOut), ["r1"], "a question that was given up holds nothing back");
  assert.deepEqual(dueSlots({ table: "q4:3:30 r1:4:32", entries: [], now: new Date(`${D}T23:30:00Z`) }).due, [], "no question, no answer");
  assert.deepEqual(askedToday(done("q1", "q4", "am"), now), ["q1", "q4"]);
  assert.equal(planRun({ event: "workflow_dispatch", slot: "r1", mode: "dry", table: t, entries: [], now }).slots, "r1", "by hand it can always be tried");
});

test("r1 answers the questions that were asked; q2 never asks about an ayah that is in two surahs", async () => {
  const quiz = (slot, dayNo, asked) => buildQuiz(slot, { repo: root, dayNo, tag: "#x", reciters: ["أ", "ب", "ج"], asked });
  const some = (await quiz("r1", first, ["q4"])).card.body;
  assert.match(some, /^١\) عدد آيات/);
  assert.doesNotMatch(some, /أكمل الآية|من سورة/);
  assert.equal((await quiz("r1", first, ["q1", "q2", "q4"])).card.body, (await quiz("r1", first, [])).card.body);
  const data = loadData(root);
  const letters = (t) => t.replace(/[^\u0621-\u064a\u0671]/g, "");
  for (const x of data.surahPool) assert.ok(!data.tanzil.some((y) => y.s !== x.s && letters(y.text) === letters(x.text)), `${x.s}:${x.a}`);
  assert.ok(data.surahPool.length > 100);
});
