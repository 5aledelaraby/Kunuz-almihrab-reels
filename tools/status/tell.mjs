// Tells the owner on Telegram, through his one existing bot, that a run failed: which post, why, and where to look.
// Usage: node tools/status/tell.mjs. Env: SLOT, PLAN_DATE (empty when the run failed before it chose a post),
// GITHUB_RUN_ID, GH_TOKEN, TG_TOKEN, TG_CHAT.
import { keyOf } from "../chain/plan.mjs";
import { cooldown } from "../chain/limits.mjs";
import { stateStore } from "../shared/state.mjs";
import { tellOwner } from "../shared/telegram.mjs";
import { STATUS_URL, nameOf, reason } from "./page.mjs";

export function failureText({ slot, entry, limited, run }) {
  const what = slot ? `«${nameOf(slot)}» مانزلش` : "تشغيلة النشر فشلت قبل ما تختار بوست";
  const why = entry?.status === "failed" ? `\nالسبب: ${reason(entry)}.` : "";
  const next = limited ? "\nالسلسلة هتستنى لوحدها وتكمّل بعدين، مش محتاج تعمل حاجة." : "";
  return `⚠️ كنوز المحراب: ${what}.${why}${next}\n\nالحالة كلها: ${STATUS_URL}\nسجل التشغيلة: https://github.com/${process.env.GITHUB_REPOSITORY ?? "5aledelaraby/Kunuz-almihrab-reels"}/actions/runs/${run}`;
}

if (process.argv[1]?.endsWith("tell.mjs")) {
  const { SLOT: slot, PLAN_DATE: date, GITHUB_RUN_ID: run } = process.env;
  let entry, limited;
  const store = stateStore();
  try {
    const state = await store.read();
    entry = slot ? state.reels.find((e) => e.key === keyOf(date, slot)) : undefined;
    limited = cooldown(state.reels, new Date());
  } catch (e) {
    console.log("the log could not be read; the message goes without the reason:", e.message);
  } finally {
    store.close();
  }
  await tellOwner(failureText({ slot, entry, limited, run }));
}
