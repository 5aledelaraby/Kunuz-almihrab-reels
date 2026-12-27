// The one page: what was published today, what failed, why. It must be right, in the same commit as the log, and hold
// nothing that does not belong on a public page.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import "./helpers/ai-cap.mjs";
import { headline, nameOf, reason, statusPage, tidy } from "../tools/status/page.mjs";
import { lastProblem } from "../tools/status/note.mjs";
import { failureText } from "../tools/status/tell.mjs";
import { logProblems, tokenProblems } from "../tools/health/check.mjs";
import { dueSlots, leftToday } from "../tools/chain/plan.mjs";
import { stateStore } from "../tools/shared/state.mjs";

const root = path.resolve(import.meta.dirname, "..");
const workflow = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
const now = new Date("2026-12-25T12:00:00Z");
const D = "2026-12-25";
const spam = { http: 400, code: 368, subcode: 1390008 };
const state = {
  reels: [
    { key: `${D}:am`, at: `${D}T03:10:00Z`, status: "published", videoId: "111", story: "published", backgrounds: { ai: 10, clips: 0 } },
    { key: `post:${D}:p1`, at: `${D}T05:00:00Z`, status: "published", postId: "555_222" },
    { key: `${D}:e2`, at: `${D}T07:00:00Z`, status: "finished", videoId: "333" },
    { key: `${D}:e1`, at: `${D}T09:00:00Z`, status: "failed", stage: "make", error: "render failed: no theme has enough clips", attempts: 2 },
    { key: "2026-12-24:pm", at: "2026-12-24T20:00:00Z", status: "published", videoId: "9" },
  ],
  ai: { [D]: { reels: [{ slot: "am", id: "x", at: `${D}T03:00:00Z`, pictures: 10, made: 10 }] } },
  lastRun: { at: `${D}T11:50:00Z`, date: D, slot: "g1", run: "77", left: ["g1", "pm"] },
};

test("the page answers the three questions: what was published today, what failed, why", () => {
  const page = statusPage(state, now);
  assert.match(page, /نزل 2، وفشل 1، ولسه مش مؤكد 1، وفاضل 2/);
  assert.match(page, /5:10 ص \| ريل قرآن \(الصبح\) · am \| ✅ نزل \| \[افتحه\]\(https:\/\/www\.facebook\.com\/reel\/111\)، 10 صور ذكاء اصطناعي و0 فيديو، ومعاه ستوري/);
  assert.match(page, /\| ⏳ لسه مش مؤكد \|/);
  assert.match(page, /e1 \| ❌ فشل \| ماتعملش من الأساس، ومفيش حاجة راحت لفيسبوك: render failed: no theme has enough clips، عدد المحاولات 2/);
  assert.match(page, /1 من 3 ريلز، 10 صورة/);
  assert.match(page, /## امبارح[\s\S]+pm \| ✅ نزل/);
  assert.match(page, /ريل إنجليزي · g1، ريل قرآن \(بالليل\) · pm/);
  // every table row has the same four cells, so the page does not fall apart on a phone
  for (const row of page.split("\n").filter((l) => /^\| \d/.test(l))) assert.equal(row.split("|").length, 6, row);
});

test("the first line tells paused, limited and working apart", () => {
  const at = (h) => `${D}T${h}:00:00Z`;
  assert.match(headline({ reels: [], watch: { state: "paused", at: at("11") }, lastRun: { at: at("10") } }, now), /موقوف بقرار منك/);
  assert.match(headline({ reels: [], watch: { state: "paused", at: at("09") }, lastRun: { at: at("10") } }, now), /النشر شغال/, "a run after the pause means it is on again");
  const limited = headline({ reels: [{ key: "k", at: at("11"), status: "failed", errorMeta: spam }], lastRun: { at: at("11") } }, now);
  assert.match(limited, /فيسبوك محدّد النشر/);
  assert.match(limited, /7:00 م/); // six hours after 11:00 UTC, in Cairo
  assert.match(headline(state, now), /النشر شغال.*g1/);
  assert.match(headline({ reels: [] }, now), /لسه مابدأش/);
});

test("what still comes today: without what went out since, and nothing while paused or limited", () => {
  const coming = (over) => statusPage({ ...state, ...over }, now).match(/لسه جاي النهارده:\*\* (.*)\./)?.[1];
  assert.equal(coming({}), "ريل إنجليزي · g1، ريل قرآن (بالليل) · pm");
  const g1 = { key: `${D}:g1`, at: `${D}T11:58:00Z`, status: "published", videoId: "7" };
  assert.equal(coming({ reels: [...state.reels, g1] }), "ريل قرآن (بالليل) · pm");
  assert.equal(coming({ reels: [...state.reels, { ...g1, status: "failed", errorMeta: spam }] }), undefined);
  assert.equal(coming({ watch: { state: "paused", at: `${D}T11:59:00Z` } }), undefined);
});

test("reasons are written so that the owner knows whether he has to do something", () => {
  assert.match(reason({ errorMeta: spam }), /كود 368/);
  assert.match(reason({ error: "start failed (HTTP 400, code 368): We limit" }), /كود 368/);
  assert.match(reason({ errorMeta: { code: 190 } }), /مفتاح جديد/);
  assert.match(reason({ errorMeta: { code: 200 } }), /ناقصه صلاحية/);
  assert.match(reason({ errorMeta: { code: 32 } }), /مؤقتًا/);
  assert.match(reason({ error: "the run ended before it asked Facebook to publish" }), /وقفت قبل/);
  assert.equal(reason({}), "السبب مش معروف");
});

test("text from outside cannot break the page or leak a key", () => {
  const evil = "bad | cell\n<img src=x> [click](http://evil.example/?access_token=EAAB" + "x".repeat(60) + ") `code` token EAAG" + "Z".repeat(50);
  const page = statusPage({ reels: [{ key: `${D}:e1`, at: `${D}T09:00:00Z`, status: "failed", error: evil }] }, now);
  assert.ok(!/EAA|evil\.example|<img/.test(page));
  assert.equal(page.split("\n").find((l) => l.includes("e1")).split("|").length, 6);
  assert.ok(tidy("x".repeat(20) + " y".repeat(500)).length <= 160);
  // nothing about the owner: no name, no place he lives in, no chat id
  assert.ok(!/hanoi|هانوي|vietnam|فيتنام|khaled|خالد|@|chat/i.test(statusPage(state, now)));
});

test("every slot the workflow offers has an Arabic name", () => {
  const options = workflow.match(/options: \[auto, ([^\]]+)\]/)[1].split(",").map((s) => s.trim());
  for (const s of options) assert.match(nameOf(s), /^[\u0600-\u06ff]/, s);
  assert.ok(options.every((s) => !nameOf(s).startsWith("بوست ·")), "a slot without a kind of its own");
});

test("an empty or odd log still gives a page", () => {
  for (const s of [{ reels: [] }, { reels: [{ key: "x" }, { key: `${D}:zz`, at: "nonsense", status: "odd" }, { key: `${D}:e1`, at: `${D}T01:00:00Z`, status: "dry-run" }].slice(0, 1) }]) assert.match(statusPage(s, now), /حالة النشر/);
});

function remoteWith(reels) {
  const dir = mkdtempSync(path.join(tmpdir(), "status-"));
  const remote = path.join(dir, "remote.git"), seed = path.join(dir, "seed");
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" });
  mkdirSync(seed);
  git(dir, "init", "-q", "--bare", remote);
  git(seed, "init", "-q");
  writeFileSync(path.join(seed, "reels-log.json"), JSON.stringify({ reels }));
  git(seed, "add", ".");
  git(seed, "commit", "-qm", "x");
  git(seed, "push", "-q", remote, "HEAD:refs/heads/reels-state");
  return { dir, remote, page: () => git(remote, "show", "reels-state:README.md"), log: () => JSON.parse(git(remote, "show", "reels-state:reels-log.json")), end: () => rmSync(dir, { recursive: true, force: true }) };
}

test("the page is saved in the same commit as the log, and an entry nobody can draw does not stop the log", async (t) => {
  const today = new Date().toISOString();
  const r = remoteWith([]);
  const store = stateStore({ remote: r.remote });
  await store.update((s) => { s.reels.push({ key: `${today.slice(0, 10)}:am`, at: today, status: "published", videoId: "42" }); });
  assert.match(r.page(), /facebook\.com\/reel\/42/);
  await store.update((s) => { s.reels.push({ key: `${today.slice(0, 10)}:e1`, at: "not a time", status: "published" }); });
  assert.match(r.page(), /\| ؟ \| ريل آيات مختارة · e1 \| ✅ نزل/, "a time nobody can read costs one cell, not the page");
  const said = t.mock.method(console, "log", () => {});
  await store.update((s) => { s.reels.push(null); });
  assert.match(said.mock.calls[0].arguments[0], /the status page could not be written/);
  assert.equal(r.log().reels.length, 3, "the log is what matters");
  store.close();
  r.end();
});

test("the notes: what a run decided, and a post that could not be made", () => {
  const r = remoteWith([]);
  const day = new Date().toISOString().slice(0, 10);
  const note = (args, env) => spawnSync(process.execPath, ["tools/status/note.mjs", ...args], { cwd: root, encoding: "utf8", env: { ...process.env, STATE_REMOTE: r.remote, STATE_RETRY_MS: "20", GITHUB_RUN_ID: "5", PLAN_DATE: day, ...env } });
  assert.equal(note(["plan"], { SLOT: "e1", WHY: "due: e1", LEFT: "e1 pm" }).status, 0);
  assert.deepEqual([r.log().lastRun.slot, r.log().lastRun.left], ["e1", ["e1", "pm"]]);
  const file = path.join(r.dir, "make.log");
  writeFileSync(file, `[reels ${day}:e1] plan: 112:1-4\n[reels ${day}:e1] gate FAIL: loudness -17.5..-14.5 LUFS\nno passage passed the quality gate\n`);
  for (let i = 0; i < 2; i++) assert.equal(note(["not-made", file], { SLOT: "e1" }).status, 0);
  const [e] = r.log().reels;
  assert.deepEqual([e.key, e.status, e.stage, e.attempts], [`${day}:e1`, "failed", "make", 2]);
  assert.match(e.error, /gate FAIL: loudness/);
  assert.match(r.page(), /ماتعملش من الأساس/);
  r.end();
});

test("the reason is found in a program's output", () => {
  assert.match(lastProblem("ok\nError: chapters API HTTP 500\n    at file.mjs:3\n"), /chapters API HTTP 500/);
  assert.equal(lastProblem(""), "");
  assert.match(lastProblem("(node:1) DeprecationWarning: failed thing\nall fine"), /all fine/);
});

test("a post that was never made does not hold the others back for 90 minutes, but it is not tried for ever", () => {
  const failed = (over) => [{ key: `${D}:e1`, at: `${D}T11:55:00Z`, status: "failed", stage: "make", error: "x", attempts: 1, ...over }];
  const due = (entries) => dueSlots({ table: "e1:2:8 am:3:0", entries, now }).due;
  assert.deepEqual(due(failed()), ["e1", "am"]);
  assert.deepEqual(due(failed({ attempts: 3 })), ["am"]);
  assert.deepEqual(due(failed({ stage: undefined })), [], "Facebook was asked five minutes ago");
  assert.deepEqual(leftToday({ table: "e1:2:8 am:3:0 pm:18:4", entries: failed({ attempts: 3 }), now }), ["am", "pm"]);
});

test("the Telegram message says which post, why, and what happens next", () => {
  const entry = { key: `${D}:e1`, status: "failed", errorMeta: spam };
  const t = failureText({ slot: "e1", entry, limited: { until: "x" }, run: "77" });
  assert.match(t, /«ريل آيات مختارة · e1» مانزلش/);
  assert.match(t, /كود 368/);
  assert.match(t, /هتستنى لوحدها/);
  assert.match(t, /tree\/reels-state/);
  assert.match(failureText({ run: "1" }), /قبل ما تختار بوست/);
});

test("health: a pause or a Facebook limit is not an outage, a silent day is", () => {
  const old = [{ key: "k", at: "2026-12-23T20:00:00Z", status: "published" }];
  assert.equal(logProblems({ reels: old }, now).length, 1);
  assert.equal(logProblems({ reels: old, watch: { pausedAt: "2026-12-25T06:00:00Z" } }, now).length, 0, "it was paused until this morning");
  assert.equal(logProblems({ reels: [...old, { key: "x", at: `${D}T10:00:00Z`, status: "failed", errorMeta: spam }] }, now).length, 0);
  const many = Array.from({ length: 5 }, (_, i) => ({ key: `k${i}`, at: `${D}T0${i}:00:00Z`, status: i ? "failed" : "published", error: "code 190" }));
  assert.match(logProblems({ reels: many }, now)[0].ar, /4 من 5/);
});

test("health: the token check", async () => {
  let answers;
  const server = http.createServer((req, res) => { const [code, body] = answers[req.url.includes("accounts") ? 0 : 1]; res.statusCode = code; res.end(JSON.stringify(body)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  answers = [[200, { data: [{ name: "كنوز المحراب" }] }], [200, {}]];
  assert.deepEqual(await tokenProblems("T", base), []);
  answers = [[400, { error: { code: 190, message: "expired T" } }], [400, {}]];
  assert.match((await tokenProblems("TOKEN-T", base))[0].ar, /مفتاح جديد/);
  answers = [[400, { error: { code: 100 } }], [200, { id: "5" }]];
  assert.deepEqual(await tokenProblems("T", base), [], "a Page token has no accounts, and that is fine");
  assert.equal((await tokenProblems("", base)).length, 1);
  server.close();
});

test("reels.yml: the notes can fail without stopping a post, and the message comes last", () => {
  const steps = workflow.slice(workflow.indexOf("\n  reel:"), workflow.indexOf("\n  next:")).split(/\n {6}- /);
  for (const s of steps.filter((x) => x.includes("tools/status/note.mjs"))) assert.match(s, /continue-on-error: true/);
  assert.match(steps.at(-1), /tools\/status\/tell\.mjs/);
  assert.match(steps.at(-1), /if: failure\(\)/);
});
