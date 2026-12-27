// The AI allowance: 10,000 neurons per UTC day. The count must be right in every time zone, over midnight, after a crash
// and for tries that never became a post, and when it is over the Reel goes on with video clips and says why.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import "./helpers/ai-cap.mjs";
import { seeded } from "./helpers/actions-sim.mjs";
import { AI_REELS_PER_DAY, FREE_NEURONS_PER_DAY, NEURONS_PER_PICTURE, PICTURES_PER_REEL, aiBudget, book, settleBooking, usage } from "../tools/shared/budget.mjs";
import { makesReel } from "../tools/shared/ai-quota.mjs";
import { aiImage } from "../tools/reels-studio/ai-image.mjs";
import { stateStore } from "../tools/shared/state.mjs";

const root = path.resolve(import.meta.dirname, "..");
const at = (t) => new Date(t);

test("the ration fits into the free allowance", () => {
  assert.ok(AI_REELS_PER_DAY * PICTURES_PER_REEL * NEURONS_PER_PICTURE <= FREE_NEURONS_PER_DAY);
});

test("three AI Reels a UTC day, one in each eight-hour block", () => {
  const s = { reels: [] };
  const go = (t, id) => book(s, { slot: "e1", id, now: at(t) });
  assert.equal(go("2026-12-25T01:00:00Z", "a").allowed, true);
  assert.match(go("2026-12-25T07:30:00Z", "b").why, /block/);
  assert.equal(go("2026-12-25T08:00:00Z", "c").allowed, true);
  assert.equal(go("2026-12-25T17:00:00Z", "d").allowed, true);
  assert.match(go("2026-12-25T23:00:00Z", "e").why, /3 of 3/);
  assert.equal(go("2026-12-26T00:00:00Z", "f").allowed, true, "the allowance is new at 00:00 UTC");
});

test("a try that failed, a dry run and a killed run count; a Reel that made no picture gives its place back", () => {
  const s = { reels: [] };
  const now = at("2026-12-25T01:00:00Z");
  book(s, { slot: "e1", id: "killed", now }); // never settled
  assert.equal(usage(s, "2026-12-25").pictures, 10);
  assert.equal(aiBudget(s, at("2026-12-25T02:00:00Z")).allowed, false);
  settleBooking(s, { id: "killed", made: 4, now });
  assert.deepEqual([usage(s, "2026-12-25").pictures, usage(s, "2026-12-25").reels.length], [4, 1]);
  const t = { reels: [] };
  book(t, { slot: "e1", id: "x", now });
  settleBooking(t, { id: "x", made: 0, now });
  assert.equal(aiBudget(t, now).allowed, true);
});

test("Cloudflare says the allowance is used up: no AI for the rest of that UTC day, whatever our own count says", () => {
  const s = { reels: [] };
  const now = at("2026-12-25T09:00:00Z");
  book(s, { slot: "e1", id: "x", now });
  settleBooking(s, { id: "x", made: 0, usedUp: true, now });
  assert.match(aiBudget(s, at("2026-12-25T20:00:00Z")).why, /used up/);
  assert.equal(aiBudget(s, at("2026-12-26T00:01:00Z")).allowed, true);
});

test("a Reel booked just before midnight UTC counts on both days", () => {
  const s = { reels: [] };
  book(s, { slot: "pm", id: "late", now: at("2026-12-25T23:55:00Z") });
  assert.equal(usage(s, "2026-12-25").reels.length, 1);
  assert.equal(usage(s, "2026-12-26").reels.length, 1);
  settleBooking(s, { id: "late", made: 7, now: at("2026-12-26T00:06:00Z") });
  assert.deepEqual([usage(s, "2026-12-25").pictures, usage(s, "2026-12-26").pictures], [7, 7]);
});

test("posts from before the ledger still count for their day", () => {
  const s = { reels: [{ key: "2026-12-25:am", at: "2026-12-25T03:10:00Z", status: "published", clips: ["ai:forest"] }] };
  assert.match(aiBudget(s, at("2026-12-25T04:00:00Z")).why, /block/);
  assert.equal(aiBudget(s, at("2026-12-25T09:00:00Z")).allowed, true);
  // a new entry carries `backgrounds` and is in the ledger already: not counted twice
  s.reels[0].backgrounds = { ai: 10, clips: 0 };
  assert.equal(usage(s, "2026-12-25").reels.length, 0);
});

test("two months of random Reels, crashes and restarts never go over the free allowance of any UTC day", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rnd = seeded(seed);
    const s = { reels: [] };
    const real = {}; // pictures really made, on the day Cloudflare saw them
    let t = Date.parse("2026-12-25T00:00:00Z");
    for (let k = 0; k < 800; k++) {
      t += rnd() * 3 * 3_600_000;
      const now = new Date(t), id = `r${k}`;
      if (!book(s, { slot: "e1", id, now }).allowed) continue;
      const made = Math.floor(rnd() * 11);
      const start = t + rnd() * 6 * 60_000;
      for (let i = 0; i < made; i++) { const d = new Date(start + i * 40_000).toISOString().slice(0, 10); real[d] = (real[d] ?? 0) + 1; }
      if (rnd() < 0.7) settleBooking(s, { id, made, now: new Date(start + made * 40_000) }); // else: killed, never settled
    }
    for (const [d, n] of Object.entries(real)) assert.ok(n * NEURONS_PER_PICTURE <= FREE_NEURONS_PER_DAY, `seed ${seed}: ${n} pictures on ${d}`);
    assert.ok(Object.keys(s.ai).length <= 16, "old days are dropped");
  }
});

test("the answer is the same on a machine in Cairo, Hanoi, Los Angeles or UTC", () => {
  const code = `
    import { book, usage } from ${JSON.stringify(path.join(root, "tools/shared/budget.mjs"))};
    const s = { reels: [{ key: "2026-12-25:am", at: "2026-12-25T00:30:00Z", clips: ["ai:x"] }] }, out = [];
    for (let h = 0; h < 72; h++) { const now = new Date(Date.parse("2026-12-24T18:20:00Z") + h * 3600e3); out.push(book(s, { slot: "e1", id: "r" + h, now }).allowed); }
    console.log(JSON.stringify([out, Object.keys(s.ai), usage(s, "2026-12-26").pictures]));`;
  const answers = ["UTC", "Africa/Cairo", "Asia/Ho_Chi_Minh", "America/Los_Angeles", "Pacific/Kiritimati"].map((TZ) => execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, TZ }, encoding: "utf8" }));
  assert.equal(new Set(answers).size, 1);
  assert.ok(answers[0].includes("true"));
});

test("only Reels book pictures", () => {
  for (const s of ["am", "pm", "s2", "d1", "e2", "f1", "g1", "k3", "y1", "z2"]) assert.ok(makesReel(s), s);
  for (const s of ["p1", "i1", "t1", "q4", "r1", "w1", "x1", "x2", "auto", ""]) assert.ok(!makesReel(s), s);
});

/** A stand-in for Cloudflare: `answers` is the list of what it says, one by one. */
async function cloudflare(answers) {
  const seen = { asked: 0 };
  const server = http.createServer((req, res) => {
    req.resume().on("end", () => {
      const a = answers[Math.min(seen.asked++, answers.length - 1)];
      if (a === "drop") return req.socket.destroy();
      res.statusCode = a.status ?? 200;
      res.end(JSON.stringify(a.body));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { seen, base: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
const jpeg = () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), "jpg-")), "a.jpg");
  const made = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=green:s=64x112", "-frames:v", "1", "-y", f]);
  return made.status === 0 ? readFileSync(f).toString("base64") : null; // no ffmpeg on the machine that runs `check`
};

test("a picture that cannot be made says why, and whether it may have cost something", async () => {
  process.env.CF_ACCOUNT_ID = "acc"; process.env.CF_AI_TOKEN = "SECRET-CF";
  const dir = mkdtempSync(path.join(tmpdir(), "ai-"));
  const errors = [];
  const real = console.error;
  console.error = (...a) => errors.push(a.join(" "));
  try {
    const ask = async (answer) => { const cf = await cloudflare([answer]); const r = await aiImage("x", path.join(dir, "a.jpg"), 1, { base: cf.base }); cf.close(); return r; };
    let r = await ask({ status: 429, body: { errors: [{ code: 3036, message: "you have used up your daily free allocation of 10,000 neurons" }] } });
    assert.deepEqual([r.file, r.usedUp, r.spent], [null, true, false]);
    r = await ask({ status: 429, body: { errors: [{ code: 4006, message: "daily free allocation" }] } });
    assert.equal(r.usedUp, true);
    r = await ask({ status: 429, body: { errors: [{ code: 3040, message: "Capacity temporarily exceeded" }] } });
    assert.deepEqual([r.usedUp, r.spent], [false, false]);
    assert.match(r.why, /Capacity/);
    r = await ask("drop");
    assert.equal(r.spent, true, "no answer: it may have cost something");
    const image = jpeg();
    if (image) {
      r = await ask({ body: { result: { image } } });
      assert.ok(r.file.endsWith(".png") && existsSync(r.file) && r.spent);
    }
    delete process.env.CF_AI_TOKEN;
    r = await aiImage("x", path.join(dir, "b.jpg"), 1);
    assert.match(r.why, /no Cloudflare secrets/);
    assert.ok(errors.length >= 5, "every reason is printed");
    assert.ok(!errors.join().includes("SECRET-CF"));
  } finally {
    console.error = real;
    delete process.env.CF_ACCOUNT_ID; delete process.env.CF_AI_TOKEN;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the two workflow steps: book, render, settle, on a real git remote; two runs at once get one place", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "quota-"));
  const remote = path.join(dir, "remote.git"), seed = path.join(dir, "seed");
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...a], { cwd });
  mkdirSync(seed);
  git(dir, "init", "-q", "--bare", remote);
  git(seed, "init", "-q");
  writeFileSync(path.join(seed, "reels-log.json"), '{"reels":[]}');
  git(seed, "add", ".");
  git(seed, "commit", "-qm", "x");
  git(seed, "push", "-q", remote, "HEAD:refs/heads/reels-state");
  const run = (args, env = {}) => new Promise((done) => {
    const c = spawn(process.execPath, ["tools/shared/ai-quota.mjs", ...args], { cwd: root, env: { ...process.env, STATE_REMOTE: remote, STATE_RETRY_MS: "20", HAS_AI: "true", ...env } });
    let out = "";
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => done({ code, out }));
  });
  const json = (o) => JSON.parse(readFileSync(path.join(dir, o, "ai.json"), "utf8"));
  const store = stateStore({ remote });
  try {
    const both = await Promise.all(["a", "b", "c"].map((o) => run(["book", "e1", path.join(dir, o)], { GITHUB_RUN_ID: o })));
    assert.deepEqual(both.map((r) => r.code), [0, 0, 0]);
    const winners = ["a", "b", "c"].filter((o) => json(o).allowed);
    assert.equal(winners.length, 1);
    assert.match(json(["a", "b", "c"].find((o) => o !== winners[0])).why, /block/);
    writeFileSync(path.join(dir, winners[0], "ai-used.json"), JSON.stringify({ spent: 6, usedUp: true }));
    assert.equal((await run(["settle", path.join(dir, winners[0])])).code, 0);
    const today = usage(await store.read(), new Date().toISOString().slice(0, 10));
    assert.equal(today.pictures, 6);
    assert.ok(today.usedUp);
    // the ledger cannot be saved: the Reel is made with clips, the run does not fail
    const r = await run(["book", "e1", path.join(dir, "d")], { STATE_REMOTE: path.join(dir, "nowhere.git") });
    assert.equal(r.code, 0);
    assert.match(json("d").why, /could not be saved/);
    assert.equal((await run(["book", "p1", path.join(dir, "p")])).code, 0);
    assert.ok(!existsSync(path.join(dir, "p", "ai.json")));
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reels.yml books before the render and settles after it, also when it failed", () => {
  const wf = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
  const order = ["ai-quota.mjs book", "tools/reels-studio/publish-reel.mjs", "ai-quota.mjs settle", "tools/publish/publish.mjs"].map((x) => wf.indexOf(x));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(wf.slice(wf.lastIndexOf("- name:", order[2]), order[2]), /if: always\(\)/);
});
