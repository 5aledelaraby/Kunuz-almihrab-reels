// How long a passage will take to recite, estimated from its length.
//
// The quality gate in publish-reel.mjs refuses a Reel longer than 90 s, but only after a full render, so an entry that
// is too long costs a whole attempt and the slot moves on to the next one. This estimates the recitation at planning
// time so such an entry can be stepped over before anything is rendered. It is a guard in front of the gate and never
// replaces it: the gate still checks the finished file.
//
// The rate is measured, not assumed. From the 2026-12-23 run: 87:1-9 (38 words, Alafasy 128k) rendered under the
// limit, while 55:1-13 (47 words, Husary 64k) and 78:1-16 (53 words, Minshawy murattal) both came back over 90 s.
// 2.0 s a word sits between those cases, and the threshold is 2 s under the gate so the estimate never has to be exact.
// Reciters differ in pace, so this is a guard against obviously doomed renders, not a prediction.
export const SECONDS_PER_WORD = 2.0;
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

export function estimatedSeconds(tanzil, surah, from, to) {
  return Math.round(passageWords(tanzil, surah, from, to) * SECONDS_PER_WORD);
}

export function fitsTheReel(tanzil, surah, from, to) {
  return estimatedSeconds(tanzil, surah, from, to) <= MAX_ESTIMATED_SECONDS;
}
