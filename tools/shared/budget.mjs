// The Workers AI budget for AI backgrounds.
//
// The free Cloudflare allowance is 10,000 neurons a day. One 1088x1920 picture costs about 310 neurons
// (26.05 per 512x512 output tile, 12 tiles), so a Reel of ten pictures costs about 3,100 and the free day
// covers three Reels, not the seven the schedule would like. The owner chose the free plan on 2026-12-22, so
// AI pictures are rationed: at most three Reels a calendar day, and at most one in each eight-hour block of
// the UTC day, so they are spread over the day instead of three in a row. Every Reel over the budget uses the
// video clips, which cost nothing.
export const AI_REELS_PER_DAY = 3;
export const AI_BLOCK_HOURS = 8;

/** An entry in the posting log that used AI pictures records its sources as "ai:<theme>". */
export const usedAi = (entry) => (Array.isArray(entry?.clips) ? entry.clips : []).some((c) => typeof c === "string" && c.startsWith("ai:"));

const dayOf = (entry) => {
  const at = typeof entry?.at === "string" ? entry.at : "";
  return at.slice(0, 10);
};
const blockOf = (entry) => {
  const hours = Number(new Date(entry?.at ?? "").getUTCHours());
  return Number.isFinite(hours) ? Math.floor(hours / AI_BLOCK_HOURS) : -1;
};

/**
 * Whether this Reel may use AI pictures. `entries` is the posting log, `now` the moment the Reel is planned.
 * Returns the count used today and in the current block so the run log can say why.
 */
export function aiBudget(entries, now) {
  const day = now.toISOString().slice(0, 10);
  const block = Math.floor(now.getUTCHours() / AI_BLOCK_HOURS);
  const today = (Array.isArray(entries) ? entries : []).filter((e) => usedAi(e) && dayOf(e) === day);
  const inBlock = today.filter((e) => blockOf(e) === block).length;
  return {
    used: today.length,
    inBlock,
    block,
    allowed: today.length < AI_REELS_PER_DAY && inBlock === 0,
  };
}
