// A rerun must never publish twice. These tests run the real commands (tools/publish/publish.mjs, settle.mjs and
// tools/posts/publish-post.mjs) as separate programs, against a stand-in for Facebook and a real git repository for the
// log, and then count what a visitor of the Page would see. Some of the programs are killed on the way.
import { after, describe, it as test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeFacebook } from "./helpers/fake-facebook.mjs";
import { stateStore } from "../tools/shared/state.mjs";
import { cooldown } from "../tools/chain/limits.mjs";
import { dueSlots } from "../tools/chain/plan.mjs";

const root = path.resolve(import.meta.dirname, "..");
const top = mkdtempSync(path.join(tmpdir(), "publish-once-"));
const open = new Set();
after(() => { for (const w of open) w.fb.close(); rmSync(top, { recursive: true, force: true }); });
const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const DAY = new Date().toISOString().slice(0, 10);
const TOKEN = "SECRET-PAGE-TOKEN";

let count = 0;
/** A world of its own: a Page, a log on a git remote, and the commands that work on them. */
async function world({ reels = [] } = {}) {
  const dir = path.join(top, `w${count++}`);
  const remote = path.join(dir, "remote.git"), seed = path.join(dir, "seed");
  mkdirSync(seed, { recursive: true });
  git(dir, "init", "-q", "--bare", remote);
  git(seed, "init", "-q");
  writeFileSync(path.join(seed, "reels-log.json"), JSON.stringify({ reels }));
  git(seed, "add", ".");
  git(seed, "commit", "-qm", "log");
  git(seed, "push", "-q", remote, "HEAD:refs/heads/reels-state");
  const fb = await fakeFacebook();
  const env = { ...process.env, GRAPH_API: fb.base, STATE_REMOTE: remote, FB_PAGE_TOKEN: TOKEN, REELS_MODE: "publish", PUBLISH_POLL_MS: "20", STATE_RETRY_MS: "20", REELS_PAGE_ID: "" };
  const w = {
    fb, dir, remote, child: null, output: "",
    store: stateStore({ remote }),
    entry: async (key) => (await w.store.read()).reels.find((e) => e.key === key),
    /** Prepares what the "make" step leaves behind. */
    make(slot, kind, over = {}) {
      const out = path.join(dir, `out-${slot}`);
      mkdirSync(out, { recursive: true });
      const key = kind === "reel" ? `${DAY}:${slot}` : `post:${DAY}:${slot}`;
      const file = { reel: "final.mp4", photo: "post.png" }[kind];
      if (file) writeFileSync(path.join(out, file), "not really a film");
      writeFileSync(path.join(out, "post.json"), JSON.stringify({ key, kind, file, caption: `سورة الإخلاص · ${slot}\n\nkunuzalmihrab.com #${slot}`, ai: false, story: false, seconds: 30, entry: { surah: 112 }, ...over }));
      return { out, key };
    },
    run(args, extra = {}) {
      return new Promise((done) => {
        const child = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra } });
        w.child = child;
        let output = "";
        child.stdout.on("data", (d) => (output += d));
        child.stderr.on("data", (d) => (output += d));
        child.on("close", (code, signal) => { w.output += output; done({ code: signal ?? code, output }); });
      });
    },
    publish: (out, extra) => w.run(["tools/publish/publish.mjs", out], extra),
    settle: () => w.run(["tools/publish/settle.mjs", path.join(dir, "log.json")]),
    /** As if the time had passed: makes everything in the log older. */
    async age(minutes) {
      const back = (t) => new Date(Date.parse(t) - minutes * 60_000).toISOString();
      await w.store.update((s) => { for (const e of s.reels) { e.at = back(e.at); if (e.claimedAt) e.claimedAt = back(e.claimedAt); } });
      for (const p of fb.posts) p.created_time = back(p.created_time);
    },
    kill: () => { w.child.kill("SIGKILL"); },
    end() { open.delete(w); fb.close(); w.store.close(); assert.ok(!w.output.includes(TOKEN), "the Page's token was printed"); },
  };
  open.add(w);
  return w;
}
const kinds = [["reel", "e1", "finish"], ["photo", "p1", "photo"], ["text", "w1", "feed"]];

describe("published at most once", { concurrency: 6 }, () => {
for (const [kind, slot, step] of kinds) {
  test(`${kind}: published once, and running the same job again posts nothing`, async () => {
    const w = await world();
    const { out, key } = w.make(slot, kind);
    assert.equal((await w.publish(out)).code, 0);
    assert.equal((await w.entry(key)).status, "published");
    for (let i = 0; i < 3; i++) assert.equal((await w.publish(out)).code, 0);
    assert.equal(w.fb.posts.length, 1);
    w.end();
  });

  test(`${kind}: killed after it was public and before it was written down, then run again`, async () => {
    const w = await world();
    const { out, key } = w.make(slot, kind);
    // Facebook takes the request; the program is dead before the answer arrives
    w.fb.on[step] = () => { setTimeout(w.kill, 0); return "drop"; };
    assert.equal((await w.publish(out)).code, "SIGKILL");
    assert.equal(w.fb.posts.length, 1);
    assert.equal((await w.entry(key)).status, "publishing", "it was written down before the request went out");
    w.fb.on = {};
    // at once: the slot is still held, and the plan does not offer it either
    await w.publish(out);
    assert.equal(w.fb.posts.length, 1);
    // an hour later: the next run asks Facebook, and learns that it is there
    await w.age(60);
    assert.equal((await w.settle()).code, 0);
    assert.equal((await w.entry(key)).status, "published");
    await w.publish(out);
    assert.equal(w.fb.posts.length, 1);
    w.end();
  });

  test(`${kind}: killed just before Facebook took it, then run again: posted once, not lost`, async () => {
    const w = await world();
    const { out, key } = w.make(slot, kind);
    w.fb.on[step] = () => { setTimeout(w.kill, 0); return "die"; };
    assert.equal((await w.publish(out)).code, "SIGKILL");
    assert.equal(w.fb.posts.length, 0);
    w.fb.on = {};
    await w.age(60);
    await w.settle();
    assert.equal((await w.entry(key)).status, "failed", "certainly not public, so it may be tried again");
    assert.equal((await w.publish(out)).code, 0);
    assert.equal(w.fb.posts.length, 1);
    w.end();
  });

  test(`${kind}: the answer is lost but the program lives: it looks at the Page instead of posting again`, async () => {
    const w = await world();
    const { out, key } = w.make(slot, kind);
    let first = true;
    w.fb.on[step] = () => { if (first) { first = false; return "drop"; } };
    assert.equal((await w.publish(out)).code, 0);
    assert.equal(w.fb.posts.length, 1);
    assert.equal((await w.entry(key)).status, "published");
    w.end();
  });

  test(`${kind}: two runs at the same moment, one post`, async () => {
    for (let round = 0; round < 4; round++) {
      const w = await world();
      const { out } = w.make(slot, kind);
      const results = await Promise.all([w.publish(out), w.publish(out), w.publish(out)]);
      assert.deepEqual(results.map((r) => r.code), [0, 0, 0]);
      assert.equal(w.fb.posts.length, 1, `round ${round}`);
      w.end();
    }
  });
}

test("reel: Facebook never confirms within the run; the slot stays taken and is confirmed later", async () => {
  // until 24 December 2026 such a Reel was left as "finished", which the plan did not count, and it was posted again
  const w = await world();
  const { out, key } = w.make("am", "reel");
  w.fb.slow = true;
  const r = await w.publish(out);
  assert.equal(r.code, 0);
  assert.equal((await w.entry(key)).status, "finished");
  await w.age(120);
  const hours = new Date().getUTCHours() - 3; // a slot that is due at this hour, whenever the test runs
  const plan = (entries) => dueSlots({ table: `am:${hours}:0`, entries, now: new Date() }).due;
  assert.deepEqual(plan([]), ["am"]);
  assert.deepEqual(plan((await w.store.read()).reels), [], "the plan must not offer the slot again");
  await w.settle(); // still working: nobody can tell, so nothing changes
  assert.equal((await w.entry(key)).status, "finished");
  await w.publish(out);
  assert.equal(w.fb.posts.length, 1);
  w.fb.slow = false;
  await w.settle();
  assert.equal((await w.entry(key)).status, "published");
  w.end();
});

test("reel: a repeated finish that is refused because the first one worked is not taken for a failure", async () => {
  const w = await world();
  const { out, key } = w.make("e2", "reel");
  let n = 0;
  w.fb.on.finish = () => (++n === 1 ? "drop" : { code: 100, message: "video already published" });
  assert.equal((await w.publish(out)).code, 0);
  assert.equal((await w.entry(key)).status, "published");
  assert.equal(w.fb.posts.length, 1);
  w.end();
});

test("reel: the AI label is refused, the same video goes out without it, once", async () => {
  const w = await world();
  const { out, key } = w.make("d1", "reel", { ai: true });
  w.fb.on.finish = ({ form }) => (form.has("is_ai_generated") ? { code: 100, message: "unknown field" } : undefined);
  assert.equal((await w.publish(out)).code, 0);
  assert.equal(w.fb.posts.length, 1);
  assert.match((await w.entry(key)).aiLabel, /^refused:true/);
  w.end();
});

test("no log, no post: when the log cannot be read or saved, nothing goes out", async () => {
  const w = await world();
  const { out } = w.make("e1", "reel");
  writeFileSync(path.join(w.remote, "hooks", "update"), "#!/bin/sh\nexit 1\n", { mode: 0o755 }); // the remote takes no push
  assert.notEqual((await w.publish(out)).code, 0);
  assert.notEqual((await w.publish(out, { STATE_REMOTE: path.join(w.dir, "nowhere.git") })).code, 0);
  assert.equal(w.fb.posts.length, 0);
  assert.notEqual((await w.run(["tools/publish/settle.mjs", path.join(w.dir, "x.json")], { STATE_REMOTE: path.join(w.dir, "nowhere.git") })).code, 0, "a run without a log must stop, not go on with an empty one");
  w.end();
});

test("the log lost the post completely: the Page itself still prevents a second one", async () => {
  const w = await world();
  const { out, key } = w.make("p1", "photo");
  await w.publish(out);
  await w.store.update((s) => { s.reels = []; });
  await w.publish(out);
  assert.equal(w.fb.posts.length, 1);
  assert.equal((await w.entry(key)).status, "published");
  w.end();
});

test("when the Page cannot be read, a half-done post is not repeated", async () => {
  const w = await world();
  const { out, key } = w.make("w1", "text");
  w.fb.on.feed = () => { setTimeout(w.kill, 0); return "drop"; };
  await w.publish(out);
  w.fb.on = { posts: () => ({ code: 200, message: "no permission" }) };
  await w.age(60);
  await w.settle();
  await w.publish(out);
  assert.equal(w.fb.posts.length, 1);
  assert.equal((await w.entry(key)).status, "publishing");
  w.end();
});

test("code 368: one single request, the reason is kept, and the chain goes quiet", async () => {
  const w = await world();
  const { out, key } = w.make("e1", "reel");
  w.fb.on.start = () => ({ code: 368, error_subcode: 1390008, message: "We limit how often you can post" });
  assert.equal((await w.publish(out)).code, 1);
  assert.equal(w.fb.calls.filter((c) => c === "start").length, 1, "asking again makes the block longer");
  const e = await w.entry(key);
  assert.deepEqual([e.status, e.errorMeta.code, e.errorMeta.subcode, e.attempts], ["failed", 368, 1390008, 1]);
  assert.equal(cooldown([e], new Date()).kind, "spam");
  w.end();
});

test("a Story that was refused with code 368 also makes the chain go quiet; the Reel stays published", async () => {
  const w = await world();
  const { out, key } = w.make("pm", "reel", { story: true });
  w.fb.on.storyStart = () => ({ code: 368, message: "limit" });
  assert.equal((await w.publish(out)).code, 0);
  const e = await w.entry(key);
  assert.equal(e.status, "published");
  assert.match(e.story, /^failed/);
  assert.equal(cooldown([e], new Date()).kind, "spam");
  w.end();
});

test("a Reel with a Story: killed inside the Story, the Reel is not posted again", async () => {
  const w = await world();
  const { out, key } = w.make("g1", "reel", { story: true });
  w.fb.on.storyFinish = () => { setTimeout(w.kill, 0); return "drop"; };
  await w.publish(out);
  w.fb.on = {};
  await w.age(60);
  await w.settle();
  await w.publish(out);
  assert.equal(w.fb.posts.length, 1);
  assert.equal(w.fb.stories, 1);
  assert.equal((await w.entry(key)).status, "published");
  w.end();
});

test("a refused post is a failure, is counted, and can be tried again", async () => {
  const w = await world();
  const { out, key } = w.make("p1", "photo");
  w.fb.on.photo = () => ({ code: 100, message: "bad image" });
  assert.equal((await w.publish(out)).code, 1);
  assert.equal((await w.publish(out)).code, 1);
  assert.equal((await w.entry(key)).attempts, 2);
  w.fb.on = {};
  assert.equal((await w.publish(out)).code, 0);
  assert.equal(w.fb.posts.length, 1);
  w.end();
});

test("ten runs change the log at the same moment and nobody's entry is lost", async () => {
  const w = await world({ reels: [{ key: "old", at: new Date().toISOString(), status: "published" }] });
  const stores = Array.from({ length: 10 }, () => stateStore({ remote: w.remote }));
  await Promise.all(stores.map((s, i) => s.update((state) => { state.reels.push({ key: `k${i}`, at: new Date().toISOString(), status: "published" }); })));
  stores.forEach((s) => s.close());
  assert.equal((await w.store.read()).reels.length, 11);
  assert.equal(git(w.remote, "rev-list", "--count", "reels-state").trim(), "1", "the branch keeps one commit");
  w.end();
});

test("a dry run cannot post: the publish command refuses without REELS_MODE=publish", async () => {
  const w = await world();
  const { out } = w.make("e1", "reel");
  for (const mode of ["dry", "pause", ""]) assert.equal((await w.publish(out, { REELS_MODE: mode })).code, 1);
  assert.equal(w.fb.calls.length, 0);
  w.end();
});

test("the real text post, from the plan's slot to the Page, twice: one post", async () => {
  const w = await world();
  const out = path.join(w.dir, "out-real");
  for (let i = 0; i < 2; i++) {
    assert.equal((await w.settle()).code, 0);
    const made = await w.run(["tools/posts/publish-post.mjs", "w1", out, path.join(w.dir, "log.json")], { FB_PAGE_TOKEN: "", REELS_DATE: DAY });
    assert.equal(made.code, 0, made.output);
    assert.equal((await w.publish(out)).code, 0);
  }
  assert.equal(w.fb.posts.length, 1);
  assert.equal(w.fb.posts[0].message, readFileSync(path.join(out, "caption.txt"), "utf8"));
  w.end();
});

test("reels.yml: only the publish step holds the Page's token, and only in publish mode", () => {
  const wf = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
  const steps = wf.split(/\n {6}- /).slice(1);
  const withToken = steps.filter((s) => s.includes("secrets.FB_PAGE_TOKEN")).map((s) => s.match(/name: (.+)/)[1]);
  assert.deepEqual(withToken, ["Read the posting log, and settle what an earlier run left half done", "Publish it"]);
  assert.match(steps.find((s) => s.startsWith("name: Publish it")), /outputs\.mode == 'publish'/);
  assert.ok(!/push[^\n]*--force\b(?!-)/.test(wf), "the log must never be overwritten blindly");
});
});
