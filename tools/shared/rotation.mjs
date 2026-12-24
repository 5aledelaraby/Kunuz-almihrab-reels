// Which passage, story or surah a slot shows on which day. Pure numbers: no clock and no files, so the tests can walk
// through years of it.

import { isTaken } from "./log.mjs";

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * How far a list moves on each day: at least the number of slots that draw from it (so they never show the same entry
 * on one day), and without a common factor with the list's length (so EVERY slot comes past every entry, also when only
 * one of the slots is in the schedule). Until 2026-12-25 it was simply the number of slots: with 3 slots and 30 duas
 * the one scheduled slot could only ever reach 10 of them, and am, pm and g1 reached 30 of 70 passages.
 */
export function dailyStep(slots, length) {
  let step = Math.max(1, slots);
  while (gcd(step, length) !== 1) step++;
  return step;
}

/** The Reel slots that draw from one list of passages (tools/shared/content.mjs). */
export const PASSAGE_GROUPS = [
  ["am", "s2", "s3", "s4", "pm", "g1", "g2"], // QURAN_PASSAGES
  ["d1", "d2", "d3"], // DUA_PASSAGES
  ["e1", "e2"], // SELECTED_PASSAGES
  ["f1", "f2", "f3", "z1", "z2"], // FLOWER_PASSAGES
  ["k1", "k2", "k3", "k4"], // RAMADAN_PASSAGES
];
/** The Prophet stories: i1 and i3 (other languages) stand far from p1..p5, so a story does not come back the next day. */
export const STORY_PLACES = { p1: 0, p3: 1, p5: 2, i1: 7, i3: 8 };

/** The place in the list where a slot starts on a day. */
export const placeOf = (dayNo, index, slots, length) => dayNo * dailyStep(slots, length) + index;

/**
 * The entries in the order in which they are tried, from `start` on. Entries that `isRecent` move to the end, so a
 * passage of the last days only comes back when nothing else is left.
 */
export function inTurn(list, start, isRecent = () => false) {
  const turn = list.map((_, k) => list[(start + k) % list.length]);
  return [...turn.filter((x) => !isRecent(x)), ...turn.filter(isRecent)];
}

export const RECENT_DAYS = 7;
/** Whether a passage starts at an ayah that a Reel of the last week already started at (other lists hold the same passages). */
export function recentPassages(entries, now) {
  const since = now.getTime() - RECENT_DAYS * 86_400_000;
  const seen = new Set(entries.filter((e) => e.from && isTaken(e) && Date.parse(e.at) > since).map((e) => `${e.surah}:${e.from}`));
  return ([surah, from]) => seen.has(`${surah}:${from}`);
}
