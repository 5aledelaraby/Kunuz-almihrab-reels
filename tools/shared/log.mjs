// The posting log on the reels-state branch is cloned by every run, so it must not grow without end: a Reel or
// a post adds an entry every time and nothing ever removed one. Only the last two weeks matter to the code that
// reads it (the duplicate check and the AI budget both look at today), so older entries are dropped on each write.
export const LOG_DAYS = 14;

export function trimLog(entries, now, days = LOG_DAYS) {
  const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
  return (Array.isArray(entries) ? entries : []).filter((e) => {
    const at = typeof e?.at === "string" ? e.at : "";
    // an entry with no readable time is kept: dropping something we cannot date is worse than carrying it
    return at === "" || at >= cutoff;
  });
}
