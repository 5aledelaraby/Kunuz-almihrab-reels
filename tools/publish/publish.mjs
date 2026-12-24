// Publishes what publish-reel.mjs or publish-post.mjs made. Usage: node tools/publish/publish.mjs <outDir>
// <outDir>/post.json is the job (see once.mjs). Env: REELS_MODE must be "publish"; FB_PAGE_TOKEN, optional
// REELS_PAGE_ID; GH_TOKEN and GITHUB_REPOSITORY for the log. Making a post and publishing it are two programs, so the
// one that downloads and renders never holds the Page's token, and a dry run has nothing that could post.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { stateStore } from "../shared/state.mjs";
import { connect } from "./facebook.mjs";
import { publishOnce } from "./once.mjs";

const dir = path.resolve(process.argv[2] ?? "");
if (process.env.REELS_MODE !== "publish") {
  console.error("REELS_MODE is not publish; nothing is posted");
  process.exit(1);
}
const file = path.join(dir, "post.json");
if (!existsSync(file)) {
  console.log("nothing was made, so there is nothing to publish");
  process.exit(0);
}
const job = JSON.parse(readFileSync(file, "utf8"));
if (job.file) job.file = path.join(dir, job.file);
const pollMs = Number(process.env.PUBLISH_POLL_MS ?? 15_000);
const log = (...a) => console.log(`[publish ${job.key}]`, ...a);
const store = stateStore();
try {
  const result = await publishOnce({
    job,
    store,
    connect: () => connect({ token: process.env.FB_PAGE_TOKEN?.trim(), retryMs: Math.min(2000, pollMs), log }),
    sleep,
    pollMs,
    log,
  });
  log("result: " + result);
  process.exitCode = result === "failed" ? 1 : 0;
} finally {
  store.close();
}
