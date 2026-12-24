// The two steps around the render that keep the AI ledger (budget.mjs) right:
//   node tools/shared/ai-quota.mjs book <slot> <outDir>     before: books ten pictures, or says why not -> <outDir>/ai.json
//   node tools/shared/ai-quota.mjs settle <outDir>          after, also when the render failed: writes what was really used
// Dry runs do the same, because their pictures cost the same. When the ledger cannot be changed the Reel is made without
// AI: the clips are always there, a wrong count is not acceptable.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { AI_REELS_PER_DAY, book, settleBooking } from "./budget.mjs";
import { stateStore } from "./state.mjs";

/** Slots that are rendered by cine.mjs; pictures, text posts and the audio tests never use AI. */
export const makesReel = (slot) => /^(am|pm|s\d|[defgkyz]\d)$/.test(slot);

const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, ...rest] = process.argv.slice(2);
  const out = path.resolve(what === "book" ? rest[1] : rest[0]);
  const file = path.join(out, "ai.json");
  const now = new Date();
  if (what === "book") {
    const slot = rest[0];
    mkdirSync(out, { recursive: true });
    const id = `${process.env.GITHUB_RUN_ID ?? "local"}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}-${slot}`;
    let verdict;
    if (!makesReel(slot)) process.exit(0);
    if (process.env.HAS_AI !== "true") verdict = { allowed: false, why: "no Cloudflare secrets" };
    else {
      const store = stateStore();
      try {
        await store.update((s) => {
          verdict = book(s, { slot, id, now });
          return verdict.allowed; // nothing to save when the answer is no
        });
      } catch (e) {
        verdict = { allowed: false, why: `the ledger could not be saved (${e.message.slice(0, 80)})` };
      } finally {
        store.close();
      }
    }
    writeFileSync(file, JSON.stringify({ ...verdict, id }) + "\n");
    console.log(verdict.allowed ? `AI pictures: yes, AI Reel ${verdict.used + 1} of ${AI_REELS_PER_DAY} today` : `AI pictures: no, video clips instead: ${verdict.why}`);
  } else if (what === "settle") {
    const booking = read(file);
    if (!booking?.allowed) process.exit(0);
    const used = read(path.join(out, "ai-used.json"));
    if (!used) {
      console.log("the render left no count; the booking of ten pictures stands");
      process.exit(0);
    }
    const store = stateStore();
    try {
      await store.update((s) => settleBooking(s, { id: booking.id, made: used.spent, usedUp: used.usedUp, now }));
      console.log(`AI pictures used: ${used.spent}${used.usedUp ? "; the free allowance of the day is used up" : ""}`);
    } finally {
      store.close();
    }
  } else {
    console.error("usage: ai-quota.mjs book <slot> <outDir> | settle <outDir>");
    process.exit(2);
  }
}
