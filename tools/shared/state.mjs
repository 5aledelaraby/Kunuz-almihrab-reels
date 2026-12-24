// The posting log on the branch `reels-state`, read and changed safely.
//
// Two runs may change it at the same time, and a run can be killed at any moment, so every change is one atomic step:
// read the newest log, apply the change to it, and push it only if nobody else pushed in between (git's
// --force-with-lease with the exact commit that was read). If somebody did, read again and apply the change again.
// The branch keeps a single commit, so it does not grow.
//
// It never guesses: a log that cannot be read is an error, not an empty log. An empty log would make every slot of the
// day look new, and everything would be posted a second time.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { trimLog } from "./log.mjs";
import { statusPage } from "../status/page.mjs";

const BRANCH = "refs/heads/reels-state";
const LOG = "reels-log.json";
/** The status page goes into the same commit as the log. A mistake in it must never cost the log. */
const withStatusPage = (state, now) => {
  try {
    return { "README.md": statusPage(state, now) };
  } catch (e) {
    console.log(`::warning::the status page could not be written: ${e.message}`);
    return {};
  }
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function stateStore({
  remote = process.env.STATE_REMOTE ?? `https://github.com/${process.env.GITHUB_REPOSITORY}.git`,
  token = process.env.GH_TOKEN,
  now = () => new Date(),
  retryMs = Number(process.env.STATE_RETRY_MS ?? 1500),
  extraFiles = withStatusPage, // (state, now) => { name: text }, written in the same commit
} = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "reels-state-"));
  // The token goes to git through the environment: never in a command line, an address or an error message.
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "reels-bot", GIT_AUTHOR_EMAIL: "noreply@github.com", GIT_COMMITTER_NAME: "reels-bot", GIT_COMMITTER_EMAIL: "noreply@github.com" };
  if (token && remote.startsWith("https://github.com/")) {
    Object.assign(env, {
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: "AUTHORIZATION: basic " + Buffer.from(`x-access-token:${token}`).toString("base64"),
    });
  }
  const git = (args, input) => {
    const r = spawnSync("git", args, { cwd: dir, env, input, encoding: "utf8", maxBuffer: 1 << 26, timeout: 120_000 });
    return { ok: r.status === 0, out: (r.stdout ?? "").trim(), raw: r.stdout ?? "", err: (r.stderr ?? "").trim() };
  };
  const must = (args, input) => {
    const r = git(args, input);
    if (!r.ok) throw new Error(`git ${args[0]} failed: ${r.err.slice(0, 300)}`);
    return r;
  };
  must(["init", "-q", "--bare", "."]);

  const fetchOnce = () => {
    must(["fetch", "-q", "--depth=1", remote, `+${BRANCH}:refs/heads/seen`]);
    const sha = must(["rev-parse", "refs/heads/seen"]).out;
    const state = JSON.parse(must(["show", `${sha}:${LOG}`]).raw);
    if (!Array.isArray(state.reels)) throw new Error("the posting log has no list of posts");
    return { sha, state };
  };
  const fetch = async () => {
    for (let i = 1; ; i++) {
      try {
        return fetchOnce();
      } catch (e) {
        if (i === 4) throw new Error(`the posting log could not be read: ${e.message}`);
        await pause(i * retryMs);
      }
    }
  };
  const commit = (state) => {
    const files = { [LOG]: JSON.stringify(state, null, 2) + "\n", ...extraFiles(state, now()) };
    const tree = Object.entries(files)
      .map(([name, text]) => `100644 blob ${must(["hash-object", "-w", "--stdin"], text).out}\t${name}`)
      .join("\n");
    const treeSha = must(["mktree"], tree + "\n").out;
    // the time makes every commit different, so "the branch is at my commit" can only mean that my push arrived
    return must(["-c", "commit.gpgsign=false", "commit-tree", treeSha, "-m", `Reels log ${now().toISOString()} ${process.pid}-${Math.random().toString(36).slice(2)}`]).out;
  };

  return {
    async read() {
      return (await fetch()).state;
    },
    /**
     * Applies `change(state)` to the newest log and saves it. `change` may run more than once and must give the same
     * result when it does; returning false means "nothing to save". Resolves to the saved (or unchanged) state.
     */
    async update(change) {
      let last = "";
      // Losing a race against another run is normal and is tried again at once; a push that is refused although nobody
      // else changed the branch is a real problem and is given up after a few tries.
      for (let races = 0, refusals = 0; races < 20 && refusals < 5; ) {
        const { sha, state } = await fetch();
        const next = structuredClone(state);
        if (change(next) === false) return state;
        next.reels = trimLog(next.reels, now());
        const mine = commit(next);
        const pushed = git(["push", "-q", `--force-with-lease=${BRANCH}:${sha}`, remote, `${mine}:${BRANCH}`]);
        if (pushed.ok) return next;
        last = pushed.err;
        // The answer can be lost although the push arrived: then the branch is at our commit.
        const seen = git(["ls-remote", remote, BRANCH]);
        if (seen.ok && seen.out.startsWith(mine)) return next;
        if (seen.ok && !seen.out.startsWith(sha)) await pause(++races * 50 + Math.random() * 300);
        else await pause(++refusals * retryMs);
      }
      throw new Error(`the posting log could not be saved: ${last.slice(0, 300)}`);
    },
    close() {
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
