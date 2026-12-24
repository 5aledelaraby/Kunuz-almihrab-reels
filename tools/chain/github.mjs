// The few GitHub calls the chain needs. Used by handoff.mjs and watchdog.mjs, both run inside GitHub Actions with the
// job's own token. The base address comes from GITHUB_API_URL (set by Actions), so the tests can put a stand-in there.
const ACTIVE = ["queued", "in_progress", "waiting", "pending", "requested"];
export const WORKFLOW = "reels.yml";

// A dry run renders and posts nothing. It has a queue of its own (see `concurrency` in reels.yml), it never starts the
// next run, and so it must never be mistaken for a link of the chain. reels.yml names every run by its kind.
export const isDryRun = (run) => /^dry\b/i.test(run?.display_title ?? "");
// Started by the chain itself or by the watchdog, not by a person or by GitHub's clock.
export const isAutomatic = (run) => /· (chain|watchdog)$/.test(run?.display_title ?? "");
export const isActive = (run) => ACTIVE.includes(run?.status);

export function githubApi({
  repo = process.env.GITHUB_REPOSITORY,
  token = process.env.GH_TOKEN,
  base = process.env.GITHUB_API_URL ?? "https://api.github.com",
} = {}) {
  const call = async (method, path, body, accept = "application/vnd.github+json") => {
    const res = await fetch(`${base}/repos/${repo}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: accept, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "kunuz-reels" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} to ${method} ${path.split("?")[0]}`);
    return res;
  };
  return {
    /** The newest runs of the Reels workflow, dry runs left out. */
    async chainRuns() {
      const body = await (await call("GET", `actions/workflows/${WORKFLOW}/runs?per_page=40`)).json();
      return (body.workflow_runs ?? []).filter((r) => !isDryRun(r));
    },
    /** "active", "disabled_manually" (switched off by a person) or "disabled_inactivity" (switched off by GitHub). */
    async workflowState() {
      return (await (await call("GET", `actions/workflows/${WORKFLOW}`)).json()).state;
    },
    async enable() {
      await call("PUT", `actions/workflows/${WORKFLOW}/enable`);
    },
    async start(by) {
      await call("POST", `actions/workflows/${WORKFLOW}/dispatches`, { ref: "main", inputs: { slot: "auto", mode: "publish", by } });
    },
    async cancel(id) {
      await call("POST", `actions/runs/${id}/force-cancel`);
    },
    /** The posting log, read through the API so no clone is needed. */
    async log() {
      const res = await call("GET", "contents/reels-log.json?ref=reels-state", undefined, "application/vnd.github.raw+json");
      return JSON.parse(await res.text()).reels ?? [];
    },
  };
}
