// Small notes for the status page (page.mjs), written into the posting log by the workflow:
//   node tools/status/note.mjs plan                  what this run decided (env WHY, SLOT, LEFT, PLAN_DATE)
//   node tools/status/note.mjs not-made <logFile>    a post that could not be made, with the reason (env SLOT, PLAN_DATE)
// A note that cannot be saved never stops a post: both steps may fail without failing the run.
import { existsSync, readFileSync } from "node:fs";
import { keyOf } from "../chain/plan.mjs";
import { isTaken } from "../shared/log.mjs";
import { stateStore } from "../shared/state.mjs";
import { tidy } from "./page.mjs";

/** The line of a program's output that says what went wrong. */
export function lastProblem(output) {
  const lines = String(output).split("\n").map((l) => l.replace(/^\[[^\]]*\]\s*/, "").trim()).filter(Boolean);
  const bad = lines.filter((l) => /error|fail|no passage|not found|unavailable/i.test(l) && !/^at |DeprecationWarning/.test(l));
  // "no passage passed" is only the end of the story; the line before it has the reason
  return tidy([...bad].reverse().find((l) => !/^no passage passed/.test(l)) ?? bad.at(-1) ?? lines.at(-1) ?? "");
}

const [what, file] = process.argv.slice(2);
const { SLOT: slot, PLAN_DATE: date, WHY: why, LEFT: left, GITHUB_RUN_ID: run } = process.env;
if (what === "plan" || what === "not-made") {
  const store = stateStore();
  const at = new Date().toISOString();
  try {
    await store.update((s) => {
      if (what === "plan") {
        s.lastRun = { at, run, date, slot: slot || undefined, why: tidy(why), left: (left ?? "").split(/\s+/).filter(Boolean) };
        return true;
      }
      const key = keyOf(date, slot);
      const old = s.reels.find((e) => e.key === key);
      if (isTaken(old)) return false;
      const attempts = (old?.status === "failed" ? Number(old.attempts ?? 1) : 0) + 1;
      // `stage: make`: Facebook was never asked, so this does not count for the 90 minutes between posts
      s.reels = s.reels.filter((e) => e.key !== key).concat({ key, at, status: "failed", stage: "make", error: lastProblem(file && existsSync(file) ? readFileSync(file, "utf8") : ""), attempts, run });
      return true;
    });
  } finally {
    store.close();
  }
}
