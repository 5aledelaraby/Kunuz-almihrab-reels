// Daily health check. Fails (and so GitHub emails the owner) when something that would silently stop the posting is wrong:
//   1. the Page token no longer works or the Page cannot be found,
//   2. nothing was published in the last 26 hours, although the posting was neither paused nor limited by Facebook,
//   3. more than half of the posts of the last 24 hours failed.
// Usage: node check.mjs <path to reels-log.json>. Needs FB_PAGE_TOKEN. Posts nothing. With TG_TOKEN and TG_CHAT it also
// tells the owner on Telegram what is wrong.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cooldown } from "../chain/limits.mjs";
import { isPosted } from "../shared/log.mjs";
import { tellOwner } from "../shared/telegram.mjs";
import { STATUS_URL, reason } from "../status/page.mjs";

const HOUR = 3_600_000;

/** Problems that can be read from the log: [{ en, ar }]. */
export function logProblems(state, now) {
  const entries = state.reels ?? [];
  const within = (h) => entries.filter((e) => now.getTime() - Date.parse(e.at) < h * HOUR);
  const problems = [];
  const resting = cooldown(entries, now) || now.getTime() - (Date.parse(state.watch?.pausedAt) || 0) < 26 * HOUR;
  if (!resting && !within(26).some(isPosted)) problems.push({ en: "nothing was published in the last 26 hours", ar: "مفيش أي بوست نزل من 26 ساعة" });
  const day = within(24);
  const bad = day.filter((e) => e.status === "failed");
  if (day.length >= 4 && bad.length * 2 > day.length) {
    problems.push({ en: `${bad.length} of ${day.length} posts failed in the last 24 hours; last error: ${String(bad.at(-1)?.error ?? "").slice(0, 200)}`, ar: `${bad.length} من ${day.length} بوستات فشلوا في آخر 24 ساعة، وآخر سبب: ${reason(bad.at(-1))}` });
  }
  return problems;
}

/** Whether the Page's token still works. */
export async function tokenProblems(token, base = process.env.GRAPH_API ?? "https://graph.facebook.com") {
  if (!token) return [{ en: "FB_PAGE_TOKEN is missing", ar: "مفتاح الصفحة مش موجود" }];
  const ask = (what) => fetch(`${base}/v25.0/${what}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  try {
    const r = await ask("me/accounts?fields=id,name&limit=100");
    const b = await r.json().catch(() => null);
    if (!r.ok) {
      const me = await ask("me?fields=id,name").then((x) => x.json()).catch(() => null); // a Page token has no accounts
      if (me?.id) return [];
      return [{ en: `token rejected by Facebook (HTTP ${r.status}, code ${b?.error?.code ?? "?"}): ${b?.error?.message ?? ""}`.replaceAll(token, "***"), ar: "فيسبوك رفض مفتاح الصفحة، وغالبًا محتاج مفتاح جديد" }];
    }
    if (b?.data?.some((p) => /محراب|mihrab/i.test(p.name ?? ""))) return [];
    const me = await ask("me?fields=id,name").then((x) => x.json()).catch(() => null);
    return me?.id ? [] : [{ en: "the token manages no Page and is not a Page token", ar: "مفتاح الصفحة شغال بس مش شايف الصفحة" }];
  } catch (e) {
    return [{ en: "could not reach Facebook: " + String(e.message).replaceAll(token, "***"), ar: "ماقدرناش نوصل لفيسبوك" }];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const problems = [...(await tokenProblems(process.env.FB_PAGE_TOKEN?.trim())), ...logProblems(state, new Date())];
  if (!problems.length) console.log("health: OK");
  else {
    for (const p of problems) console.error("PROBLEM: " + p.en);
    await tellOwner(`⚠️ كنوز المحراب، الفحص اليومي:\n${problems.map((p) => `- ${p.ar}.`).join("\n")}\n\nالحالة كلها: ${STATUS_URL}`);
    process.exitCode = 1;
  }
}
