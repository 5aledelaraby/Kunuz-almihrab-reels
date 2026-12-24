// The posting chain: it must survive anything started beside it, tell a pause and a Facebook limit from a real stop,
// and start again by itself after a real stop.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ActionsSim, seeded } from "./helpers/actions-sim.mjs";
import { isDryRun, isActive, githubApi } from "../tools/chain/github.mjs";
import { handoff, waitFor } from "../tools/chain/handoff.mjs";
import { diagnose, watch, worthTelling } from "../tools/chain/watchdog.mjs";
import { cooldown, limitKind } from "../tools/chain/limits.mjs";
import { dueSlots, planRun, hijriMonth } from "../tools/chain/plan.mjs";

const root = path.resolve(import.meta.dirname, "..");
const workflow = readFileSync(path.join(root, ".github/workflows/reels.yml"), "utf8");
const TABLE = workflow.match(/ TABLE: "([^"]+)"/)[1];
const MIN = 60_000, HOUR = 60 * MIN;
const quiet = () => {};

// ---- the chain itself, played on the model ----

/** Wires the real hand-off and the real watchdog to the model. `faults` decides what breaks. */
function chainWorld({ rnd, faults = {}, entries = [], watchdogOnEnd = true }) {
  const sim = new ActionsSim({ queue: "max" });
  const api = {
    chainRuns: async () => { if (faults.list?.()) throw new Error("GitHub answered 502"); return sim.runs.filter((r) => !isDryRun(r)).slice(0, 40).map((r) => ({ ...r })); },
    workflowState: async () => "active",
    enable: async () => {},
    log: async () => entries,
    start: async (by) => { if (faults.start?.()) throw new Error("GitHub answered 500"); sim.create({ title: `chain · auto · ${by}` }); },
    cancel: async () => {},
  };
  sim.body = async (run) => {
    await sim.sleep(rnd() < 0.7 ? 15_000 : rnd() * 25 * MIN); // most runs find nothing due and end at once
    const result = faults.reel?.() ? "failure" : "success";
    if (isDryRun(run)) return result;
    if (faults.killed?.(run)) return "failure"; // the hand-off job lost its machine
    const waitMs = waitFor({ result, limited: cooldown(entries, new Date(sim.now())), now: new Date(sim.now()), random: rnd() });
    await handoff({ api, selfId: run.id, waitMs, now: sim.now, sleep: sim.sleep, log: quiet });
    return result;
  };
  const look = () => watch({ api, mode: "publish", now: () => new Date(sim.now()), sleep: sim.sleep, log: quiet }).catch(() => {});
  sim.onCompleted = (run) => { if (watchdogOnEnd && !isDryRun(run)) look(); };
  const alive = () => sim.runs.some((r) => !isDryRun(r) && isActive(r));
  return { sim, api, look, alive };
}

test("runs started by hand at any moment never strand the chain", async () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = seeded(seed);
    // no watchdog here on purpose: the hand-off alone has to be enough
    const { sim, alive } = chainWorld({ rnd, watchdogOnEnd: false });
    sim.create({ title: "chain · auto · schedule" });
    for (let k = 0; k < 14; k++) {
      sim.sleep(rnd() * 24 * HOUR).then(() => {
        const what = rnd();
        if (what < 0.4) sim.create({ title: "dry · e1 · workflow_dispatch", group: `reels-dry-${k}` });
        else if (what < 0.8) sim.create({ title: "chain · e1 · workflow_dispatch" });
        else sim.create({ title: "chain · auto · schedule", event: "schedule" });
      });
    }
    let dead = 0;
    await sim.play(sim.now() + 26 * HOUR, () => { if (!alive()) dead++; });
    assert.equal(dead, 0, `seed ${seed}: the chain was dead for ${dead} minutes`);
    assert.equal(sim.runs.filter((r) => r.conclusion === "cancelled").length, 0, `seed ${seed}: a run was thrown out of the queue`);
    assert.ok(sim.runs.filter((r) => !isDryRun(r) && isActive(r)).length <= 2, `seed ${seed}: there is more than one chain`);
  }
});

test("23 December 2026, 09:54 UTC: a dry run waiting behind the chain no longer ends it", async () => {
  // How reels.yml worked until 24 December: dry runs stood in the same queue, and the last step of a run started the
  // next one only when nothing else was waiting; a dry run never started one.
  const old = new ActionsSim({ queue: "single" });
  old.body = async (run) => {
    await old.sleep(20_000);
    if (!/auto/.test(run.display_title) || isDryRun(run)) return "success";
    await old.sleep(10 * MIN);
    if (old.runs.some((r) => r !== run && isActive(r))) return "success";
    old.create({ title: "chain · auto · chain" });
    return "success";
  };
  old.create({ title: "chain · auto · chain" });
  old.sleep(8 * MIN).then(() => old.create({ title: "dry · e1 · workflow_dispatch" }));
  await old.play(old.now() + HOUR);
  assert.equal(old.runs.some(isActive), false, "the old rules are expected to stop here; the model does not show it");

  const { sim, alive } = chainWorld({ rnd: () => 0.5, watchdogOnEnd: false });
  sim.create({ title: "chain · auto · chain" });
  sim.sleep(8 * MIN).then(() => sim.create({ title: "dry · e1 · workflow_dispatch", group: "reels-dry-7" }));
  await sim.play(sim.now() + HOUR);
  assert.equal(alive(), true);
});

test("a run by hand starts within a minute, it does not wait for the whole pause", async () => {
  const { sim } = chainWorld({ rnd: () => 0.5 });
  sim.create({ title: "chain · auto · chain" }); // ends its work after 15 s, then pauses for 11 minutes
  let mine;
  sim.sleep(2 * MIN).then(() => (mine = sim.create({ title: "chain · e1 · workflow_dispatch" })));
  await sim.play(sim.now() + 10 * MIN);
  assert.ok(Date.parse(mine.run_started_at) - Date.parse(mine.created_at) <= MIN);
});

test("with GitHub failing at random and hand-offs killed, the watchdog brings the chain back", async () => {
  const incidents = [];
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = seeded(1000 + seed);
    const { sim, alive, look } = chainWorld({
      rnd,
      faults: { list: () => rnd() < 0.2, start: () => rnd() < 0.3, reel: () => rnd() < 0.2, killed: () => rnd() < 0.15 },
    });
    sim.create({ title: "chain · auto · schedule" });
    for (let h = 1; h < 48; h += 5) sim.sleep(h * HOUR).then(look); // GitHub's clock, as rare as it really is here
    let down = 0;
    await sim.play(sim.now() + 48 * HOUR, () => { if (!alive()) down++; else if (down) { incidents.push(down); down = 0; } });
    if (down) incidents.push(down);
  }
  // one call in three or five fails, so now and then even the watchdog gives up; then the clock is the way back
  assert.ok(incidents.length > 300, `only ${incidents.length} stops were played`);
  assert.ok(Math.max(...incidents) <= 5 * 60 + 30, `a stop lasted ${Math.max(...incidents)} minutes`);
  const quick = incidents.filter((m) => m <= 30).length / incidents.length;
  assert.ok(quick > 0.98, `only ${(quick * 100).toFixed(1)}% of ${incidents.length} stops ended within half an hour`);
});

test("when GitHub does not even report the end of a run, its rare clock is enough", async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rnd = seeded(2000 + seed);
    const { sim, alive, look } = chainWorld({ rnd, faults: { killed: () => rnd() < 0.05 }, watchdogOnEnd: false });
    sim.create({ title: "chain · auto · schedule" });
    for (let h = 1; h < 96; h += 5) sim.sleep(h * HOUR).then(look); // every five hours, as rare as it really is here
    let down = 0, longest = 0;
    await sim.play(sim.now() + 96 * HOUR, () => { down = alive() ? 0 : down + 1; longest = Math.max(longest, down); });
    assert.ok(longest <= 5 * 60 + 10, `seed ${seed}: down for ${longest} minutes`);
  }
});

test("a chain whose runs die at once is started again at the chain's own pace, not in a loop", async () => {
  const world = chainWorld({ rnd: () => 0.1, faults: { killed: () => true } });
  world.sim.create({ title: "chain · auto · schedule" });
  await world.sim.play(world.sim.now() + 2 * HOUR);
  const started = world.sim.runs.filter((r) => /watchdog/.test(r.display_title));
  assert.ok(started.length >= 5 && started.length <= 15, `${started.length} starts in two hours`);
  // and the owner hears about it once, not fifteen times
  assert.equal(worthTelling([], new Date()), true);
  assert.equal(worthTelling(started, new Date(world.sim.now())), false);
});

// ---- what the watchdog sees ----

const now = new Date("2026-12-25T12:00:00Z");
const run = (over = {}) => ({ id: 1, display_title: "chain · auto · chain", status: "completed", conclusion: "success", created_at: "2026-12-25T11:00:00Z", updated_at: "2026-12-25T11:20:00Z", ...over });
const blocked = (at, over = {}) => ({ key: "2026-12-25:e1", at, status: "failed", errorMeta: { http: 400, code: 368, subcode: 1390008 }, attempts: 1, ...over });

test("paused on purpose is never treated as a stall", () => {
  for (const mode of ["pause", "", undefined, "Publish"]) {
    assert.equal(diagnose({ mode, workflowState: "active", runs: [run()], entries: [], now }).state, "paused");
  }
  assert.equal(diagnose({ mode: "publish", workflowState: "disabled_manually", runs: [run()], entries: [], now }).state, "paused");
});

test("a real stall, a live chain and a stuck run are told apart", () => {
  const base = { mode: "publish", workflowState: "active", entries: [], now };
  assert.equal(diagnose({ ...base, runs: [run()] }).state, "stalled");
  assert.equal(diagnose({ ...base, runs: [] }).state, "stalled");
  assert.equal(diagnose({ ...base, runs: [run({ status: "in_progress", run_started_at: "2026-12-25T11:30:00Z" }), run()] }).state, "running");
  assert.equal(diagnose({ ...base, runs: [run({ status: "queued", created_at: "2026-12-25T11:59:00Z" })] }).state, "running");
  // three hours is the longest honest run; one that "runs" since yesterday is dead and gets cancelled
  const hung = diagnose({ ...base, runs: [run({ id: 9, status: "in_progress", run_started_at: "2026-12-25T06:00:00Z" })] });
  assert.deepEqual([hung.state, hung.stuck], ["stalled", [9]]);
  // waiting for two hours behind a run that is working is normal, waiting behind nothing is not
  const waiting = run({ id: 8, status: "pending", created_at: "2026-12-25T10:00:00Z" });
  assert.equal(diagnose({ ...base, runs: [waiting, run({ status: "in_progress", run_started_at: "2026-12-25T10:30:00Z" })] }).state, "running");
  assert.deepEqual(diagnose({ ...base, runs: [waiting] }).stuck, [8]);
});

test("the watchdog leaves a paused chain alone and switches a clock that GitHub turned off back on", async () => {
  const calls = [];
  const api = (state) => ({
    chainRuns: async () => [run()], workflowState: async () => state, log: async () => [],
    enable: async () => calls.push("enable"), cancel: async () => calls.push("cancel"), start: async (by) => calls.push("start " + by),
  });
  const go = (mode, state) => watch({ api: api(state), mode, now: () => now, sleep: async () => {}, log: quiet });
  assert.equal((await go("pause", "active")).action, "none");
  assert.equal((await go("publish", "disabled_manually")).action, "none");
  assert.deepEqual(calls, []);
  assert.equal((await go("publish", "disabled_inactivity")).action, "started");
  assert.deepEqual(calls, ["enable", "start watchdog"]);
});

// ---- Facebook's limits ----

test("code 368 and the throttling codes are limits, other errors are not", () => {
  assert.equal(limitKind({ code: 368 }), "spam");
  for (const code of [4, 17, 32, 341, 613, 80001]) assert.equal(limitKind({ code }), "throttle");
  assert.equal(limitKind({ http: 429 }), "throttle");
  for (const code of [1, 2, 100, 190, 200, null]) assert.equal(limitKind({ code }), null);
});

test("after a limit the chain is quiet for longer each time, and one good post ends it", () => {
  const at = "2026-12-25T11:00:00Z";
  const hours = (entries) => { const c = cooldown(entries, now); return c && (Date.parse(c.until) - Date.parse(at)) / HOUR; };
  assert.equal(hours([blocked(at)]), 6);
  assert.equal(hours([blocked("2026-12-25T04:00:00Z", { key: "2026-12-25:am" }), blocked(at)]), 12);
  assert.equal(hours([blocked(at, { attempts: 5 })]), 24);
  assert.equal(hours([blocked(at, { errorMeta: { code: 32 }, attempts: 2 })]), 2);
  assert.equal(cooldown([blocked("2026-12-25T05:00:00Z")], now), null, "six hours are over");
  assert.equal(cooldown([blocked(at), { key: "x", at: "2026-12-25T11:30:00Z", status: "published" }], now), null);
  assert.equal(cooldown([{ key: "x", at, status: "failed", error: "render failed" }], now), null);
  // the log of 24 December, written before errorMeta existed
  assert.equal(cooldown([{ key: "x", at, status: "failed", error: "start failed (HTTP 400, code 368): We limit how often" }], now).kind, "spam");
  assert.equal(cooldown(undefined, now), null);
});

test("while Facebook is limiting, nothing is planned, the chain only looks again seldom", () => {
  const entries = [blocked("2026-12-25T11:00:00Z")];
  const p = planRun({ event: "schedule", table: TABLE, entries, now });
  assert.equal(p.go, false);
  assert.match(p.why, /limiting/);
  assert.equal(waitFor({ result: "success", limited: cooldown(entries, now), now, random: 0 }), 50 * MIN);
  const near = { until: new Date(now.getTime() + 20 * MIN).toISOString() };
  assert.equal(waitFor({ result: "success", limited: near, now, random: 0 }), 21 * MIN);
  // the owner's own choice of a slot is not blocked: that is how he tests whether the block is over
  assert.equal(planRun({ event: "workflow_dispatch", slot: "e1", mode: "publish", table: TABLE, entries, now }).go, true);
});

// ---- the plan ----

test("plan: one slot a run, 90 minutes apart, a posted slot and one that failed three times are left alone", () => {
  const plan = (entries, t = now) => dueSlots({ table: TABLE, entries, now: t }).due;
  const free = plan([]);
  assert.ok(free.length >= 5 && free.includes("am") && !free.includes("pm"));
  const old = "2026-12-25T09:00:00Z";
  assert.ok(!plan([{ key: "2026-12-25:am", at: old, status: "published" }]).includes("am"));
  assert.ok(!plan([{ key: "post:2026-12-25:p1", at: old, status: "finished-unconfirmed" }]).includes("p1"));
  assert.ok(!plan([{ key: "2026-12-25:am", at: old, status: "failed", error: "x", attempts: 3 }]).includes("am"));
  assert.ok(plan([{ key: "2026-12-25:am", at: old, status: "failed", error: "x", attempts: 2 }]).includes("am"));
  assert.ok(plan([{ key: "2026-12-24:am", at: old, status: "published" }]).includes("am"), "yesterday's slot does not count");
  assert.deepEqual(plan([{ key: "2026-12-25:g1", at: "2026-12-25T10:31:00Z", status: "published" }]), []);
  const p = planRun({ event: "schedule", table: TABLE, entries: [], now, pick: (a) => a[0] });
  assert.deepEqual([p.go, p.slots, p.mode, p.date], [true, free[0], "publish", "2026-12-25"]);
});

test("plan: a run planned before midnight UTC keeps its day", () => {
  const late = new Date("2026-12-25T23:58:30Z");
  assert.equal(planRun({ event: "schedule", table: TABLE, entries: [], now: late }).date, "2026-12-25");
  assert.match(workflow, /REELS_DATE: \$\{\{ steps\.plan\.outputs\.date \}\}/, "the publisher must get the planned day");
});

test("plan: the Ramadan slots join in Hijri month 9 only", () => {
  const ramadan = new Date("2027-02-15T13:00:00Z");
  assert.equal(hijriMonth(ramadan), 9);
  const all = (t) => { const got = new Set(); planRun({ event: "schedule", table: "", ramadanTable: "k1:2:36 k3:12:38", entries: [], now: t, pick: (a) => { a.forEach((x) => got.add(x)); return a[0]; } }); return got; };
  assert.ok(all(ramadan).size > 0);
  assert.equal(all(now).size, 0);
});

// ---- the workflow file and the scripts agree ----

test("reels.yml: publishing runs share one queue that throws nobody out, dry runs stand outside it", () => {
  const block = workflow.match(/\nconcurrency:\n([\s\S]+?)\n\n/)[1];
  assert.match(block, /queue: max/);
  assert.match(block, /cancel-in-progress: false/); // GitHub refuses `queue: max` together with cancel-in-progress
  assert.match(block, /mode == 'dry' && format\('reels-dry-\{0\}', github\.run_id\) \|\| 'reels'/);
  assert.match(workflow, /run-name: .*mode == 'dry' && 'dry' \|\| 'chain'/);
  const next = workflow.slice(workflow.indexOf("\n  next:"));
  assert.match(next, /needs: reel/);
  assert.match(next, /if: always\(\)/);
  assert.ok(!/inputs\.slot/.test(next), "every publishing run starts the next one, whatever slot it was started with");
});

test("the start request sends only inputs that reels.yml knows (GitHub refuses it otherwise)", async () => {
  const declared = [...workflow.slice(workflow.indexOf("inputs:"), workflow.indexOf("\npermissions:")).matchAll(/^ {6}(\w+):$/gm)].map((m) => m[1]);
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      seen.push([req.method, req.url, body]);
      if (req.url.includes("/runs?")) return res.end(JSON.stringify({ workflow_runs: [{ id: 2, display_title: "dry · e1 · workflow_dispatch", status: "queued" }, { id: 1, display_title: "Reels", status: "in_progress" }] }));
      if (req.url.includes("contents")) return res.end(JSON.stringify({ reels: [{ key: "k" }] }));
      res.statusCode = req.url.endsWith("/dispatches") ? 204 : 200;
      res.end(req.url.endsWith("reels.yml") ? '{"state":"active"}' : "");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const api = githubApi({ repo: "o/r", token: "t", base: `http://127.0.0.1:${server.address().port}` });
    assert.deepEqual((await api.chainRuns()).map((r) => r.id), [1], "dry runs are not part of the chain");
    assert.equal(await api.workflowState(), "active");
    assert.equal((await api.log())[0].key, "k");
    await api.start("watchdog");
    const sent = JSON.parse(seen.at(-1)[2]);
    assert.equal(sent.ref, "main");
    for (const k of Object.keys(sent.inputs)) assert.ok(declared.includes(k), `reels.yml has no input "${k}"`);
  } finally {
    server.close();
  }
});
