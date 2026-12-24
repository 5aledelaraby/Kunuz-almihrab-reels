// "Facebook is limiting us" is not a stall and not a pause. This file decides which failures mean that, and how long
// the chain stays quiet afterwards. Everything is computed from the posting log, so a restart cannot forget it.
//
// Meta's own advice for both families is to stop calling and wait; calling again makes the block longer:
//   368                          the Page was blocked for posting too often (24 December 2026: 34 posts in 24 hours)
//   4 17 32 341 613 80001        the app, the user or the Page made too many API calls
// https://developers.facebook.com/docs/graph-api/guides/error-handling and .../overview/rate-limiting
import { isPosted } from "../shared/log.mjs";

const HOUR = 3_600_000;
const SPAM_HOURS = [6, 12, 24]; // after the first refusal in a row, the second, and every later one
const THROTTLE_HOURS = [1, 2, 4, 8];
const THROTTLE_CODES = new Set([4, 17, 32, 341, 613, 80001]);

/** "spam", "throttle" or null for one Graph API error ({ code, http }). */
export function limitKind(meta) {
  const code = Number(meta?.code);
  if (code === 368) return "spam";
  if (THROTTLE_CODES.has(code) || Number(meta?.http) === 429) return "throttle";
  return null;
}

// entries written before 24 December 2026 have the code only inside the message
const metaOf = (e) => e?.errorMeta ?? { code: Number(/\bcode (\d+)/.exec(e?.error ?? "")?.[1]) || null };

/**
 * Whether Facebook is refusing posts right now. Only the failures since the last successful post count: one success
 * means the block is over. Returns null, or { kind, strikes, since, until } with `until` = when to try again.
 */
export function cooldown(entries, now = new Date()) {
  const log = (Array.isArray(entries) ? entries : [])
    .filter((e) => Number.isFinite(Date.parse(e?.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  let strikes = 0;
  let last = null;
  for (const e of log) {
    // A Story that was refused for the same reason counts too, although its Reel went through just before.
    const story = isPosted(e) ? limitKind(e.storyErrorMeta) : null;
    if (isPosted(e) && !story) break;
    const kind = story ?? (e.status === "failed" ? limitKind(metaOf(e)) : null);
    if (!kind) continue;
    last ??= { kind, at: Date.parse(e.at) };
    strikes += Math.max(1, Number(e.attempts) || 1); // one entry per slot; a retried slot carries its count
    if (story) break;
  }
  if (!last) return null;
  const steps = last.kind === "spam" ? SPAM_HOURS : THROTTLE_HOURS;
  const until = last.at + steps[Math.min(strikes, steps.length) - 1] * HOUR;
  if (now.getTime() >= until) return null;
  return { kind: last.kind, strikes, since: new Date(last.at).toISOString(), until: new Date(until).toISOString() };
}
