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

// ---- what a status means ----
//   claimed      a run took the slot; nothing was sent that could be public
//   publishing   the run is about to ask, or has asked, Facebook to publish; written BEFORE the request goes out
//   finished     Facebook took the Reel and is still working on it (older entries: finished-unconfirmed)
//   published    it is on the Page
//   failed       it is certain that nothing was published
const OPEN = ["claimed", "publishing", "finished", "finished-unconfirmed"];
/** Somebody is working on it, or was when he was cut off: it may be public, so it must not be posted again. */
export const isOpen = (e) => OPEN.includes(e?.status);
/** Taken for today: published, or not certain that it is not. */
export const isTaken = (e) => e?.status === "published" || isOpen(e);
/** Facebook accepted it. */
export const isPosted = (e) => ["published", "finished", "finished-unconfirmed"].includes(e?.status);
