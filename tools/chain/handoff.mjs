// Keeps the next link of the chain in the queue. It works at both ends of EVERY publishing run, whatever started it (the
// chain, GitHub's clock, or a run by hand):
//
//   queue   the first thing a run does: if nobody is waiting behind it, it puts the next run in the queue. From then on
//           this run may fail, run out of time or lose its machine: GitHub starts the waiting run by itself.
//   pause   a job of its own at the end: holds the queue for 8-14 minutes so the runs do not follow each other at once,
//           gives way when somebody started a run by hand, and queues the next run if the first step could not.
//
// Only one run of the queue works at a time and it adds one only when nobody waits, so there is always one chain. Dry
// runs are not in the queue and are not counted; until 24 December 2026 they were, and a dry run waiting behind the chain
// ended it (23 December, 09:54 to 10:45 UTC).
//
// If anything here is unknown (GitHub does not answer), it starts the next run anyway: a run too many costs one short
// job and ends by itself, a run too few stops the posting.
import { pathToFileURL } from "node:url";
import { githubApi, isActive, isAutomatic } from "./github.mjs";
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

const waitingBehind = async (api, selfId, log) => {
  try {
    return (await api.chainRuns()).filter((r) => String(r.id) !== String(selfId) && isActive(r));
  } catch (e) {
    log(`could not list the runs (${e.message}); going on`);
    return [];
  }
};

/** Puts the next run in the queue unless one is waiting. Throws only when it could not be started. */
export async function queueNext({ api, selfId, sleep, log = console.log, attempts = 6 }) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const waiting = await waitingBehind(api, selfId, log);
    if (waiting.length) {
      log(`run ${waiting[0].id} (${waiting[0].display_title}) is waiting and will continue the chain`);
      return "already waiting";
    }
    try {
      await api.start("chain");
      log(`the next run is in the queue (attempt ${attempt})`);
      return "queued";
    } catch (e) {
      last = e;
      log(`could not start the next run, attempt ${attempt}: ${e.message}`);
      await sleep(attempt * 20_000);
    }
  }
  throw last;
}

/** Holds the queue for `waitMs`, but gives way as soon as a run that a person or the clock started is waiting. */
export async function pauseThenQueue({ api, selfId, waitMs, now = Date.now, sleep, log = console.log }) {
  const end = now() + waitMs;
  for (let left = waitMs; left > 0; left = end - now()) {
    const asked = (await waitingBehind(api, selfId, log)).find((r) => !isAutomatic(r));
    if (asked) {
      log(`run ${asked.id} (${asked.display_title}) is waiting; no need to pause`);
      break;
    }
    await sleep(Math.min(POLL, left));
  }
  return queueNext({ api, selfId, sleep, log });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = githubApi();
  const selfId = process.env.GITHUB_RUN_ID;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (process.argv[2] === "queue") {
    // Not being able to queue it now must not cost this run its post: the job at the end tries again.
    await queueNext({ api, selfId, sleep, attempts: 4 }).catch((e) => console.log(`::warning::the next run is not in the queue yet: ${e.message}`));
  } else {
    const limited = await api.log().then((e) => cooldown(e, new Date())).catch(() => null);
    if (limited) console.log(`Facebook is limiting the Page (${limited.kind}, ${limited.strikes} in a row); quiet until ${limited.until}`);
    const waitMs = waitFor({ result: process.env.RESULT, limited, now: new Date() });
    console.log(`the next run starts in about ${Math.round(waitMs / MIN)} minutes`);
    await pauseThenQueue({ api, selfId, waitMs, sleep });
  }
}
