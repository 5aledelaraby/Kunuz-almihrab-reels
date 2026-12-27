// The Workers AI allowance for AI backgrounds, counted in a ledger.
//
// Cloudflare gives a free account 10,000 neurons a day and starts a new day at 00:00 UTC
// (https://developers.cloudflare.com/workers-ai/platform/pricing/). One 1088x1920 picture of FLUX.2 klein 4B covers 12
// tiles of 512x512 at 26.05 neurons, about 313. A Reel of ten pictures is about 3,130, so the free day covers three. The
// owner chose the free plan on 2026-12-22 and this ration: at most three AI Reels a day, at most one in each eight-hour
// block of the UTC day. Every other Reel uses the video clips, which cost nothing.
//
// Until 24 December 2026 the count was read from the published posts. That missed every picture that did not end in a
// published post (a try that failed the quality gate, a dry run, a killed run) and put a Reel on the day it was finished,
// not the day its pictures were made. The ledger is part of the posting log (`ai` in reels-log.json):
//
//   "ai": { "2026-12-25": { "reels": [{ "slot": "e1", "at": "...", "pictures": 10, "made": null }], "usedUp": "..." } }
//
// A Reel books its ten pictures BEFORE it asks for the first one, and afterwards writes what it really used. A run that
// is killed leaves its booking standing: counted too high for a day, never too low. Days are UTC days whatever the
// clock of the machine says.
export const FREE_NEURONS_PER_DAY = 10_000;
export const NEURONS_PER_PICTURE = 313;
export const PICTURES_PER_REEL = 10;
// Owner decision 2026-12-27: no Reel with AI pictures for now. The cap comes from the repository variable
// REELS_AI_REELS_PER_DAY, and an unset or unreadable value means zero, so the pipeline cannot make AI stills by
// accident. Set the variable to 3 to bring back the old ration.
export const AI_REELS_PER_DAY = (() => {
  const raw = process.env.REELS_AI_REELS_PER_DAY;
  if (raw === undefined || raw.trim() === "") return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
})();
export const AI_BLOCK_HOURS = 8;
const LEAD_MS = 15 * 60_000; // the pictures are made a few minutes after the booking
const KEEP_DAYS = 14;

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const blockOf = (t) => Math.floor(new Date(t).getUTCHours() / AI_BLOCK_HOURS);
/** The day, or both days when the pictures may be made after midnight. */
const daysOf = (now) => [...new Set([dayOf(now), dayOf(now.getTime() + LEAD_MS)])];

/** An entry in the posting log that used AI pictures records its sources as "ai:<theme>". */
export const usedAi = (entry) => (Array.isArray(entry?.clips) ? entry.clips : []).some((c) => typeof c === "string" && c.startsWith("ai:"));

/** What one UTC day has used: the ledger, and posts from before the ledger existed. */
export function usage(state, day) {
  const ledger = state?.ai?.[day] ?? {};
  const booked = ledger.reels ?? [];
  const older = (state?.reels ?? []).filter((e) => usedAi(e) && !e.backgrounds && Number.isFinite(Date.parse(e.at)) && dayOf(e.at) === day).map((e) => ({ slot: e.key, at: e.at, pictures: PICTURES_PER_REEL, made: null }));
  const reels = [...booked, ...older];
  const pictures = reels.reduce((n, r) => n + (r.made ?? r.pictures), 0);
  return { reels, pictures, neurons: pictures * NEURONS_PER_PICTURE, usedUp: ledger.usedUp ?? null };
}

/** Whether a Reel may make AI pictures at `now`, and why not. */
export function aiBudget(state, now) {
  const block = blockOf(now);
  for (const day of daysOf(now)) {
    const u = usage(state, day);
    const no = (why) => ({ allowed: false, why, used: u.reels.length });
    if (u.usedUp) return no(`Cloudflare said at ${u.usedUp.slice(11, 16)} UTC that the free allowance of ${day} is used up`);
    if (u.reels.length >= AI_REELS_PER_DAY) return no(`${u.reels.length} of ${AI_REELS_PER_DAY} AI Reels of ${day} are used`);
    if (u.neurons + PICTURES_PER_REEL * NEURONS_PER_PICTURE > FREE_NEURONS_PER_DAY) return no(`${u.pictures} pictures of ${day} are used, ten more do not fit into the free allowance`);
    if (day === dayOf(now) && u.reels.some((r) => blockOf(r.at) === block)) return no(`this eight-hour block already had its AI Reel`);
  }
  return { allowed: true, why: "", used: usage(state, dayOf(now)).reels.length };
}

/** Books the pictures of one Reel in the ledger (changes `state`). `id` names the run, so its booking can be found again. */
export function book(state, { slot, id, now }) {
  const verdict = aiBudget(state, now);
  if (!verdict.allowed) return verdict;
  state.ai ??= {};
  for (const day of daysOf(now)) {
    const d = (state.ai[day] ??= { reels: [] });
    d.reels.push({ slot, id, at: now.toISOString(), pictures: PICTURES_PER_REEL, made: null });
  }
  for (const day of Object.keys(state.ai)) if (Date.parse(day) < now.getTime() - KEEP_DAYS * 86_400_000) delete state.ai[day];
  return verdict;
}

/** Writes what the Reel really used. A Reel that made no picture gives its place back. */
export function settleBooking(state, { id, made, usedUp, now }) {
  for (const [day, d] of Object.entries(state.ai ?? {})) {
    const r = d.reels.find((x) => x.id === id);
    if (!r) continue;
    if (made > 0) r.made = made;
    else d.reels = d.reels.filter((x) => x !== r);
    if (usedUp && day === dayOf(now)) d.usedUp = now.toISOString();
  }
}
