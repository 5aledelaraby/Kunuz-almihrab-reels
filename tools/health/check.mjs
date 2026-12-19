// Daily health check. Fails (and so GitHub emails the owner) when something that would silently stop the posting is wrong:
//   1. the Page token no longer works or the Page cannot be found,
//   2. nothing was published in the last 26 hours,
//   3. more than half of the attempts of the last 24 hours failed.
// Usage: node check.mjs <path to reels-log.json>. Needs FB_PAGE_TOKEN. Posts nothing.
import { readFileSync, existsSync } from "node:fs";
const logFile = process.argv[2];
const problems = [];
const token = process.env.FB_PAGE_TOKEN?.trim();
const G = "https://graph.facebook.com/v25.0";
if (!token) problems.push("FB_PAGE_TOKEN is missing");
else {
  try {
    const r = await fetch(`${G}/me/accounts?fields=id,name&limit=100`, { headers: { Authorization: `Bearer ${token}` } });
    const b = await r.json().catch(() => null);
    if (!r.ok) problems.push(`token rejected by Facebook (HTTP ${r.status}, code ${b?.error?.code ?? "?"}): ${b?.error?.message ?? ""}`.replaceAll(token, "***"));
    else if (!b.data?.some((p) => /محراب|mihrab/i.test(p.name ?? ""))) {
      const me = await fetch(`${G}/me?fields=id,name`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
      if (!me?.id) problems.push("the token manages no Page and is not a Page token");
    }
  } catch (e) {
    problems.push("could not reach Facebook: " + String(e.message).replaceAll(token, "***"));
  }
}
const entries = existsSync(logFile ?? "") ? JSON.parse(readFileSync(logFile, "utf8")).reels ?? [] : [];
const now = Date.now();
const within = (h) => entries.filter((e) => now - Date.parse(e.at) < h * 3600_000);
const pub = within(26).filter((e) => e.status === "published" || e.status === "finished-unconfirmed");
if (pub.length === 0) problems.push("nothing was published in the last 26 hours");
const day = within(24).filter((e) => !String(e.status).startsWith("dry"));
const bad = day.filter((e) => e.status === "failed");
if (day.length >= 4 && bad.length * 2 > day.length) problems.push(`${bad.length} of ${day.length} attempts failed in the last 24 hours; last error: ${String(bad.at(-1)?.error ?? "").slice(0, 200)}`);
const storyBad = within(24).filter((e) => String(e.story ?? "").startsWith("failed"));
console.log(`last 24 h: ${day.length} attempts, ${day.length - bad.length} fine; stories failed: ${storyBad.length}`);
if (problems.length) {
  for (const p of problems) console.error("PROBLEM: " + p);
  process.exit(1);
}
console.log("health: OK");
