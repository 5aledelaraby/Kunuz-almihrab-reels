// Looks at the posting chain from outside and starts it again when it has really stopped.
//
// Three things look the same from the Page (nothing is posted) and need three different answers:
//   paused    REELS_MODE is not "publish", or the workflow was switched off by a person: on purpose, touch nothing.
//   limited   Facebook answered with code 368 or a throttling code: the chain stays alive but quiet (limits.mjs), so
//             the watchdog never answers a limit with more posting. It only makes sure the chain is there afterwards.
//   stalled   nobody will start the next run: start one.
// When it runs, and why it is only the last line of defence: see watchdog.yml.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { githubApi, isActive } from "./github.mjs";
import { cooldown } from "./limits.mjs";
import { stateStore } from "../shared/state.mjs";
import { tellOwner } from "../shared/telegram.mjs";
import { STATUS_URL } from "../status/page.mjs";

const MIN = 60_000;
// The longest honest run is the two-hour limit of the reel job plus the 75 minutes of the hand-off job.
export const STUCK_RUNNING_MS = 4 * 60 * MIN;
export const STUCK_QUEUED_MS = 60 * MIN; // waiting although nothing runs in front of it
export const MIN_BETWEEN_STARTS_MS = 8 * MIN; // the chain's own pace; keeps a chain that dies at once from spinning

/** What the chain is doing. Pure: everything it needs is passed in. */
export function diagnose({ mode, workflowState, runs, entries, now }) {
  const limited = cooldown(entries, now);
  if (mode !== "publish") return { state: "paused", why: `REELS_MODE is "${mode || "not set"}"`, limited, stuck: [] };
  if (workflowState === "disabled_manually") return { state: "paused", why: "the Reels workflow is switched off", limited, stuck: [] };

  const t = now.getTime();
  const active = runs.filter(isActive);
  const running = active.filter((r) => r.status === "in_progress");
  const hung = running.filter((r) => t - Date.parse(r.run_started_at ?? r.created_at) > STUCK_RUNNING_MS);
  const healthyRunning = running.length - hung.length;
  const lost = healthyRunning
    ? []
    : active.filter((r) => r.status !== "in_progress" && t - Date.parse(r.created_at) > STUCK_QUEUED_MS);
  const stuck = [...hung, ...lost];
  if (active.length > stuck.length) return { state: "running", why: `${active.length} run(s) alive`, limited, stuck: [] };
  if (stuck.length) return { state: "stalled", why: `run ${stuck.map((r) => r.id).join(", ")} is stuck`, limited, stuck: stuck.map((r) => r.id) };
  const last = runs[0];
  return {
    state: "stalled",
    why: last ? `the last run (${last.id}, ${last.conclusion ?? last.status}) ended at ${last.updated_at} and nothing follows it` : "there is no run at all",
    limited,
    stuck: [],
  };
}

/** Diagnose, make sure, act. Returns the final diagnosis with `action`. */
export async function watch({ api, mode, now = () => new Date(), sleep, log = console.log }) {
  // The watchdog is often needed exactly when GitHub is unwell, so one refused call must not end it.
  const insist = async (what, f) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await f();
      } catch (e) {
        log(`${what}, attempt ${attempt}: ${e.message}`);
        if (attempt === 6) throw e;
        await sleep(attempt * 15_000);
      }
    }
  };
  const look = async () => {
    const runs = await insist("list the runs", () => api.chainRuns());
    const workflowState = await insist("read the workflow", () => api.workflowState());
    const entries = await api.log().catch(() => []);
    return { ...diagnose({ mode, workflowState, runs, entries, now: now() }), runs, workflowState };
  };
  let d = await look();
  log(`${d.state}: ${d.why}`);
  if (d.limited) log(`Facebook is limiting the Page (${d.limited.kind}); no posting before ${d.limited.until}`);
  if (d.state !== "stalled") return { ...d, action: "none" };

  // A run that has just been started takes a moment to appear in the list, and a chain whose runs die at once must not
  // be restarted in a tight loop: wait, then look a second time.
  const newest = Math.max(...d.runs.map((r) => Date.parse(r.created_at)).filter(Number.isFinite), -Infinity);
  await sleep(Math.max(MIN, Math.min(MIN_BETWEEN_STARTS_MS, newest + MIN_BETWEEN_STARTS_MS - now().getTime())));
  d = await look();
  if (d.state !== "stalled") {
    log(`second look: ${d.state}, nothing to do`);
    return { ...d, action: "none" };
  }
  if (d.workflowState === "disabled_inactivity") await insist("enable the workflow", () => api.enable()); // GitHub switches a quiet repository's clock off
  for (const id of d.stuck) await api.cancel(id).catch((e) => log(`could not cancel run ${id}: ${e.message}`));
  await insist("start the chain", () => api.start("watchdog"));
  log("the chain was started again");
  return { ...d, action: "started" };
}

/** One message per incident: silent when the watchdog already started a run in the last three hours. */
export const worthTelling = (runs, now) =>
  !runs.some((r) => /watchdog/.test(r.display_title ?? "") && now.getTime() - Date.parse(r.created_at) < 180 * MIN);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const d = await watch({ api: githubApi(), mode: process.env.REELS_MODE, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**${d.state}** (${d.action}): ${d.why}\n`);
  // For the status page: this is how it knows that the posting is paused, because a paused run writes nothing itself.
  const store = stateStore();
  await store
    .update((s) => {
      const at = new Date().toISOString();
      // pausedAt: the last time the pause was seen; health/check.mjs does not call a pause an outage
      s.watch = { at, state: d.state, action: d.action, why: d.why, pausedAt: d.state === "paused" ? at : s.watch?.pausedAt };
    })
    .catch((e) => console.log(`::warning::the status page was not updated: ${e.message}`));
  store.close();
  if (d.action === "started" && worthTelling(d.runs, new Date())) {
    await tellOwner(`🔁 كنوز المحراب: سلسلة النشر كانت واقفة والمراقب شغّلها تاني.${d.limited ? " فيسبوك لسه محدّد النشر، فمفيش بوستات قبل ما المهلة تخلص." : ""}\n${STATUS_URL}`);
  }
}
