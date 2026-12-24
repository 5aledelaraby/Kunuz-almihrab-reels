// Starts the next link of the chain. Runs as a job of its own at the end of EVERY publishing run, whatever started it
// (the chain, GitHub's clock, or a run by hand), so the chain does not depend on who queued what.
//
// The rule is one line: the last run in the queue starts the next one. A run that sees another publishing run waiting
// leaves the job to it, because that one ends with this same step. Dry runs are not in the queue and are not counted;
// until 24 December 2026 they were, and a dry run waiting behind the chain ended it (23 December, 09:54 to 10:45 UTC).
//
// If anything here is unknown (GitHub does not answer), it starts the next run anyway: a run too many costs one short
// job and ends by itself, a run too few stops the posting.
import { pathToFileURL } from "node:url";
import { githubApi, isActive } from "./github.mjs";
import { cooldown } from "./limits.mjs";

const MIN = 60_000;
const POLL = 30_000;

/** How long to wait before the next run, in ms. `random` is 0..1. */
export function waitFor({ result, limited, now, random = Math.random() }) {
  // Facebook is limiting the Page: look again seldom, and not before the quiet time is over when that is near.
  if (limited) return Math.min(50 * MIN, Math.max(10 * MIN, Date.parse(limited.until) - now.getTime() + MIN));
  // after a failed run wait about 40 minutes, so a broken token or an outage does not send an alert every ten minutes
  if (result !== "success") return (37 + random * 10) * MIN;
  return (8 + random * 6) * MIN;
}

/** Returns "handed over" (another run is waiting) or "started". Throws only when the next run could not be started. */
export async function handoff({ api, selfId, waitMs, now = Date.now, sleep, log = console.log }) {
  const others = async () => {
    try {
      return (await api.chainRuns()).filter((r) => String(r.id) !== String(selfId) && isActive(r));
    } catch (e) {
      log(`could not list the runs (${e.message}); going on`);
      return [];
    }
  };
  const end = now() + waitMs;
  for (;;) {
    const waiting = await others();
    if (waiting.length) {
      log(`run ${waiting[0].id} (${waiting[0].display_title}) is waiting and will continue the chain`);
      return "handed over";
    }
    const left = end - now();
    if (left <= 0) break;
    await sleep(Math.min(POLL, left)); // short steps, so a run started by hand does not wait for the whole pause
  }
  let last;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await api.start("chain");
      log(`the next run was started (attempt ${attempt})`);
      return "started";
    } catch (e) {
      last = e;
      log(`could not start the next run, attempt ${attempt}: ${e.message}`);
      await sleep(attempt * 20_000);
      if ((await others()).length) return "handed over"; // it did start, only the answer was lost
    }
  }
  throw last;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = githubApi();
  const limited = await api.log().then((e) => cooldown(e, new Date())).catch(() => null);
  if (limited) console.log(`Facebook is limiting the Page (${limited.kind}, ${limited.strikes} in a row); quiet until ${limited.until}`);
  const waitMs = waitFor({ result: process.env.RESULT, limited, now: new Date() });
  console.log(`next run in about ${Math.round(waitMs / MIN)} minutes`);
  await handoff({ api, selfId: process.env.GITHUB_RUN_ID, waitMs, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
}
