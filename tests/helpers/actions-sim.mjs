// A small model of GitHub Actions with a clock of its own, so days of the chain can be played in a second. It models what
// matters here: one run at a time per concurrency group, `queue: single` (a new waiting run cancels the older one) and
// `queue: max` (every waiting run is kept), runs that take time, and the event sent when a run ends.
export class ActionsSim {
  constructor({ queue = "max", start = Date.parse("2026-12-26T00:00:00Z") } = {}) {
    this.queue = queue;
    this.t = start;
    this.timers = [];
    this.runs = [];
    this.nextId = 1;
    this.body = async () => "success"; // (run) => conclusion, set by the test
    this.onCompleted = () => {};
  }
  now = () => this.t;
  sleep = (ms) => new Promise((done) => this.timers.push({ at: this.t + Math.max(0, ms), done }));

  create({ title, group = "reels", event = "workflow_dispatch" }) {
    const run = { id: this.nextId++, display_title: title, event, group, status: "queued", conclusion: null, created_at: new Date(this.t).toISOString(), updated_at: new Date(this.t).toISOString() };
    this.runs.unshift(run); // newest first, as the API answers
    if (this.queue === "single") {
      for (const r of this.runs) if (r !== run && r.group === group && r.status === "queued") this.#end(r, "cancelled");
    }
    this.#startNext(group);
    return run;
  }
  #startNext(group) {
    if (this.runs.some((r) => r.group === group && r.status === "in_progress")) return;
    const next = this.runs.filter((r) => r.group === group && r.status === "queued").at(-1);
    if (!next) return;
    next.status = "in_progress";
    next.run_started_at = new Date(this.t).toISOString();
    Promise.resolve(this.body(next)).then((c) => this.#end(next, c), () => this.#end(next, "failure"));
  }
  #end(run, conclusion) {
    if (run.status === "completed") return;
    run.status = "completed";
    run.conclusion = conclusion;
    run.updated_at = new Date(this.t).toISOString();
    this.onCompleted(run);
    this.#startNext(run.group);
  }
  /** Lets the model run until `until` (ms), calling `tick` once a minute. */
  async play(until, tick = () => {}) {
    const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)); };
    let minute = this.t;
    await settle();
    while (this.t < until) {
      this.timers.sort((a, b) => a.at - b.at);
      const at = Math.min(this.timers[0]?.at ?? Infinity, minute + 60_000, until);
      this.t = at;
      while (this.timers[0]?.at <= at) { this.timers.shift().done(); await settle(); this.timers.sort((a, b) => a.at - b.at); }
      if (at >= minute + 60_000) { minute = at; tick(at); }
    }
  }
}

/** Repeatable random numbers, so a failing case can be played again from its number. */
export function seeded(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
