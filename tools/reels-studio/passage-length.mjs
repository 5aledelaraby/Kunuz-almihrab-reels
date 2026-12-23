// How long a passage will take to recite, estimated from its length.
//
// The quality gate in publish-reel.mjs refuses a Reel longer than 90 s, but only after a full render, so an entry that
// is too long costs a whole attempt and the slot moves on to the next one. This estimates the recitation at planning
// time so such an entry can be stepped over before anything is rendered. It is a guard in front of the gate and never
// replaces it: the gate still checks the finished file.
//
// The rate is measured from the recitation files themselves (EveryAyah mp3 durations, 2026-12-23), not assumed:
//   87:1-9   38 words, Alafasy 128k             45.7 s  -> 1.20 s a word
//   78:1-16  53 words, Minshawy murattal 128k   90.0 s  -> 1.70 s a word
//   55:1-13  47 words, Husary 64k              111.5 s  -> 2.37 s a word
// The pace is the reciter's, not the passage's: a flat rate would throw away passages that fit comfortably with a fast
// reciter, and let through ones a slow reciter cannot finish. Unknown reciters fall back to the slowest measured pace,
// so the guard errs towards skipping.
export const DEFAULT_SECONDS_PER_WORD = 2.37;
export const SECONDS_PER_WORD_BY_RECITER = {
  "ea:Alafasy_128kbps": 1.2,
  "ea:Minshawy_Murattal_128kbps": 1.7,
  "ea:Husary_64kbps": 2.37,
};
// The gate refuses a Reel longer than 90 s, and so does Facebook's Reels API ("Reels duration must be between 3 and 90
// seconds", error 1363128), so this stays two seconds under 90 and never above it.
export const MAX_ESTIMATED_SECONDS = 88;

const bare = (t) => t.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "");

// tanzil: [{ surah, ayah, text }] as read by publish-reel.mjs (the basmala is already dropped from ayah 1)
export function passageWords(tanzil, surah, from, to) {
  let n = 0;
  for (let a = from; a <= to; a++) {
    const t = tanzil.find((x) => x.surah === surah && x.ayah === a)?.text ?? "";
    n += bare(t).trim().split(/\s+/).filter(Boolean).length;
  }
  return n;
}

export function estimatedSeconds(tanzil, surah, from, to, reciter) {
  const rate = SECONDS_PER_WORD_BY_RECITER[reciter] ?? DEFAULT_SECONDS_PER_WORD;
  return Math.round(passageWords(tanzil, surah, from, to) * rate);
}

export function fitsTheReel(tanzil, surah, from, to, reciter) {
  return estimatedSeconds(tanzil, surah, from, to, reciter) <= MAX_ESTIMATED_SECONDS;
}
